'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import {
  Check,
  CheckCircle2,
  Edit,
  ImagePlus,
  Layers,
  Loader2,
  MessageCircle,
  Minus,
  MoreVertical,
  Package,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  Truck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ImageUpload } from '@/components/ui/image-upload';
import { ComboAdminMenu } from '@/components/admin/ComboAdminMenu';
import { ProductAdminMenu } from '@/components/admin/ProductAdminMenu';
import { useSettings } from '@/components/SettingsProvider';
import { getWhatsAppLink } from '@/lib/utils';
import { fbEvent } from '@/lib/fpixel';
import { ttEvent } from '@/lib/tiktok';
import { toast } from 'sonner';
import Swal from 'sweetalert2';
import {
  COMBO_CHECKOUT_STORAGE_KEY,
  ComboCheckoutItem,
  ComboCheckoutPayload,
  getComboDeliveryLabel,
  getProductRegularUnitPrice,
  getProductTotalStock,
} from '@/lib/combo-utils';

interface ComboDetailsClientProps {
  combo: any;
}

function getSelectionKey(productId: string, color?: string, size?: string) {
  return `${productId}__${String(color || '').trim().toLowerCase()}__${String(size || '').trim().toLowerCase()}`;
}

export function ComboDetailsClient({ combo }: ComboDetailsClientProps) {
  const router = useRouter();
  const { data: session } = useSession();
  const settings = useSettings();

  const [showFloatingCta, setShowFloatingCta] = useState(false);
  const trackedComboViewRef = useRef<string | null>(null);

  // Fire Facebook Pixel + CAPI & TikTok Pixel + Events API ViewContent once per combo visit
  useEffect(() => {
    if (!combo?._id || trackedComboViewRef.current === String(combo._id)) return;
    trackedComboViewRef.current = String(combo._id);
    const trackingUser = session?.user
      ? {
          em: session.user.email || undefined,
          fn: session.user.name?.split(' ')[0] || undefined,
          ln: session.user.name?.split(' ').slice(1).join(' ') || undefined,
        }
      : {};
    const viewPayload = {
      content_name: combo.name,
      content_category: 'Combo Offer',
      content_ids: [String(combo._id)],
      content_type: 'product',
      value: Math.max(0, Number(combo.comboPrice) || 0),
      currency: 'BDT',
    };
    fbEvent('ViewContent', viewPayload, trackingUser);
    ttEvent('ViewContent', viewPayload, trackingUser);
  }, [combo?._id, combo?.name, combo?.comboPrice, session]);

  useEffect(() => {
    let ticking = false;
    const onScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          setShowFloatingCta(window.scrollY > 280);
          ticking = false;
        });
        ticking = true;
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const whatsappRaw =
    settings?.socialLinks?.whatsapp ||
    settings?.contact?.phone ||
    '';
  const baseWaLink = whatsappRaw.startsWith('http') ? whatsappRaw : getWhatsAppLink(whatsappRaw);
  const waHref = baseWaLink
    ? `${baseWaLink}${baseWaLink.includes('?') ? '&' : '?'}text=${encodeURIComponent(
        `Hello, I would like to order the "${combo.name}" combo offer.`
      )}`
    : '';

  const isAdmin = Boolean(
    session?.user && ['admin', 'super_admin', 'manager'].includes((session.user as any)?.role)
  );

  const requiredQty = Math.max(1, Number(combo.requiredQuantity) || 1);
  const comboPrice = Math.max(0, Number(combo.comboPrice) || 0);
  const products: any[] = Array.isArray(combo.products) ? combo.products : [];

  // Inline 3:1 Banner state (admin quick add/change/delete)
  const [bannerImage, setBannerImage] = useState<string>(combo.bannerImage || '');
  const [bannerModalOpen, setBannerModalOpen] = useState(false);
  const [draftBanner, setDraftBanner] = useState<string>(combo.bannerImage || '');
  const [savingBanner, setSavingBanner] = useState(false);

  // Selection state: supports any mix across products OR multiple units of same product/variant
  const [selectedItems, setSelectedItems] = useState<ComboCheckoutItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [variantModalProduct, setVariantModalProduct] = useState<any | null>(null);

  const totalSelected = useMemo(
    () => selectedItems.reduce((sum, item) => sum + item.quantity, 0),
    [selectedItems]
  );

  const selectedRegularTotal = useMemo(
    () => selectedItems.reduce((sum, item) => sum + item.price * item.quantity, 0),
    [selectedItems]
  );

  const displayRegularPrice =
    totalSelected > 0
      ? Math.round(selectedRegularTotal)
      : Math.round(Number(combo.estimatedRegularPrice || combo.compareAtPrice) || 0);

  const displaySavings = Math.max(0, displayRegularPrice - comboPrice);
  const deliveryLabel = getComboDeliveryLabel(combo);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) => {
      const n = String(p.name || '').toLowerCase();
      const s = String(p.sku || '').toLowerCase();
      return n.includes(q) || s.includes(q);
    });
  }, [products, searchQuery]);

  const getSelectedQtyForKey = (productId: string, color?: string, size?: string) => {
    const key = getSelectionKey(productId, color, size);
    const found = selectedItems.find((it) => getSelectionKey(it.productId, it.color, it.size) === key);
    return found ? found.quantity : 0;
  };

  const getSelectedItemsForProduct = (productId: string) =>
    selectedItems.filter((it) => it.productId === productId);

  const handleAdjustItem = (
    product: any,
    delta: number,
    color?: string,
    size?: string,
    maxStock?: number
  ) => {
    const productId = String(product._id);
    const key = getSelectionKey(productId, color, size);
    const currentQty = getSelectedQtyForKey(productId, color, size);

    if (delta > 0) {
      if (totalSelected + delta > requiredQty) {
        Swal.fire({
          title: 'Maximum Limit Reached!',
          text: `You can select up to ${requiredQty} products in this combo offer. Please remove an existing item before adding a new one.`,
          icon: 'warning',
          confirmButtonText: 'OK',
          customClass: { popup: 'rounded-2xl' },
        });
        return;
      }

      const available = maxStock !== undefined ? maxStock : getProductTotalStock(product);
      if (currentQty + delta > available) {
        toast.error(`Only ${available} item(s) available in stock.`);
        return;
      }
    }

    setSelectedItems((prev) => {
      const idx = prev.findIndex((it) => getSelectionKey(it.productId, it.color, it.size) === key);
      if (idx === -1) {
        if (delta <= 0) return prev;
        const unitPrice = getProductRegularUnitPrice(product, color, size);
        const matchedVariant = Array.isArray(product.variants)
          ? product.variants.find(
              (v: any) =>
                String(v.color || '').trim() === String(color || '').trim() &&
                String(v.size || '').trim() === String(size || '').trim()
            )
          : null;
        return [
          ...prev,
          {
            productId,
            name: product.name,
            price: unitPrice,
            quantity: delta,
            image: matchedVariant?.image || product.images?.[0] || '',
            color: color || undefined,
            size: size || undefined,
          },
        ];
      }

      const nextQty = prev[idx].quantity + delta;
      if (nextQty <= 0) {
        return prev.filter((_, i) => i !== idx);
      }
      const next = [...prev];
      next[idx] = { ...next[idx], quantity: nextQty };
      return next;
    });
  };

  const handleProceedToCheckout = () => {
    if (totalSelected < requiredQty) {
      const remaining = requiredQty - totalSelected;
      Swal.fire({
        title: `Select ${remaining} More Product(s)`,
        text: `Please select ${requiredQty} products in total to order this combo offer. You have selected ${totalSelected} so far.`,
        icon: 'info',
        confirmButtonText: 'Select Products',
        customClass: { popup: 'rounded-2xl' },
      });
      return;
    }

    if (totalSelected > requiredQty) {
      Swal.fire({
        title: 'Too Many Products Selected',
        text: `Please keep exactly ${requiredQty} products selected.`,
        icon: 'warning',
        confirmButtonText: 'OK',
      });
      return;
    }

    const payload: ComboCheckoutPayload = {
      comboId: String(combo._id),
      comboSlug: combo.slug,
      comboName: combo.name,
      comboPrice,
      requiredQuantity: requiredQty,
      deliveryType: combo.deliveryType || 'free',
      flatDeliveryCharge: Number(combo.flatDeliveryCharge) || 0,
      deliveryChargeInsideDhaka: Number(combo.deliveryChargeInsideDhaka) || 0,
      deliveryChargeOutsideDhaka: Number(combo.deliveryChargeOutsideDhaka) || 0,
      items: selectedItems,
      savedAt: Date.now(),
    };

    try {
      localStorage.setItem(COMBO_CHECKOUT_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      toast.error('Unable to save combo selection in browser storage.');
      return;
    }

    const trackingUser = session?.user
      ? {
          em: session.user.email || undefined,
          fn: session.user.name?.split(' ')[0] || undefined,
          ln: session.user.name?.split(' ').slice(1).join(' ') || undefined,
        }
      : {};
    const atcPayload = {
      content_name: combo.name,
      content_category: 'Combo Offer',
      content_ids: selectedItems.map((it) => String(it.productId)),
      content_type: 'product',
      num_items: totalSelected,
      value: comboPrice,
      currency: 'BDT',
    };
    fbEvent('AddToCart', atcPayload, trackingUser);
    ttEvent('AddToCart', atcPayload, trackingUser);

    router.push(`/checkout?combo=${encodeURIComponent(combo.slug)}`);
  };

  // Admin inline 3:1 banner save/delete
  const handleSaveBanner = async () => {
    setSavingBanner(true);
    try {
      const res = await fetch(`/api/combos/${combo._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bannerImage: draftBanner }),
      });
      if (!res.ok) throw new Error('Failed to update banner');
      setBannerImage(draftBanner);
      setBannerModalOpen(false);
      toast.success('Combo banner updated!');
      router.refresh();
    } catch {
      toast.error('Failed to update combo banner');
    } finally {
      setSavingBanner(false);
    }
  };

  const handleDeleteBanner = async () => {
    const result = await Swal.fire({
      title: 'Delete Combo Banner?',
      text: 'The 3:1 banner will be removed from this combo page.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#dc2626',
      confirmButtonText: 'Yes, delete',
    });
    if (!result.isConfirmed) return;

    setSavingBanner(true);
    try {
      const res = await fetch(`/api/combos/${combo._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bannerImage: '' }),
      });
      if (!res.ok) throw new Error('Failed to remove banner');
      setBannerImage('');
      setDraftBanner('');
      toast.success('Combo banner removed');
      router.refresh();
    } catch {
      toast.error('Failed to remove combo banner');
    } finally {
      setSavingBanner(false);
    }
  };

  const highlights: string[] =
    Array.isArray(combo.highlights) && combo.highlights.length > 0
      ? combo.highlights
      : ['100% Quality Guaranteed', deliveryLabel, 'Cash on Delivery'];

  return (
    <div className="min-h-screen bg-muted/20 pb-36">
      <div className="max-w-5xl mx-auto px-[2px] md:px-4 pt-4 md:pt-6 space-y-6">
        {/* 1. 3:1 Combo Banner with Admin 3-Dot Add/Change/Delete Menu */}
        {(bannerImage || isAdmin) && (
          <div className="relative w-full aspect-[3/1] rounded-2xl overflow-hidden border border-border bg-card shadow-xs">
            {bannerImage ? (
              <img
                src={bannerImage}
                alt={combo.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="h-full w-full flex flex-col items-center justify-center gap-2 bg-muted/40 border-2 border-dashed border-border text-muted-foreground p-4 text-center">
                <ImagePlus className="h-7 w-7 opacity-60" />
                <p className="text-xs sm:text-sm font-semibold">No 3:1 Combo Banner Added Yet</p>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setDraftBanner('');
                    setBannerModalOpen(true);
                  }}
                  className="gap-1.5 text-xs"
                >
                  <Plus className="h-3.5 w-3.5" /> Add 3:1 Banner
                </Button>
              </div>
            )}

            {isAdmin && (
              <div className="absolute top-3 right-3 z-20">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      disabled={savingBanner}
                      aria-label="Banner admin actions"
                      className="flex items-center justify-center size-9 rounded-full bg-background/90 backdrop-blur-sm border border-border text-foreground hover:bg-primary hover:text-primary-foreground shadow-md transition-colors cursor-pointer"
                    >
                      {savingBanner ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <MoreVertical className="size-4" />
                      )}
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48 z-[60]">
                    <DropdownMenuItem
                      onClick={() => {
                        setDraftBanner(bannerImage);
                        setBannerModalOpen(true);
                      }}
                      className="cursor-pointer"
                    >
                      <Edit className="mr-2 size-4 text-primary" />
                      {bannerImage ? 'Change Banner (3:1)' : 'Add Banner (3:1)'}
                    </DropdownMenuItem>
                    {bannerImage && (
                      <DropdownMenuItem
                        onClick={handleDeleteBanner}
                        className="cursor-pointer text-destructive focus:text-destructive"
                      >
                        <Trash2 className="mr-2 size-4" />
                        Delete Banner
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            )}
          </div>
        )}

        {/* 2. Hero Title, Admin 3-Dot & Stat Summary Tiles */}
        <div className="relative bg-card rounded-2xl border border-border p-4 sm:p-6 md:p-8 shadow-xs space-y-6">
          <ComboAdminMenu
            combo={{ _id: combo._id, name: combo.name, slug: combo.slug }}
            variant="details"
            className="absolute top-4 right-4 z-20"
          />

          <div className="text-center max-w-2xl mx-auto space-y-2.5 pr-8 sm:pr-0">
            <Badge className="bg-primary/10 text-primary border-none text-xs font-bold px-3 py-1 rounded-full">
              <Sparkles className="h-3.5 w-3.5 mr-1" />
              Combo Offer
            </Badge>
            <h1 className="text-2xl sm:text-3xl md:text-4xl font-black tracking-tight text-foreground leading-tight">
              {combo.name}
            </h1>
            {combo.subtitle && (
              <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                {combo.subtitle}
              </p>
            )}
          </div>

          {/* Summary Stat Tiles (Reference Inspired) */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3">
            <div className="rounded-xl border border-border bg-background p-3 sm:p-4 text-center space-y-0.5">
              <div className="text-xl sm:text-2xl font-black text-primary">
                ৳{comboPrice.toLocaleString()}
              </div>
              <div className="text-[11px] font-medium text-muted-foreground">Combo Price</div>
            </div>

            <div className="rounded-xl border border-border bg-background p-3 sm:p-4 text-center space-y-0.5">
              <div className="text-xl sm:text-2xl font-black text-foreground">
                {requiredQty}
              </div>
              <div className="text-[11px] font-medium text-muted-foreground">Products</div>
            </div>

            <div className="rounded-xl border border-border bg-background p-3 sm:p-4 text-center space-y-0.5">
              <div className="text-xl sm:text-2xl font-bold text-muted-foreground line-through">
                {displayRegularPrice > comboPrice
                  ? `৳${displayRegularPrice.toLocaleString()}`
                  : `৳${comboPrice.toLocaleString()}`}
              </div>
              <div className="text-[11px] font-medium text-muted-foreground">Regular Price</div>
            </div>

            <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 sm:p-4 text-center space-y-0.5">
              <div className="text-xl sm:text-2xl font-black text-primary">
                {displaySavings > 0 ? `৳${displaySavings.toLocaleString()}` : deliveryLabel}
              </div>
              <div className="text-[11px] font-semibold text-muted-foreground">
                {displaySavings > 0 ? 'You Save' : 'Delivery'}
              </div>
            </div>
          </div>

          {/* Trust Highlights */}
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 pt-1 text-xs font-medium text-muted-foreground">
            {highlights.map((h, i) => (
              <span key={i} className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-primary shrink-0" />
                {h}
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5 text-primary font-semibold">
              <Truck className="h-3.5 w-3.5 shrink-0" />
              {deliveryLabel}
            </span>
          </div>
        </div>

        {/* 3. Product Selection Header + Live Progress Counter */}
        <div className="sticky top-14 z-30 bg-background/95 backdrop-blur-md border border-border rounded-xl p-3 sm:p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-extrabold text-foreground">
                Choose Your {requiredQty} Products
              </h2>
              <Badge
                variant={totalSelected === requiredQty ? 'default' : 'secondary'}
                className="text-xs font-black px-2.5 py-0.5 rounded-full"
              >
                {totalSelected} / {requiredQty}
              </Badge>
            </div>
            <p className="text-[11px] sm:text-xs text-muted-foreground">
              Pick any combination of designs, sizes, or multiple units of the same product.
            </p>
          </div>

          {products.length > 6 && (
            <div className="relative w-full sm:w-56">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="Search design or SKU..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 h-8 text-xs bg-card"
              />
            </div>
          )}
        </div>

        {/* 4. 1:1 Ratio Product Cards Grid (Out-of-stock auto-hidden) */}
        {filteredProducts.length === 0 ? (
          <div className="bg-card rounded-2xl border border-border p-12 text-center space-y-2">
            <Package className="h-10 w-10 text-muted-foreground/40 mx-auto" />
            <p className="text-sm font-semibold text-foreground">No products found</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 sm:gap-3.5">
            {filteredProducts.map((product) => {
              const productId = String(product._id);
              const inStockVariants = Array.isArray(product.variants)
                ? product.variants.filter((v: any) => (Number(v?.stock) || 0) > 0)
                : [];
              const hasVariants = inStockVariants.length > 0;
              const totalStock = getProductTotalStock(product);
              const unitPrice = getProductRegularUnitPrice(product);
              const productSelections = getSelectedItemsForProduct(productId);
              const productSelectedCount = productSelections.reduce((s, it) => s + it.quantity, 0);
              const isSelected = productSelectedCount > 0;

              return (
                <div
                  key={productId}
                  className={`group relative flex flex-col rounded-xl border bg-card overflow-hidden transition-all ${
                    isSelected
                      ? 'border-primary ring-2 ring-primary/25 shadow-md'
                      : 'border-border hover:border-primary/40 shadow-xs'
                  }`}
                >
                  {/* Admin 3-dot Product Menu */}
                  <ProductAdminMenu
                    product={{ _id: product._id, name: product.name, slug: product.slug }}
                    variant="card"
                    className="absolute top-2 right-2 z-20"
                  />

                  {/* 1:1 Image */}
                  <div
                    onClick={() => {
                      if (hasVariants) {
                        setVariantModalProduct(product);
                      } else {
                        handleAdjustItem(product, 1, undefined, undefined, totalStock);
                      }
                    }}
                    className="relative w-full aspect-square bg-muted/40 overflow-hidden cursor-pointer"
                  >
                    {product.images?.[0] ? (
                      <img
                        src={product.images[0]}
                        alt={product.name}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        loading="lazy"
                      />
                    ) : (
                      <div className="h-full w-full flex items-center justify-center text-muted-foreground">
                        <Package className="h-8 w-8 opacity-40" />
                      </div>
                    )}

                    {/* Top-left SKU */}
                    {product.sku && (
                      <span className="absolute top-2 left-2 bg-foreground/80 text-background text-[10px] font-bold px-1.5 py-0.5 rounded">
                        {product.sku}
                      </span>
                    )}

                    {/* Bottom-left Stock */}
                    <span className="absolute bottom-2 left-2 bg-background/90 backdrop-blur-xs text-foreground border border-border/60 text-[10px] font-semibold px-1.5 py-0.5 rounded">
                      Stock: {totalStock}
                    </span>

                    {/* Selected checkmark & count badge */}
                    {isSelected && (
                      <div className="absolute bottom-2 right-2 bg-primary text-primary-foreground text-[11px] font-black px-2 py-0.5 rounded-full flex items-center gap-1 shadow-md">
                        <Check className="h-3 w-3" />
                        {productSelectedCount}
                      </div>
                    )}
                  </div>

                  {/* Card Body */}
                  <div className="flex flex-col flex-1 justify-between p-2.5 sm:p-3 gap-2">
                    <div className="space-y-1">
                      <h3 className="text-xs sm:text-sm font-semibold text-foreground line-clamp-2 leading-snug">
                        {product.name}
                      </h3>
                      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                        <span>Regular: ৳{Math.round(unitPrice).toLocaleString()}</span>
                        {hasVariants && (
                          <span className="text-[10px] font-semibold text-primary">
                            {inStockVariants.length} variants
                          </span>
                        )}
                      </div>

                      {/* Selected variant chips for this product */}
                      {productSelections.length > 0 && hasVariants && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {productSelections.map((sel, i) => (
                            <span
                              key={i}
                              className="inline-flex items-center gap-1 text-[10px] font-semibold bg-primary/10 text-primary px-1.5 py-0.5 rounded"
                            >
                              {[sel.color, sel.size].filter(Boolean).join('/')} ×{sel.quantity}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Action Controls */}
                    {hasVariants ? (
                      <Button
                        type="button"
                        size="sm"
                        variant={isSelected ? 'default' : 'outline'}
                        onClick={() => setVariantModalProduct(product)}
                        className="w-full h-8 text-xs font-bold"
                      >
                        {isSelected ? `Change Variant (${productSelectedCount})` : 'Select Size / Color'}
                      </Button>
                    ) : isSelected ? (
                      <div className="flex items-center justify-between gap-1 bg-primary/10 border border-primary/30 rounded-lg p-1">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-6 w-6 rounded-md hover:bg-primary hover:text-primary-foreground"
                          onClick={() => handleAdjustItem(product, -1)}
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </Button>
                        <span className="text-xs font-black text-primary">
                          {productSelectedCount} pcs
                        </span>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-6 w-6 rounded-md hover:bg-primary hover:text-primary-foreground"
                          onClick={() =>
                            handleAdjustItem(product, 1, undefined, undefined, totalStock)
                          }
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          handleAdjustItem(product, 1, undefined, undefined, totalStock)
                        }
                        className="w-full h-8 text-xs font-bold gap-1 hover:bg-primary hover:text-primary-foreground hover:border-primary"
                      >
                        <Plus className="h-3.5 w-3.5" /> Select
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 5. Scroll-triggered Floating Order Now & WhatsApp Buttons */}
      <div
        className={`fixed bottom-[70px] md:bottom-4 left-1/2 -translate-x-1/2 z-40 max-w-[96vw] transition-all duration-300 ease-out ${
          showFloatingCta || totalSelected > 0
            ? 'translate-y-0 opacity-100 pointer-events-auto'
            : 'translate-y-24 opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-1.5 sm:gap-2">
          <Badge
            variant={totalSelected === requiredQty ? 'default' : 'secondary'}
            className="rounded-full px-2 sm:px-2.5 h-8 sm:h-9 text-[10px] sm:text-xs font-black shadow-lg shrink-0 flex items-center gap-1"
          >
            <Layers className="h-3 w-3" />
            {totalSelected}/{requiredQty}
          </Badge>

          <Button
            type="button"
            size="sm"
            onClick={handleProceedToCheckout}
            className="rounded-full px-3.5 sm:px-5 h-8 sm:h-9 text-[11px] sm:text-xs font-bold gap-1.5 bg-primary text-primary-foreground shadow-lg hover:bg-primary/90 hover:scale-[1.03] active:scale-95 transition-all cursor-pointer shrink-0"
          >
            <ShoppingBag className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            Order Now
            <span className="hidden sm:inline opacity-90">• ৳{comboPrice.toLocaleString()}</span>
          </Button>

          {waHref && (
            <Button
              asChild
              variant="outline"
              size="sm"
              className="rounded-full px-3 sm:px-4 h-8 sm:h-9 text-[11px] sm:text-xs font-bold gap-1.5 shadow-lg bg-background border-2 border-[#075E54] text-[#075E54] hover:bg-[#075E54] hover:text-white hover:scale-[1.03] active:scale-95 transition-all shrink-0"
            >
              <a href={waHref} target="_blank" rel="noopener noreferrer">
                <svg className="h-3.5 w-3.5 sm:h-4 sm:w-4 fill-current shrink-0" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.067 2.877 1.215 3.076.149.198 2.095 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" /></svg>
                WhatsApp Us
              </a>
            </Button>
          )}
        </div>
      </div>

      {/* Variant Selector Dialog (In-Stock Variants Only) */}
      <Dialog
        open={Boolean(variantModalProduct)}
        onOpenChange={(open) => !open && setVariantModalProduct(null)}
      >
        <DialogContent className="sm:max-w-md max-h-[85vh] overflow-y-auto">
          {variantModalProduct && (
            <>
              <DialogHeader>
                <DialogTitle className="text-base font-bold pr-6">
                  {variantModalProduct.name}
                </DialogTitle>
                <DialogDescription className="text-xs">
                  Choose your preferred size/color and quantity (Selected: {totalSelected} / {requiredQty})
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-2 py-2">
                {(variantModalProduct.variants || [])
                  .filter((v: any) => (Number(v?.stock) || 0) > 0)
                  .map((variant: any, idx: number) => {
                    const qty = getSelectedQtyForKey(
                      String(variantModalProduct._id),
                      variant.color,
                      variant.size
                    );
                    const label =
                      [variant.color, variant.size].filter(Boolean).join(' / ') || 'Standard';

                    return (
                      <div
                        key={variant._id || idx}
                        className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border ${
                          qty > 0 ? 'border-primary bg-primary/5' : 'border-border bg-card'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {variant.image && (
                            <img
                              src={variant.image}
                              alt={label}
                              className="h-10 w-10 rounded-md object-cover border border-border shrink-0"
                            />
                          )}
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-foreground truncate">
                              {label}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              Stock: {variant.stock} • Regular ৳
                              {Math.round(
                                getProductRegularUnitPrice(
                                  variantModalProduct,
                                  variant.color,
                                  variant.size
                                )
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <Button
                            type="button"
                            size="icon"
                            variant="outline"
                            className="h-8 w-8"
                            disabled={qty <= 0}
                            onClick={() =>
                              handleAdjustItem(
                                variantModalProduct,
                                -1,
                                variant.color,
                                variant.size,
                                Number(variant.stock) || 0
                              )
                            }
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </Button>
                          <span className="w-6 text-center text-sm font-bold text-foreground">
                            {qty}
                          </span>
                          <Button
                            type="button"
                            size="icon"
                            variant="outline"
                            className="h-8 w-8"
                            onClick={() =>
                              handleAdjustItem(
                                variantModalProduct,
                                1,
                                variant.color,
                                variant.size,
                                Number(variant.stock) || 0
                              )
                            }
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  onClick={() => setVariantModalProduct(null)}
                  className="w-full"
                >
                  Done ({totalSelected} / {requiredQty} Selected)
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Admin Inline 3:1 Banner Modal */}
      <Dialog open={bannerModalOpen} onOpenChange={setBannerModalOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{bannerImage ? 'Change Combo Banner (3:1)' : 'Add Combo Banner (3:1)'}</DialogTitle>
            <DialogDescription>
              Recommended aspect ratio is 3:1 (e.g., 1500×500 px). Changes apply immediately.
            </DialogDescription>
          </DialogHeader>
          <div className="py-2">
            <ImageUpload
              value={draftBanner}
              onUpload={(url) => setDraftBanner(url)}
              aspect="banner"
              folder="combos"
              label="Upload 3:1 Combo Banner"
              className="aspect-[3/1]"
            />
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setBannerModalOpen(false)}>
              Cancel
            </Button>
            <Button type="button" disabled={savingBanner || !draftBanner} onClick={handleSaveBanner}>
              {savingBanner && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Save Banner
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
