/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { auth } from '@/auth';
import dbConnect from '@/lib/db';
import Reseller from '@/models/Reseller';
import Product from '@/models/Product';
import Category from '@/models/Category';
import Brand from '@/models/Brand';
import GlobalSettings from '@/models/GlobalSettings';
import { addProductToReseller } from '@/lib/syncEngine';
import { purgeResellerStoreCache } from '@/lib/cloudflareCache';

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
    if (!session?.user?.id || (session.user as any).role !== 'reseller') {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const items = Array.isArray(body?.products) ? body.products : [];
    const duplicateMode: 'skip' | 'update' = body?.duplicateMode === 'update' ? 'update' : 'skip';
    const isFinalBatch = body?.isFinalBatch !== false;

    if (items.length === 0) {
      return NextResponse.json({ message: 'No products provided' }, { status: 400 });
    }

    await dbConnect();

    const resellerDoc: any = await Reseller.findOne({ userId: session.user.id }).lean();
    if (!resellerDoc) {
      return NextResponse.json({ message: 'Reseller profile not found' }, { status: 404 });
    }
    const resellerId = resellerDoc._id;

    const settings: any = await GlobalSettings.findOne().lean();
    const commissionPct =
      resellerDoc?.systemFeePercent ??
      resellerDoc?.commissionRate ??
      settings?.platformCommissionRate ??
      10;

    // Preload categories & brands once per batch
    const existingCategories = await Category.find({}).lean();
    const categoryMap = new Map<string, any>();
    for (const cat of existingCategories) {
      const key = `${cat.parentCategory ? String(cat.parentCategory) : 'root'}:${String(cat.name).toLowerCase().trim()}`;
      categoryMap.set(key, cat);
    }

    const existingBrands = await Brand.find({}).lean();
    const brandMap = new Map<string, any>();
    for (const b of existingBrands) {
      brandMap.set(String(b.name).toLowerCase().trim(), b);
    }

    const resolveCategoryIds = async (catName?: string, subCatName?: string) => {
      const ids: any[] = [];
      let parentId: any = null;

      if (catName && catName.trim()) {
        const key = `root:${catName.toLowerCase().trim()}`;
        let cat = categoryMap.get(key);
        if (!cat) {
          const slug = await generateUniqueSlug(Category, catName.trim());
          cat = await Category.create({ name: catName.trim(), slug, isActive: true });
          categoryMap.set(key, cat);
        }
        ids.push(cat._id);
        parentId = cat._id;
      }

      if (subCatName && subCatName.trim()) {
        const key = `${parentId ? String(parentId) : 'root'}:${subCatName.toLowerCase().trim()}`;
        let sub = categoryMap.get(key);
        if (!sub) {
          const slug = await generateUniqueSlug(Category, subCatName.trim());
          sub = await Category.create({
            name: subCatName.trim(),
            slug,
            parentCategory: parentId || null,
            isActive: true,
          });
          categoryMap.set(key, sub);
        }
        ids.push(sub._id);
      }

      return ids;
    };

    const resolveBrandId = async (brandName?: string) => {
      if (!brandName || !brandName.trim()) return undefined;
      const key = brandName.toLowerCase().trim();
      let brand = brandMap.get(key);
      if (!brand) {
        const slug = await generateUniqueSlug(Brand, brandName.trim());
        brand = await Brand.create({ name: brandName.trim(), slug, isActive: true });
        brandMap.set(key, brand);
      }
      return brand._id;
    };

    let created = 0;
    let updated = 0;
    let skipped = 0;
    const failed: { name: string; reason: string }[] = [];

    for (const item of items) {
      try {
        const name = String(item?.name || '').trim();
        const price = Number(item?.price);
        if (!name || !Number.isFinite(price) || price <= 0) {
          failed.push({ name: name || 'Unknown', reason: 'Invalid name or price' });
          continue;
        }

        const salePriceRaw = item?.salePrice !== undefined ? Number(item.salePrice) : undefined;
        const salePrice =
          salePriceRaw !== undefined && Number.isFinite(salePriceRaw) && salePriceRaw > 0 && salePriceRaw < price
            ? salePriceRaw
            : undefined;

        // Reseller base/purchase price & commission calculation
        const rawPurchase = item?.purchasePrice !== undefined ? Number(item.purchasePrice) : 0;
        const purchasePrice =
          Number.isFinite(rawPurchase) && rawPurchase > 0 && rawPurchase <= price
            ? rawPurchase
            : Math.max(1, Math.round((salePrice || price) / (1 + commissionPct / 100)));

        const computedResellerPrice = Math.round(purchasePrice * (1 + commissionPct / 100));

        const sku = item?.sku ? String(item.sku).trim() : undefined;

        // STRICT MULTI-TENANT ISOLATION: only check duplicates owned by THIS reseller
        const existingBySku = sku ? await Product.findOne({ sku, uploadedBy: resellerId }) : null;
        if (existingBySku && duplicateMode === 'skip') {
          skipped++;
          continue;
        }

        const categoryIds = await resolveCategoryIds(item?.category, item?.subCategory);
        const brandId = await resolveBrandId(item?.brand);

        const images = Array.isArray(item?.images)
          ? item.images.map((u: any) => String(u).trim()).filter(Boolean)
          : [];
        const tags = Array.isArray(item?.tags)
          ? item.tags.map((t: any) => String(t).trim()).filter(Boolean)
          : [];

        const variants = Array.isArray(item?.variants)
          ? item.variants.map((v: any) => {
              const vPrice = Number(v.price) || price;
              const vSale =
                v.salePrice && Number(v.salePrice) > 0 && Number(v.salePrice) < vPrice
                  ? Number(v.salePrice)
                  : undefined;
              const vRawPurchase = v.purchasePrice !== undefined ? Number(v.purchasePrice) : 0;
              const vPurchase =
                Number.isFinite(vRawPurchase) && vRawPurchase > 0 && vRawPurchase <= vPrice
                  ? vRawPurchase
                  : Math.max(1, Math.round((vSale || vPrice) / (1 + commissionPct / 100)));
              const vResellerPrice = Math.round(vPurchase * (1 + commissionPct / 100));

              return {
                color: v.color ? String(v.color).trim() : undefined,
                size: v.size ? String(v.size).trim() : undefined,
                price: vPrice,
                salePrice: vSale,
                purchasePrice: vPurchase,
                resellerPrice: vResellerPrice,
                stock: Math.max(0, Math.floor(Number(v.stock) || 0)),
                sku: v.sku ? String(v.sku).trim() : undefined,
                image: v.image ? String(v.image).trim() : images[0] || undefined,
                images: Array.isArray(v.images)
                  ? v.images.map((x: any) => String(x).trim()).filter(Boolean)
                  : undefined,
              };
            })
          : [];

        const stock =
          variants.length > 0
            ? variants.reduce((sum: number, v: any) => sum + (v.stock || 0), 0)
            : Math.max(0, Math.floor(Number(item?.stock) || 0));

        const payload: any = {
          name,
          description: String(item?.description || name).trim(),
          price,
          salePrice,
          purchasePrice,
          resellerPrice: computedResellerPrice,
          stock,
          categories: categoryIds,
          ...(brandId ? { brand: brandId } : {}),
          tags,
          images,
          variants,
          isFeatured: Boolean(item?.isFeatured),
          isNewArrival: Boolean(item?.isNewArrival),
          isFlashSale: Boolean(item?.isFlashSale),
          isPublished: item?.isPublished !== false,
          isShared: item?.isShared !== undefined ? Boolean(item.isShared) : false,
          isFreeDelivery: Boolean(item?.isFreeDelivery),
          isMotherProduct: false,
          uploadedBy: resellerId,
          metaTitle: item?.metaTitle ? String(item.metaTitle).slice(0, 70) : undefined,
          metaDescription: item?.metaDescription ? String(item.metaDescription).slice(0, 160) : undefined,
          videoUrl: item?.videoUrl ? String(item.videoUrl).trim() : undefined,
          barcode: item?.barcode ? String(item.barcode).trim() : undefined,
        };

        if (existingBySku && duplicateMode === 'update') {
          await Product.findOneAndUpdate(
            { _id: existingBySku._id, uploadedBy: resellerId },
            { $set: payload },
            { new: true }
          );
          const retailPrice = salePrice && salePrice > 0 ? salePrice : price;
          await addProductToReseller(resellerId.toString(), existingBySku._id.toString(), retailPrice);
          updated++;
        } else {
          // Ensure SKU uniqueness globally (auto-suffix if collides with another store's SKU)
          let finalSku =
            sku ||
            `RS-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
          if (await Product.exists({ sku: finalSku })) {
            finalSku = `${finalSku}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
          }

          const uniqueSlug = await generateUniqueSlug(Product, item?.slug || name);
          const createdDoc = await Product.create({
            ...payload,
            slug: uniqueSlug,
            sku: finalSku,
            isApprovedByAdmin: false, // Pending admin approval
          });

          // Auto-link to reseller's own storefront
          const retailPrice = salePrice && salePrice > 0 ? salePrice : price;
          await addProductToReseller(resellerId.toString(), createdDoc._id.toString(), retailPrice);
          created++;
        }
      } catch (err: any) {
        failed.push({ name: String(item?.name || 'Unknown'), reason: err?.message || 'Save failed' });
      }
    }

    // Revalidate cache & notify admin once on final batch
    if (isFinalBatch && (created > 0 || updated > 0)) {
      revalidateTag('products', 'max');
      revalidatePath('/reseller/products', 'page');
      try {
        if (resellerDoc.subdomain) {
          await purgeResellerStoreCache(resellerDoc.subdomain, resellerDoc.customDomain);
        }
      } catch {
        // Non-blocking cache purge
      }
      if (created > 0) {
        try {
          const { createAdminNotification } = await import('@/lib/notifications');
          await createAdminNotification({
            title: '📦 Bulk Product Approval Request',
            message: `${resellerDoc.storeName || 'Reseller'} uploaded ${created} products via CSV for admin approval.`,
            type: 'product',
            link: '/admin/products',
            sendPush: true,
          });
        } catch {
          // Non-blocking notification
        }
      }
    }

    return NextResponse.json({
      success: true,
      created,
      updated,
      skipped,
      failed,
    });
  } catch (error: any) {
    return NextResponse.json(
      { message: error?.message || 'Bulk upload failed' },
      { status: 500 }
    );
  }
}
