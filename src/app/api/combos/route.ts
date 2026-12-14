import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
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

async function ensureUniqueSlug(baseSlug: string, excludeId?: string): Promise<string> {
  let candidate = generateComboSlug(baseSlug);
  let suffix = 1;
  while (true) {
    const existing = await ComboOffer.findOne({
      slug: candidate,
      ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    })
      .select('_id')
      .lean();
    if (!existing) return candidate;
    candidate = `${generateComboSlug(baseSlug)}-${suffix++}`;
  }
}

export async function GET(req: NextRequest) {
  try {
    await connectToDatabase();
    if (!Product) {}

    const { searchParams } = new URL(req.url);
    const includeInactive = searchParams.get('admin') === 'true' && (await isAdminSession());

    const filter = includeInactive ? {} : { isActive: true };
    const combos = await ComboOffer.find(filter)
      .populate({
        path: 'products',
        select: 'name slug price salePrice stock sku images variants isPublished',
      })
      .sort({ displayOrder: 1, createdAt: -1 })
      .lean();

    return NextResponse.json(combos);
  } catch (error: any) {
    console.error('GET /api/combos error:', error);
    return NextResponse.json({ message: error.message || 'Failed to fetch combos' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!(await isAdminSession())) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    await connectToDatabase();
    const body = await req.json();

    const name = String(body.name || '').trim();
    if (!name) {
      return NextResponse.json({ message: 'Combo name is required' }, { status: 400 });
    }

    const comboPrice = Number(body.comboPrice);
    if (Number.isNaN(comboPrice) || comboPrice < 0) {
      return NextResponse.json({ message: 'Valid combo price is required' }, { status: 400 });
    }

    const requiredQuantity = Math.max(1, parseInt(String(body.requiredQuantity || 1), 10) || 1);
    const products = Array.isArray(body.products) ? body.products.filter(Boolean) : [];
    if (products.length === 0) {
      return NextResponse.json({ message: 'Please select at least one product for the combo' }, { status: 400 });
    }

    const slug = await ensureUniqueSlug(body.slug ? String(body.slug) : name);

    const deliveryType = ['free', 'flat', 'zone'].includes(body.deliveryType)
      ? body.deliveryType
      : 'free';

    const newCombo = await ComboOffer.create({
      name,
      slug,
      subtitle: String(body.subtitle || '').trim(),
      description: String(body.description || '').trim(),
      cardImage: String(body.cardImage || '').trim(),
      bannerImage: String(body.bannerImage || '').trim(),
      comboPrice,
      compareAtPrice:
        body.compareAtPrice !== undefined && body.compareAtPrice !== '' && Number(body.compareAtPrice) > 0
          ? Number(body.compareAtPrice)
          : undefined,
      requiredQuantity,
      products,
      deliveryType,
      flatDeliveryCharge: Math.max(0, Number(body.flatDeliveryCharge) || 0),
      deliveryChargeInsideDhaka: Math.max(0, Number(body.deliveryChargeInsideDhaka) || 0),
      deliveryChargeOutsideDhaka: Math.max(0, Number(body.deliveryChargeOutsideDhaka) || 0),
      highlights: Array.isArray(body.highlights)
        ? body.highlights.map((h: any) => String(h || '').trim()).filter(Boolean)
        : [],
      metaTitle: String(body.metaTitle || '').trim(),
      metaDescription: String(body.metaDescription || '').trim(),
      isActive: body.isActive !== false,
      displayOrder: Number(body.displayOrder) || 0,
    });

    // Surgical cache invalidation: ONLY combo listing, this combo detail, and homepage combo section
    revalidateTag('combos', 'max');
    revalidatePath('/', 'page');
    revalidatePath('/combo-offer', 'page');
    revalidatePath(`/combo/${newCombo.slug}`, 'page');
    await purgePathsForOrigins(getMotherOrigins(), [
      '/',
      '/combo-offer',
      `/combo/${newCombo.slug}`,
    ]).catch(() => {});

    return NextResponse.json(newCombo, { status: 201 });
  } catch (error: any) {
    console.error('POST /api/combos error:', error);
    return NextResponse.json({ message: error.message || 'Failed to create combo offer' }, { status: 500 });
  }
}
