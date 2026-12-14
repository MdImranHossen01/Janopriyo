import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import mongoose from 'mongoose';
import crypto from 'crypto';
import dbConnect from '@/lib/db';
import Reseller from '@/models/Reseller';
import Product from '@/models/Product';
import { auth } from '@/auth';
import { generateUniqueSlug } from '@/lib/slugify-server';

async function generateUniqueSku(prefix = 'RS'): Promise<string> {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();

  for (let i = 0; i < 20; i++) {
    const rand = Math.floor(100 + Math.random() * 900);
    const candidate = `${prefix}-${dd}${mm}${yyyy}-${rand}`;
    const exists = await Product.exists({ sku: candidate });
    if (!exists) return candidate;
  }
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

async function generateUniqueBarcode(): Promise<string> {
  for (let i = 0; i < 20; i++) {
    let digits = '89';
    for (let j = 0; j < 11; j++) {
      digits += Math.floor(Math.random() * 10).toString();
    }
    const exists = await Product.exists({
      $or: [{ barcode: digits }, { 'variants.barcode': digits }],
    });
    if (!exists) return digits;
  }
  return `89${Date.now().toString().slice(-11)}`;
}

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id || (session.user as any).role !== 'reseller') {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    await dbConnect();
    const reseller: any = await Reseller.findOne({ userId: session.user.id }).lean();
    if (!reseller) {
      return NextResponse.json({ message: 'Reseller account not found' }, { status: 404 });
    }

    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ message: 'Invalid product ID' }, { status: 400 });
    }

    // Strict tenant isolation: reseller can only duplicate their own uploaded product
    const source: any = await Product.findOne({ _id: id, uploadedBy: reseller._id }).lean();
    if (!source) {
      return NextResponse.json({ message: 'Product not found' }, { status: 404 });
    }

    const skuPrefix =
      String(source.sku || '')
        .split('-')[0]
        ?.replace(/[^A-Za-z0-9]/g, '')
        .slice(0, 6)
        .toUpperCase() || 'RS';

    const newSlug = await generateUniqueSlug(Product, `${source.slug || source.name}-copy`);
    const newBaseSku = await generateUniqueSku(skuPrefix);
    const newBarcode = source.barcode ? await generateUniqueBarcode() : undefined;

    let clonedVariants: any[] = [];
    if (Array.isArray(source.variants) && source.variants.length > 0) {
      const colorOrder: string[] = [];
      const sizeCounters: Record<string, number> = {};
      const hasColorVariant =
        source.variants.some((v: any) => Boolean(String(v?.color || '').trim())) &&
        new Set(source.variants.map((v: any) => String(v?.color || '').trim().toLowerCase())).size > 1;

      for (const v of source.variants) {
        const colorKey = String(v?.color || '').trim().toLowerCase();
        if (!colorOrder.includes(colorKey)) colorOrder.push(colorKey);
        const cIdx = colorOrder.indexOf(colorKey) + 1;
        sizeCounters[colorKey] = (sizeCounters[colorKey] || 0) + 1;
        const sIdx = sizeCounters[colorKey];

        const variantSku = hasColorVariant
          ? `${newBaseSku}-c${cIdx}-S${sIdx}`
          : `${newBaseSku}-S${sIdx}`;
        const variantBarcode = v?.barcode ? await generateUniqueBarcode() : undefined;

        const { _id: _ignoreVariantId, ...restVariant } = v;
        clonedVariants.push({
          ...restVariant,
          sku: variantSku,
          ...(variantBarcode ? { barcode: variantBarcode } : { barcode: undefined }),
          images: Array.isArray(v.images) ? [...v.images] : [],
          batches: Array.isArray(v.batches)
            ? v.batches.map(({ _id: _bId, ...b }: any) => ({ ...b }))
            : [],
        });
      }
    }

    const {
      _id: _ignoreId,
      createdAt: _c,
      updatedAt: _u,
      __v: _v,
      embedding: _e,
      ...restSource
    } = source;

    const duplicated = await Product.create({
      ...restSource,
      name: `${source.name} (Copy)`,
      slug: newSlug,
      sku: newBaseSku,
      ...(newBarcode ? { barcode: newBarcode } : { barcode: undefined }),
      images: Array.isArray(source.images) ? [...source.images] : [],
      tags: Array.isArray(source.tags) ? [...source.tags] : [],
      categories: Array.isArray(source.categories) ? [...source.categories] : [],
      attributes: Array.isArray(source.attributes)
        ? source.attributes.map(({ _id: _aId, ...a }: any) => ({ ...a }))
        : [],
      batches: Array.isArray(source.batches)
        ? source.batches.map(({ _id: _bId, ...b }: any) => ({ ...b }))
        : [],
      variants: clonedVariants,
      views: 0,
      totalSales: 0,
      ratings: 0,
      numReviews: 0,
    });

    if (reseller.subdomain) {
      revalidatePath(`/store/${reseller.subdomain}`, 'page');
      revalidatePath(`/store/${reseller.subdomain}/shop`, 'page');
    }

    return NextResponse.json(duplicated, { status: 201 });
  } catch (error: any) {
    console.error('Error duplicating reseller product:', error);
    return NextResponse.json(
      { message: error.message || 'Failed to duplicate product' },
      { status: 500 }
    );
  }
}
