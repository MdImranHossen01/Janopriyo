import { slugify } from './slugify';

export type ComboDeliveryType = 'free' | 'flat' | 'zone';

export interface ComboCheckoutItem {
  productId: string;
  name: string;
  price: number; // regular/unit price for savings display
  quantity: number;
  image?: string;
  color?: string;
  size?: string;
}

export interface ComboCheckoutPayload {
  comboId: string;
  comboSlug: string;
  comboName: string;
  comboPrice: number;
  requiredQuantity: number;
  deliveryType: ComboDeliveryType;
  flatDeliveryCharge: number;
  deliveryChargeInsideDhaka: number;
  deliveryChargeOutsideDhaka: number;
  items: ComboCheckoutItem[];
  savedAt: number;
}

export const COMBO_CHECKOUT_STORAGE_KEY = 'active_combo_checkout_v1';

/**
 * Generates an English URL-safe slug from any English or Bengali combo name
 * using the project's Bangla-to-English transliteration slugify helper.
 */
export function generateComboSlug(input: string): string {
  const cleaned = slugify(String(input || ''));
  return cleaned || `combo-${Date.now().toString(36)}`;
}

/**
 * Checks whether a product is published and has positive available stock
 * (across variants if variant-based, or top-level stock otherwise).
 */
export function isProductAvailableForCombo(product: any): boolean {
  if (!product || product.isPublished === false) return false;
  if (Array.isArray(product.variants) && product.variants.length > 0) {
    return product.variants.some((v: any) => (Number(v?.stock) || 0) > 0);
  }
  return (Number(product.stock) || 0) > 0;
}

/**
 * Computes total available stock of a product (sum of variant stocks if variants exist).
 */
export function getProductTotalStock(product: any): number {
  if (!product) return 0;
  if (Array.isArray(product.variants) && product.variants.length > 0) {
    return product.variants.reduce((sum: number, v: any) => sum + Math.max(0, Number(v?.stock) || 0), 0);
  }
  return Math.max(0, Number(product.stock) || 0);
}

/**
 * Returns the regular effective selling price of a product (for savings calculation).
 */
export function getProductRegularUnitPrice(product: any, color?: string, size?: string): number {
  if (!product) return 0;
  if (Array.isArray(product.variants) && product.variants.length > 0) {
    const matched = product.variants.find(
      (v: any) =>
        String(v.color || '').trim() === String(color || '').trim() &&
        String(v.size || '').trim() === String(size || '').trim()
    );
    const v = matched || product.variants[0];
    const sale = Number(v?.salePrice);
    const base = Number(v?.price);
    if (sale > 0 && (base <= 0 || sale < base)) return sale;
    if (base > 0) return base;
  }
  const sale = Number(product.salePrice);
  const base = Number(product.price);
  if (sale > 0 && (base <= 0 || sale < base)) return sale;
  return base > 0 ? base : 0;
}

/**
 * Computes delivery charge strictly from the ComboOffer's own delivery configuration
 * (completely independent of system GlobalSettings delivery rates).
 */
export function computeComboDeliveryCharge(
  combo: {
    deliveryType?: ComboDeliveryType;
    flatDeliveryCharge?: number;
    deliveryChargeInsideDhaka?: number;
    deliveryChargeOutsideDhaka?: number;
  },
  isDhaka: boolean
): number {
  const type = combo?.deliveryType || 'free';
  if (type === 'free') return 0;
  if (type === 'flat') return Math.max(0, Number(combo?.flatDeliveryCharge) || 0);
  return isDhaka
    ? Math.max(0, Number(combo?.deliveryChargeInsideDhaka) || 0)
    : Math.max(0, Number(combo?.deliveryChargeOutsideDhaka) || 0);
}

export function getComboDeliveryLabel(combo: {
  deliveryType?: ComboDeliveryType;
  flatDeliveryCharge?: number;
  deliveryChargeInsideDhaka?: number;
  deliveryChargeOutsideDhaka?: number;
}): string {
  const type = combo?.deliveryType || 'free';
  if (type === 'free') return 'Free Delivery';
  if (type === 'flat') return `Delivery ৳${Math.round(Number(combo?.flatDeliveryCharge) || 0)}`;
  const inside = Math.round(Number(combo?.deliveryChargeInsideDhaka) || 0);
  const outside = Math.round(Number(combo?.deliveryChargeOutsideDhaka) || 0);
  return `Dhaka ৳${inside} / Outside ৳${outside}`;
}
