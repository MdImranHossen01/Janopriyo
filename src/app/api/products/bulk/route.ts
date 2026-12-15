import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import connectToDatabase from '@/lib/db';
import Product from '@/models/Product';
import Category from '@/models/Category';
import Brand from '@/models/Brand';
import { auth } from '@/auth';
import { purgeProductCache } from '@/lib/cloudflareCache';

function makeSlugBase(str: string): string {
  return (
    str
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, '')
      .replace(/[\s_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || `item-${Date.now()}`
  );
}

async function generateUniqueSlug(Model: any, raw: string): Promise<string> {
  const base = makeSlugBase(raw);
  let candidate = base;
  let counter = 1;
  while (await Model.exists({ slug: candidate })) {
    candidate = `${base}-${counter++}`;
  }
  return candidate;
}

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    const role = (session?.user as any)?.role;
    if (!session?.user || !['admin', 'super_admin', 'manager'].includes(role)) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const items = Array.isArray(body?.products) ? body.products : [];
    const duplicateMode: 'skip' | 'update' = body?.duplicateMode === 'update' ? 'update' : 'skip';
    const isFinalBatch = body?.isFinalBatch !== false;

    if (items.length === 0) {
      return NextResponse.json({ message: 'No products provided' }, { status: 400 });
    }

    await connectToDatabase();

    // Preload categories & brands once per batch to minimize DB queries
    const allCategories = await Category.find({}).select('_id name slug parentCategory').lean();
    const catMap = new Map<string, any>();
    for (const c of allCategories) {
      if (c.name) catMap.set(String(c.name).trim().toLowerCase(), c);
      if (c.slug) catMap.set(String(c.slug).trim().toLowerCase(), c);
    }

    const allBrands = await Brand.find({}).select('_id name slug').lean();
    const brandMap = new Map<string, any>();
    for (const b of allBrands) {
      if (b.name) brandMap.set(String(b.name).trim().toLowerCase(), b);
      if (b.slug) brandMap.set(String(b.slug).trim().toLowerCase(), b);
    }

    const resolveCategory = async (name?: string, parentId?: any) => {
      if (!name || !name.trim()) return null;
      const key = name.trim().toLowerCase();
      if (catMap.has(key)) return catMap.get(key)._id;
      const slug = await generateUniqueSlug(Category, makeSlugBase(name));
      const created = await Category.create({
        name: name.trim(),
        slug,
        parentCategory: parentId || null,
        isActive: true,
      });
      catMap.set(key, created);
      catMap.set(slug.toLowerCase(), created);
      return created._id;
    };

    const resolveBrand = async (name?: string) => {
      if (!name || !name.trim()) return undefined;
      const key = name.trim().toLowerCase();
      if (brandMap.has(key)) return brandMap.get(key)._id;
      const slug = await generateUniqueSlug(Brand, makeSlugBase(name));
      const created = await Brand.create({ name: name.trim(), slug, isActive: true });
      brandMap.set(key, created);
      brandMap.set(slug.toLowerCase(), created);
      return created._id;
    };

    let created = 0;
    let updated = 0;
    let skipped = 0;
    const failed: { name: string; reason: string }[] = [];

    for (const item of items) {
      try {
        const name = String(item.name || '').trim();
        const price = Number(item.price);
        if (!name || !Number.isFinite(price) || price <= 0) {
          failed.push({ name: name || 'Unknown', reason: 'Missing valid name or price' });
          continue;
        }

        const rawSku = String(item.sku || '').trim();
        const sku = rawSku || `SKU-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

        const existingBySku = rawSku ? await Product.findOne({ sku: rawSku }) : null;
        if (existingBySku && duplicateMode === 'skip') {
          skipped++;
          continue;
        }

        const categoryIds: any[] = [];
        const mainCatId = await resolveCategory(item.category);
        if (mainCatId) categoryIds.push(mainCatId);
        const subCatId = await resolveCategory(item.subCategory, mainCatId);
        if (subCatId && String(subCatId) !== String(mainCatId)) categoryIds.push(subCatId);

        const brandId = await resolveBrand(item.brand);

        const salePriceRaw = Number(item.salePrice);
        const salePrice =
          Number.isFinite(salePriceRaw) && salePriceRaw > 0 && salePriceRaw < price
            ? salePriceRaw
            : undefined;
        const discountRate =
          salePrice !== undefined ? Math.round(((price - salePrice) / price) * 100) : undefined;

        const variants = Array.isArray(item.variants)
          ? item.variants.map((v: any, idx: number) => {
              const vPrice = Number(v.price) || price;
              const vSaleRaw = Number(v.salePrice);
              const vSale =
                Number.isFinite(vSaleRaw) && vSaleRaw > 0 && vSaleRaw < vPrice ? vSaleRaw : undefined;
              return {
                color: v.color ? String(v.color).trim() : undefined,
                size: v.size ? String(v.size).trim() : undefined,
                price: vPrice,
                salePrice: vSale,
                purchasePrice: Number.isFinite(Number(v.purchasePrice)) ? Number(v.purchasePrice) : undefined,
                resellerPrice: Number.isFinite(Number(v.resellerPrice)) ? Number(v.resellerPrice) : undefined,
                discountRate: vSale !== undefined ? Math.round(((vPrice - vSale) / vPrice) * 100) : undefined,
                stock: Math.max(0, parseInt(String(v.stock ?? 0), 10) || 0),
                sku: v.sku ? String(v.sku).trim() : `${sku}-V${idx + 1}`,
                image: v.image ? String(v.image).trim() : undefined,
                images: Array.isArray(v.images) ? v.images.filter(Boolean) : undefined,
              };
            })
          : [];

        const totalStock =
          variants.length > 0
            ? variants.reduce((sum: number, v: any) => sum + (v.stock || 0), 0)
            : Math.max(0, parseInt(String(item.stock ?? 0), 10) || 0);

        const images = Array.isArray(item.images)
          ? item.images.map((u: any) => String(u || '').trim()).filter(Boolean)
          : [];

        const payload: any = {
          name,
          description: String(item.description || name).trim(),
          price,
          salePrice,
          discountRate,
          purchasePrice: Number.isFinite(Number(item.purchasePrice)) ? Number(item.purchasePrice) : undefined,
          resellerPrice: Number.isFinite(Number(item.resellerPrice)) ? Number(item.resellerPrice) : undefined,
          stock: totalStock,
          categories: categoryIds,
          brand: brandId,
          tags: Array.isArray(item.tags) ? item.tags.filter(Boolean) : [],
          images,
          variants,
          isFeatured: Boolean(item.isFeatured),
          isNewArrival: Boolean(item.isNewArrival),
          isFlashSale: Boolean(item.isFlashSale),
          isFreeDelivery: Boolean(item.isFreeDelivery),
          isPublished: item.isPublished !== false,
          isShared: item.isShared !== false,
          isMotherProduct: true,
          isApprovedByAdmin: true,
          barcode: item.barcode ? String(item.barcode).trim() : undefined,
          metaTitle: item.metaTitle ? String(item.metaTitle).slice(0, 70) : undefined,
          metaDescription: item.metaDescription ? String(item.metaDescription).slice(0, 160) : undefined,
          videoUrl: item.videoUrl ? String(item.videoUrl).trim() : undefined,
        };

        if (existingBySku && duplicateMode === 'update') {
          Object.assign(existingBySku, payload);
          await existingBySku.save();
          updated++;
        } else {
          const slug = await generateUniqueSlug(Product, String(item.slug || name));
          await Product.create({
            ...payload,
            slug,
            sku,
          });
          created++;
        }
      } catch (rowErr: any) {
        failed.push({ name: String(item?.name || 'Unknown'), reason: rowErr?.message || 'Save failed' });
      }
    }

    // Surgical cache invalidation ONLY on the final batch to minimize Vercel ISR writes
    if (isFinalBatch && (created > 0 || updated > 0)) {
      revalidateTag('products', 'max');
      revalidateTag('categories', 'max');
      revalidatePath('/', 'page');
      revalidatePath('/shop', 'page');
      await purgeProductCache({ includeMother: true }).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      created,
      updated,
      skipped,
      failed,
    });
  } catch (error: any) {
    console.error('Bulk product upload error:', error);
    return NextResponse.json(
      { message: error?.message || 'Bulk upload failed' },
      { status: 500 }
    );
  }
}
