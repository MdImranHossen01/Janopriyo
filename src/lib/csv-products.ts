export interface BulkVariantInput {
  color?: string;
  size?: string;
  price: number;
  salePrice?: number;
  purchasePrice?: number;
  resellerPrice?: number;
  stock: number;
  sku?: string;
  image?: string;
  images?: string[];
}

export interface BulkProductInput {
  rowNumbers: number[];
  name: string;
  slug?: string;
  sku?: string;
  barcode?: string;
  description: string;
  category?: string;
  subCategory?: string;
  brand?: string;
  price: number;
  salePrice?: number;
  purchasePrice?: number;
  resellerPrice?: number;
  stock: number;
  images: string[];
  tags: string[];
  isFeatured: boolean;
  isNewArrival: boolean;
  isFlashSale: boolean;
  isPublished: boolean;
  isShared?: boolean;
  isFreeDelivery?: boolean;
  metaTitle?: string;
  metaDescription?: string;
  videoUrl?: string;
  variants: BulkVariantInput[];
}

export interface BulkCSVParseError {
  row: number;
  message: string;
}

export interface BulkCSVParseResult {
  products: BulkProductInput[];
  errors: BulkCSVParseError[];
  totalRows: number;
}

/**
 * RFC-4180 compliant CSV parser supporting quoted fields, embedded commas,
 * escaped quotes (""), and newlines inside quoted descriptions.
 */
export function parseCSV(text: string): string[][] {
  const cleanText = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        currentRow.push(currentField);
        currentField = '';
      } else if (ch === '\r' && next === '\n') {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
      } else {
        currentField += ch;
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

function parseBool(val: string | undefined, defaultVal = false): boolean {
  if (val === undefined || val === null || val.trim() === '') return defaultVal;
  const norm = val.trim().toLowerCase();
  if (['true', '1', 'yes', 'y', 'on'].includes(norm)) return true;
  if (['false', '0', 'no', 'n', 'off'].includes(norm)) return false;
  return defaultVal;
}

function parseNum(val: string | undefined): number | undefined {
  if (!val || val.trim() === '') return undefined;
  const cleaned = val.replace(/[৳$,\s]/g, '').trim();
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : undefined;
}

function splitList(val: string | undefined): string[] {
  if (!val || !val.trim()) return [];
  return val
    .split(/[|,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function isCommentRow(row: string[]): boolean {
  const firstNonEmpty = row.find((cell) => cell.trim() !== '');
  if (!firstNonEmpty) return true;
  return firstNonEmpty.trim().startsWith('#');
}

export function parseBulkProductsCSV(
  csvText: string,
  options: { includeFreeDelivery?: boolean; includeMultiTenant?: boolean } = {}
): BulkCSVParseResult {
  const rows = parseCSV(csvText);
  const headerIndex = rows.findIndex((r) => !isCommentRow(r));

  if (headerIndex === -1 || headerIndex >= rows.length - 1) {
    return {
      products: [],
      errors: [{ row: 1, message: 'CSV file must include a header row and at least one product row.' }],
      totalRows: 0,
    };
  }

  const rawHeaders = rows[headerIndex].map((h) => h.trim().toLowerCase().replace(/[^a-z0-9]/g, ''));
  const getVal = (row: string[], ...aliases: string[]): string => {
    for (const alias of aliases) {
      const idx = rawHeaders.indexOf(alias.toLowerCase().replace(/[^a-z0-9]/g, ''));
      if (idx !== -1 && row[idx] !== undefined) {
        return row[idx].trim();
      }
    }
    return '';
  };

  const errors: BulkCSVParseError[] = [];
  const grouped = new Map<string, BulkProductInput>();
  const productOrder: string[] = [];
  let dataRowCount = 0;

  for (let i = headerIndex + 1; i < rows.length; i++) {
    const row = rows[i];
    if (isCommentRow(row)) continue;
    dataRowCount++;
    const rowNum = i + 1;

    const name = getVal(row, 'name', 'title', 'productname');
    const sku = getVal(row, 'sku', 'productsku');
    const slug = getVal(row, 'slug');
    const description = getVal(row, 'description', 'desc') || name;
    const category = getVal(row, 'category', 'categories');
    const subCategory = getVal(row, 'subcategory', 'sub_category');
    const brand = getVal(row, 'brand');
    const price = parseNum(getVal(row, 'price', 'regularprice'));
    const salePriceRaw = parseNum(getVal(row, 'saleprice', 'discountprice'));
    const purchasePrice = parseNum(getVal(row, 'purchaseprice', 'costprice'));
    const resellerPrice = parseNum(getVal(row, 'resellerprice', 'wholesaleprice'));
    const stock = Math.max(0, Math.floor(parseNum(getVal(row, 'stock', 'qty', 'quantity')) ?? 0));
    const images = splitList(getVal(row, 'images', 'image', 'imageurl', 'imageurls'));
    const tags = splitList(getVal(row, 'tags', 'tag'));
    const color = getVal(row, 'color', 'colour');
    const size = getVal(row, 'size');
    const variantSku = getVal(row, 'variantsku');
    const variantImage = getVal(row, 'variantimage');
    const barcode = getVal(row, 'barcode');
    const metaTitle = getVal(row, 'metatitle');
    const metaDescription = getVal(row, 'metadescription');
    const videoUrl = getVal(row, 'videourl');

    if (!name) {
      errors.push({ row: rowNum, message: 'Missing product name.' });
      continue;
    }
    if (price === undefined || price <= 0) {
      errors.push({ row: rowNum, message: `Invalid or missing price for "${name}".` });
      continue;
    }

    const salePrice =
      salePriceRaw !== undefined && salePriceRaw > 0 && salePriceRaw < price
        ? salePriceRaw
        : undefined;

    const hasVariant = Boolean(color || size);
    const groupKey = hasVariant
      ? (sku ? `sku:${sku.toLowerCase()}` : `name:${name.toLowerCase()}`)
      : `row:${rowNum}`;

    const existing = grouped.get(groupKey);
    if (existing && hasVariant) {
      existing.rowNumbers.push(rowNum);
      existing.variants.push({
        color: color || undefined,
        size: size || undefined,
        price,
        salePrice,
        purchasePrice,
        resellerPrice,
        stock,
        sku: variantSku || undefined,
        image: variantImage || images[0] || undefined,
        images: variantImage ? [variantImage] : images.length > 0 ? images : undefined,
      });
      existing.stock += stock;
      if (images.length > 0) {
        for (const img of images) {
          if (!existing.images.includes(img)) existing.images.push(img);
        }
      }
      continue;
    }

    const product: BulkProductInput = {
      rowNumbers: [rowNum],
      name,
      slug: slug || undefined,
      sku: sku || undefined,
      barcode: barcode || undefined,
      description,
      category: category || undefined,
      subCategory: subCategory || undefined,
      brand: brand || undefined,
      price,
      salePrice,
      purchasePrice,
      resellerPrice,
      stock,
      images,
      tags,
      isFeatured: parseBool(getVal(row, 'isfeatured', 'featured'), false),
      isNewArrival: parseBool(getVal(row, 'isnewarrival', 'newarrival'), false),
      isFlashSale: parseBool(getVal(row, 'isflashsale', 'flashsale'), false),
      isPublished: parseBool(getVal(row, 'ispublished', 'published'), true),
      ...(options.includeMultiTenant
        ? { isShared: parseBool(getVal(row, 'isshared', 'sharewithreseller'), true) }
        : {}),
      ...(options.includeFreeDelivery
        ? { isFreeDelivery: parseBool(getVal(row, 'isfreedelivery', 'freedelivery'), false) }
        : {}),
      metaTitle: metaTitle || undefined,
      metaDescription: metaDescription || undefined,
      videoUrl: videoUrl || undefined,
      variants: hasVariant
        ? [
            {
              color: color || undefined,
              size: size || undefined,
              price,
              salePrice,
              purchasePrice,
              resellerPrice,
              stock,
              sku: variantSku || undefined,
              image: variantImage || images[0] || undefined,
              images: variantImage ? [variantImage] : images.length > 0 ? images : undefined,
            },
          ]
        : [],
    };

    grouped.set(groupKey, product);
    productOrder.push(groupKey);
  }

  return {
    products: productOrder.map((k) => grouped.get(k)!),
    errors,
    totalRows: dataRowCount,
  };
}

function escapeCSVCell(val: string): string {
  if (/[",\r\n]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export function generateSampleProductsCSV(
  options: { includeFreeDelivery?: boolean; includeMultiTenant?: boolean } = {}
): string {
  const boolColumns = [
    'isFeatured',
    'isNewArrival',
    'isFlashSale',
    'isPublished',
    ...(options.includeMultiTenant ? ['isShared'] : []),
    ...(options.includeFreeDelivery ? ['isFreeDelivery'] : []),
  ].join(', ');

  const instructionRows: string[][] = [
    ['# ================================================================================================'],
    ['# BULK PRODUCT UPLOAD GUIDE — READ BEFORE FILLING (Lines starting with # are auto-ignored)'],
    ['# 1. REQUIRED COLUMNS: "name" and "price" are mandatory. All other columns are optional.'],
    ['# 2. MULTIPLE IMAGES: Paste direct image URLs in "images" separated by | (pipe). Example: https://site.com/1.webp|https://site.com/2.webp'],
    ['# 3. SIMPLE PRODUCT (NO VARIATION): Leave "color", "size", and "variantImage" BLANK (see Example 1 & 2 below).'],
    ['# 4. VARIATION PRODUCT (COLOR / SIZE): Add multiple rows with the EXACT SAME "sku" & "name", and change "color", "size", "stock", "price", and optional "variantImage" (see Example 3 & 4).'],
    [`# 5. TRUE / FALSE COLUMNS (${boolColumns}): Write true or false.${options.includeFreeDelivery ? ' Set isFreeDelivery to true for free shipping on that product.' : ''}`],
    ['# 6. CATEGORY / BRAND: Write any category, subCategory, or brand name — missing ones are created automatically.'],
    ['# 7. READY TO UPLOAD: Replace the demo rows below with your own products, save as CSV (UTF-8), and upload.'],
    ['# ================================================================================================'],
  ];

  const headers = [
    'name',
    'sku',
    'category',
    'subCategory',
    'brand',
    'price',
    'salePrice',
    'purchasePrice',
    ...(options.includeMultiTenant ? ['resellerPrice'] : []),
    'stock',
    'color',
    'size',
    'variantImage',
    'images',
    'description',
    'tags',
    'isFeatured',
    'isNewArrival',
    'isFlashSale',
    'isPublished',
    ...(options.includeMultiTenant ? ['isShared'] : []),
    ...(options.includeFreeDelivery ? ['isFreeDelivery'] : []),
  ];

  // Example 1: Simple product (no variation, single image, regular price only)
  const simpleSingleRow = [
    'Classic Leather Wallet',
    'WAL-2001',
    'Accessories',
    'Wallets',
    'Urban Craft',
    '850',
    '',
    '420',
    ...(options.includeMultiTenant ? ['580'] : []),
    '40',
    '',
    '',
    '',
    'https://example.com/images/leather-wallet.webp',
    'Slim genuine leather bifold wallet with RFID protection and 6 card slots.',
    'wallet|leather|gift',
    'false',
    'true',
    'false',
    'true',
    ...(options.includeMultiTenant ? ['true'] : []),
    ...(options.includeFreeDelivery ? ['false'] : []),
  ];

  // Example 2: Simple product (no variation, multiple images separated by |, discounted salePrice)
  const simpleMultiImgRow = [
    'Smart Wireless Earbuds Pro',
    'EAR-3001',
    'Electronics',
    'Audio',
    'SoundMax',
    '1800',
    '1390',
    '900',
    ...(options.includeMultiTenant ? ['1150'] : []),
    '65',
    '',
    '',
    '',
    'https://example.com/images/earbuds-1.webp|https://example.com/images/earbuds-2.webp',
    'Active noise cancellation Bluetooth 5.3 earbuds with 30-hour charging case.',
    'earbuds|bluetooth|gadget',
    'true',
    'true',
    'true',
    'true',
    ...(options.includeMultiTenant ? ['true'] : []),
    ...(options.includeFreeDelivery ? ['true'] : []),
  ];

  // Example 3: Variant product (Color + Size) — 3 rows sharing the exact same SKU "POLO-1001"
  const variantColorSize1 = [
    'Premium Cotton Polo Shirt',
    'POLO-1001',
    'Mens Fashion',
    'Polo Shirts',
    'Classic Wear',
    '1250',
    '990',
    '650',
    ...(options.includeMultiTenant ? ['820'] : []),
    '25',
    'Navy',
    'M',
    'https://example.com/images/polo-navy.webp',
    'https://example.com/images/polo-navy.webp|https://example.com/images/polo-black.webp',
    'Breathable 100% combed cotton polo shirt ideal for daily wear.',
    'polo|summer|cotton',
    'true',
    'true',
    'false',
    'true',
    ...(options.includeMultiTenant ? ['true'] : []),
    ...(options.includeFreeDelivery ? ['true'] : []),
  ];

  const variantColorSize2 = [
    'Premium Cotton Polo Shirt',
    'POLO-1001',
    'Mens Fashion',
    'Polo Shirts',
    'Classic Wear',
    '1250',
    '990',
    '650',
    ...(options.includeMultiTenant ? ['820'] : []),
    '30',
    'Navy',
    'L',
    'https://example.com/images/polo-navy.webp',
    'https://example.com/images/polo-navy.webp',
    'Breathable 100% combed cotton polo shirt ideal for daily wear.',
    'polo|summer|cotton',
    'true',
    'true',
    'false',
    'true',
    ...(options.includeMultiTenant ? ['true'] : []),
    ...(options.includeFreeDelivery ? ['true'] : []),
  ];

  const variantColorSize3 = [
    'Premium Cotton Polo Shirt',
    'POLO-1001',
    'Mens Fashion',
    'Polo Shirts',
    'Classic Wear',
    '1300',
    '1050',
    '680',
    ...(options.includeMultiTenant ? ['850'] : []),
    '20',
    'Black',
    'M',
    'https://example.com/images/polo-black.webp',
    'https://example.com/images/polo-black.webp',
    'Breathable 100% combed cotton polo shirt ideal for daily wear.',
    'polo|summer|cotton',
    'true',
    'true',
    'false',
    'true',
    ...(options.includeMultiTenant ? ['true'] : []),
    ...(options.includeFreeDelivery ? ['true'] : []),
  ];

  // Example 4: Variant product (Size only, blank color) — 2 rows sharing the exact same SKU "PANJABI-4001"
  const variantSizeOnly1 = [
    'Eid Premium Cotton Panjabi',
    'PANJABI-4001',
    'Mens Fashion',
    'Panjabi',
    'Heritage Loom',
    '2200',
    '1850',
    '1200',
    ...(options.includeMultiTenant ? ['1550'] : []),
    '15',
    '',
    '40',
    '',
    'https://example.com/images/panjabi-1.webp|https://example.com/images/panjabi-2.webp',
    'Soft festive cotton panjabi with subtle collar embroidery.',
    'panjabi|eid|cotton',
    'true',
    'false',
    'false',
    'true',
    ...(options.includeMultiTenant ? ['true'] : []),
    ...(options.includeFreeDelivery ? ['false'] : []),
  ];

  const variantSizeOnly2 = [
    'Eid Premium Cotton Panjabi',
    'PANJABI-4001',
    'Mens Fashion',
    'Panjabi',
    'Heritage Loom',
    '2200',
    '1850',
    '1200',
    ...(options.includeMultiTenant ? ['1550'] : []),
    '18',
    '',
    '42',
    '',
    'https://example.com/images/panjabi-1.webp',
    'Soft festive cotton panjabi with subtle collar embroidery.',
    'panjabi|eid|cotton',
    'true',
    'false',
    'false',
    'true',
    ...(options.includeMultiTenant ? ['true'] : []),
    ...(options.includeFreeDelivery ? ['false'] : []),
  ];

  const allRows: string[][] = [
    ...instructionRows,
    headers,
    ['# --- EXAMPLE 1: SIMPLE PRODUCT (No Variation, Single Image) ---'],
    simpleSingleRow,
    ['# --- EXAMPLE 2: SIMPLE PRODUCT (No Variation, Multiple Images with | & Sale Price) ---'],
    simpleMultiImgRow,
    ['# --- EXAMPLE 3: VARIATION PRODUCT — COLOR + SIZE (Same SKU "POLO-1001" groups rows into 1 product) ---'],
    variantColorSize1,
    variantColorSize2,
    variantColorSize3,
    ['# --- EXAMPLE 4: VARIATION PRODUCT — SIZE ONLY (Same SKU "PANJABI-4001", leave color blank) ---'],
    variantSizeOnly1,
    variantSizeOnly2,
  ];

  const lines = allRows.map((r) => r.map(escapeCSVCell).join(','));
  return '\uFEFF' + lines.join('\r\n');
}
