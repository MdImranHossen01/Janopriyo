import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import mongoose from 'mongoose';
import connectToDatabase from '@/lib/db';
import ComboOffer from '@/models/ComboOffer';
import Product from '@/models/Product';
import { auth } from '@/auth';
import { generateComboSlug } from '@/lib/combo-utils';
import { purgePathsForOrigins, getMotherOrigins } from '@/lib/cloudflareCache';

async function isAdminSession() {
  const session = await auth();
  const role = (session?.user as any)?.role;
  return Boolean(role && ['admin', 'super_admin', 'manager'].includes(role));
}

async function ensureUniqueSlug(baseSlug: string, excludeId: string): Promise<string> {
  let candidate = generateComboSlug(baseSlug);
  let suffix = 1;
  while (true) {
    const existing = await ComboOffer.findOne({
      slug: candidate,
      _id: { $ne: excludeId },
    })
      .select('_id')
      .lean();
    if (!existing) return candidate;
    candidate = `${generateComboSlug(baseSlug)}-${suffix++}`;
  }
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    await connectToDatabase();
    if (!Product) {}

    const isObjId = mongoose.Types.ObjectId.isValid(id);
    const query = isObjId ? { $or: [{ _id: id }, { slug: id }] } : { slug: decodeURIComponent(id) };

    const combo = await ComboOffer.findOne(query)
      .populate({
        path: 'products',
        select: 'name slug price salePrice stock sku images variants isPublished',
      })
      .lean();

    if (!combo) {
      return NextResponse.json({ message: 'Combo offer not found' }, { status: 404 });
    }

    return NextResponse.json(combo);
  } catch (error: any) {
    console.error('GET /api/combos/[id] error:', error);
    return NextResponse.json({ message: error.message || 'Failed to fetch combo' }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!(await isAdminSession())) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ message: 'Invalid combo ID' }, { status: 400 });
    }

    await connectToDatabase();
    const existing = await ComboOffer.findById(id);
    if (!existing) {
      return NextResponse.json({ message: 'Combo offer not found' }, { status: 404 });
    }

    const oldSlug = existing.slug;
    const body = await req.json();

    // Support partial updates (e.g. inline banner change/delete or isActive toggle)
    if (body.name !== undefined) existing.name = String(body.name).trim();
    if (body.slug !== undefined && String(body.slug).trim() !== oldSlug) {
      existing.slug = await ensureUniqueSlug(String(body.slug), id);
    }
    if (body.subtitle !== undefined) existing.subtitle = String(body.subtitle || '').trim();
    if (body.description !== undefined) existing.description = String(body.description || '').trim();
    if (body.cardImage !== undefined) existing.cardImage = String(body.cardImage || '').trim();
    if (body.bannerImage !== undefined) existing.bannerImage = String(body.bannerImage || '').trim();
    if (body.comboPrice !== undefined) existing.comboPrice = Math.max(0, Number(body.comboPrice) || 0);
    if (body.compareAtPrice !== undefined) {
      existing.compareAtPrice =
        body.compareAtPrice !== '' && Number(body.compareAtPrice) > 0
          ? Number(body.compareAtPrice)
          : undefined;
    }
    if (body.requiredQuantity !== undefined) {
      existing.requiredQuantity = Math.max(1, parseInt(String(body.requiredQuantity), 10) || 1);
    }
    if (Array.isArray(body.products)) {
      existing.products = body.products.filter(Boolean);
    }
    if (body.deliveryType !== undefined && ['free', 'flat', 'zone'].includes(body.deliveryType)) {
      existing.deliveryType = body.deliveryType;
    }
    if (body.flatDeliveryCharge !== undefined) {
      existing.flatDeliveryCharge = Math.max(0, Number(body.flatDeliveryCharge) || 0);
    }
    if (body.deliveryChargeInsideDhaka !== undefined) {
      existing.deliveryChargeInsideDhaka = Math.max(0, Number(body.deliveryChargeInsideDhaka) || 0);
    }
    if (body.deliveryChargeOutsideDhaka !== undefined) {
      existing.deliveryChargeOutsideDhaka = Math.max(0, Number(body.deliveryChargeOutsideDhaka) || 0);
    }
    if (Array.isArray(body.highlights)) {
      existing.highlights = body.highlights.map((h: any) => String(h || '').trim()).filter(Boolean);
    }
    if (body.metaTitle !== undefined) existing.metaTitle = String(body.metaTitle || '').trim();
    if (body.metaDescription !== undefined) existing.metaDescription = String(body.metaDescription || '').trim();
    if (body.isActive !== undefined) existing.isActive = Boolean(body.isActive);
    if (body.displayOrder !== undefined) existing.displayOrder = Number(body.displayOrder) || 0;

    await existing.save();

    // Surgical cache invalidation: ONLY combo listing, old/new combo detail, and homepage
    const pathsToPurge = Array.from(
      new Set(['/', '/combo-offer', `/combo/${oldSlug}`, `/combo/${existing.slug}`])
    );
    revalidateTag('combos', 'max');
    for (const p of pathsToPurge) {
      revalidatePath(p, 'page');
    }
    await purgePathsForOrigins(getMotherOrigins(), pathsToPurge).catch(() => {});

    return NextResponse.json(existing);
  } catch (error: any) {
    console.error('PUT /api/combos/[id] error:', error);
    return NextResponse.json({ message: error.message || 'Failed to update combo offer' }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!(await isAdminSession())) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ message: 'Invalid combo ID' }, { status: 400 });
    }

    await connectToDatabase();
    const deleted = await ComboOffer.findByIdAndDelete(id).lean();
    if (!deleted) {
      return NextResponse.json({ message: 'Combo offer not found' }, { status: 404 });
    }

    const pathsToPurge = ['/', '/combo-offer', `/combo/${deleted.slug}`];
    revalidateTag('combos', 'max');
    for (const p of pathsToPurge) {
      revalidatePath(p, 'page');
    }
    await purgePathsForOrigins(getMotherOrigins(), pathsToPurge).catch(() => {});

    return NextResponse.json({ message: 'Combo offer deleted successfully' });
  } catch (error: any) {
    console.error('DELETE /api/combos/[id] error:', error);
    return NextResponse.json({ message: error.message || 'Failed to delete combo offer' }, { status: 500 });
  }
}
