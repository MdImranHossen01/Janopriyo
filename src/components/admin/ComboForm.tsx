'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  Check,
  Loader2,
  Package,
  Plus,
  Search,
  Sparkles,
  Truck,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ImageUpload } from '@/components/ui/image-upload';
import { toast } from 'sonner';
import { sanitizeSlugInput } from '@/lib/slugify';
import {
  ComboDeliveryType,
  generateComboSlug,
  getProductRegularUnitPrice,
  getProductTotalStock,
  isProductAvailableForCombo,
} from '@/lib/combo-utils';

interface ComboFormProps {
  initialData?: any;
  isEdit?: boolean;
}

export function ComboForm({ initialData, isEdit = false }: ComboFormProps) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [allProducts, setAllProducts] = useState<any[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [slugTouched, setSlugTouched] = useState(isEdit);

  const [name, setName] = useState(initialData?.name || '');
  const [slug, setSlug] = useState(initialData?.slug || '');
  const [subtitle, setSubtitle] = useState(initialData?.subtitle || '');
  const [description, setDescription] = useState(initialData?.description || '');
  const [metaTitle, setMetaTitle] = useState(initialData?.metaTitle || '');
  const [metaDescription, setMetaDescription] = useState(initialData?.metaDescription || '');
  const [comboPrice, setComboPrice] = useState(
    initialData?.comboPrice !== undefined ? String(initialData.comboPrice) : ''
  );
  const [compareAtPrice, setCompareAtPrice] = useState(
    initialData?.compareAtPrice !== undefined && initialData?.compareAtPrice !== null
      ? String(initialData.compareAtPrice)
      : ''
  );
  const [requiredQuantity, setRequiredQuantity] = useState(
    initialData?.requiredQuantity !== undefined ? String(initialData.requiredQuantity) : '3'
  );
  const [cardImage, setCardImage] = useState(initialData?.cardImage || '');
  const [bannerImage, setBannerImage] = useState(initialData?.bannerImage || '');
  const [deliveryType, setDeliveryType] = useState<ComboDeliveryType>(
    initialData?.deliveryType || 'free'
  );
  const [flatDeliveryCharge, setFlatDeliveryCharge] = useState(
    initialData?.flatDeliveryCharge !== undefined ? String(initialData.flatDeliveryCharge) : '60'
  );
  const [deliveryChargeInsideDhaka, setDeliveryChargeInsideDhaka] = useState(
    initialData?.deliveryChargeInsideDhaka !== undefined
      ? String(initialData.deliveryChargeInsideDhaka)
      : '60'
  );
  const [deliveryChargeOutsideDhaka, setDeliveryChargeOutsideDhaka] = useState(
    initialData?.deliveryChargeOutsideDhaka !== undefined
      ? String(initialData.deliveryChargeOutsideDhaka)
      : '120'
  );
  const [highlightsText, setHighlightsText] = useState(
    Array.isArray(initialData?.highlights) && initialData.highlights.length > 0
      ? initialData.highlights.join('\n')
      : '100% Export Quality\nNationwide Home Delivery\nCash on Delivery'
  );
  const [isActive, setIsActive] = useState(initialData?.isActive !== false);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>(() => {
    if (!Array.isArray(initialData?.products)) return [];
    return initialData.products.map((p: any) => (typeof p === 'string' ? p : String(p._id)));
  });

  useEffect(() => {
    async function loadProducts() {
      try {
        setLoadingProducts(true);
        const res = await fetch('/api/products?limit=1000');
        if (res.ok) {
          const data = await res.json();
          const list = Array.isArray(data) ? data : data.products || [];
          setAllProducts(list);
        }
      } catch {
        toast.error('Failed to load products');
      } finally {
        setLoadingProducts(false);
      }
    }
    loadProducts();
  }, []);

  const handleNameChange = (val: string) => {
    setName(val);
    if (!slugTouched) {
      setSlug(generateComboSlug(val));
    }
  };

  const toggleProduct = (productId: string) => {
    setSelectedProductIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  };

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return allProducts;
    return allProducts.filter((p) => {
      const n = String(p.name || '').toLowerCase();
      const s = String(p.sku || '').toLowerCase();
      return n.includes(q) || s.includes(q);
    });
  }, [allProducts, productSearch]);

  const selectedProducts = useMemo(() => {
    const map = new Map(allProducts.map((p) => [String(p._id), p]));
    return selectedProductIds.map((id) => map.get(id)).filter(Boolean);
  }, [allProducts, selectedProductIds]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!name.trim()) {
      toast.error('Please enter a combo offer name');
      return;
    }
    if (comboPrice === '' || Number(comboPrice) < 0) {
      toast.error('Please enter a valid combo offer price');
      return;
    }
    const qty = parseInt(requiredQuantity, 10);
    if (!qty || qty < 1) {
      toast.error('Number of products must be at least 1');
      return;
    }
    if (selectedProductIds.length === 0) {
      toast.error('Please select at least 1 product for this combo offer');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        slug: slug.trim() || generateComboSlug(name),
        subtitle: subtitle.trim(),
        description: description.trim(),
        metaTitle: metaTitle.trim(),
        metaDescription: metaDescription.trim(),
        comboPrice: Number(comboPrice),
        compareAtPrice: compareAtPrice.trim() ? Number(compareAtPrice) : '',
        requiredQuantity: qty,
        cardImage,
        bannerImage,
        deliveryType,
        flatDeliveryCharge: Number(flatDeliveryCharge) || 0,
        deliveryChargeInsideDhaka: Number(deliveryChargeInsideDhaka) || 0,
        deliveryChargeOutsideDhaka: Number(deliveryChargeOutsideDhaka) || 0,
        highlights: highlightsText
          .split('\n')
          .map((line: string) => line.trim())
          .filter(Boolean),
        isActive,
        products: selectedProductIds,
      };

      const endpoint = isEdit ? `/api/combos/${initialData._id}` : '/api/combos';
      const method = isEdit ? 'PUT' : 'POST';

      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.message || 'Failed to save combo offer');
        return;
      }

      toast.success(isEdit ? 'Combo offer updated successfully!' : 'Combo offer created successfully!');
      router.push('/admin/combos');
      router.refresh();
    } catch {
      toast.error('Something went wrong while saving combo offer');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6 pb-12 w-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="icon" asChild>
            <Link href="/admin/combos">
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              {isEdit ? 'Edit Combo Offer' : 'Create New Combo Offer'}
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Configure combo pricing, custom delivery rate, 3:1 banner, and eligible products.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5">
            <Switch checked={isActive} onCheckedChange={setIsActive} id="combo-active" />
            <Label htmlFor="combo-active" className="text-xs font-semibold cursor-pointer">
              {isActive ? 'Active' : 'Hidden'}
            </Label>
          </div>
          <Button type="submit" disabled={saving} className="gap-2">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {isEdit ? 'Update Combo' : 'Create Combo'}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Details, Pricing, Delivery */}
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Basic Information</CardTitle>
              <CardDescription>Combo title, auto-generated URL slug, and summary text.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="combo-name">Combo Offer Name *</Label>
                <Input
                  id="combo-name"
                  placeholder="e.g. 5 Piece Premium Polo Shirt Combo"
                  value={name}
                  onChange={(e) => handleNameChange(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="combo-slug">URL Slug (Auto-generated)</Label>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground bg-muted px-2.5 py-2 rounded-md border border-border shrink-0">
                    /combo/
                  </span>
                  <Input
                    id="combo-slug"
                    placeholder="polo-shirt-combo"
                    value={slug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      setSlug(sanitizeSlugInput(e.target.value));
                    }}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="combo-subtitle">Short Subtitle (Optional)</Label>
                <Textarea
                  id="combo-subtitle"
                  rows={2}
                  placeholder="e.g. Pick any 3 products of your choice for just ৳1,050."
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="combo-highlights">Trust Highlights (1 per line, optional)</Label>
                <Textarea
                  id="combo-highlights"
                  rows={3}
                  value={highlightsText}
                  onChange={(e) => setHighlightsText(e.target.value)}
                  placeholder="100% Export Quality"
                />
              </div>

              <div className="pt-2 border-t border-border/60 space-y-4">
                <div>
                  <p className="text-sm font-semibold text-foreground">SEO Metadata (Optional)</p>
                  <p className="text-xs text-muted-foreground">
                    Leave blank to auto-generate from combo title and subtitle.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="combo-meta-title">Meta Title</Label>
                  <Input
                    id="combo-meta-title"
                    placeholder="e.g. 5 Piece Polo Shirt Combo Offer | Special Price"
                    value={metaTitle}
                    onChange={(e) => setMetaTitle(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="combo-meta-description">Meta Description</Label>
                  <Textarea
                    id="combo-meta-description"
                    rows={2}
                    placeholder="SEO summary for Google search and social sharing..."
                    value={metaDescription}
                    onChange={(e) => setMetaDescription(e.target.value)}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Pricing &amp; Quantity Rules</CardTitle>
              <CardDescription>
                Set fixed combo price and exact number of items customers must pick.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="combo-price">Combo Price (৳) *</Label>
                <Input
                  id="combo-price"
                  type="number"
                  min={0}
                  step="any"
                  placeholder="1050"
                  value={comboPrice}
                  onChange={(e) => setComboPrice(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="combo-qty">Number of Products *</Label>
                <Input
                  id="combo-qty"
                  type="number"
                  min={1}
                  placeholder="3"
                  value={requiredQuantity}
                  onChange={(e) => setRequiredQuantity(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="combo-compare">Regular Price (Optional)</Label>
                <Input
                  id="combo-compare"
                  type="number"
                  min={0}
                  step="any"
                  placeholder="Auto from items"
                  value={compareAtPrice}
                  onChange={(e) => setCompareAtPrice(e.target.value)}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Truck className="h-4 w-4 text-primary" />
                Combo Delivery Rate (Overrides System Rate)
              </CardTitle>
              <CardDescription>
                System delivery rates will NOT apply to orders placed from this combo offer.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { value: 'free', label: 'Free Delivery' },
                    { value: 'flat', label: 'Flat Rate' },
                    { value: 'zone', label: 'Inside / Outside Dhaka' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDeliveryType(opt.value)}
                    className={`rounded-lg border px-3 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                      deliveryType === opt.value
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-background text-foreground border-border hover:bg-muted'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {deliveryType === 'flat' && (
                <div className="space-y-1.5 max-w-xs">
                  <Label htmlFor="flat-delivery">Flat Delivery Charge (৳)</Label>
                  <Input
                    id="flat-delivery"
                    type="number"
                    min={0}
                    value={flatDeliveryCharge}
                    onChange={(e) => setFlatDeliveryCharge(e.target.value)}
                  />
                </div>
              )}

              {deliveryType === 'zone' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="inside-dhaka">Inside Dhaka (৳)</Label>
                    <Input
                      id="inside-dhaka"
                      type="number"
                      min={0}
                      value={deliveryChargeInsideDhaka}
                      onChange={(e) => setDeliveryChargeInsideDhaka(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="outside-dhaka">Outside Dhaka (৳)</Label>
                    <Input
                      id="outside-dhaka"
                      type="number"
                      min={0}
                      value={deliveryChargeOutsideDhaka}
                      onChange={(e) => setDeliveryChargeOutsideDhaka(e.target.value)}
                    />
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Product Picker */}
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">
                    Combo Products ({selectedProductIds.length} Selected)
                  </CardTitle>
                  <CardDescription>
                    Select all products customers can choose from. Out-of-stock products are automatically hidden on the storefront.
                  </CardDescription>
                </div>
                {selectedProductIds.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setSelectedProductIds([])}
                    className="text-xs text-destructive hover:text-destructive"
                  >
                    Clear All
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Selected chips */}
              {selectedProducts.length > 0 && (
                <div className="flex flex-wrap gap-1.5 p-2.5 rounded-lg bg-muted/40 border border-border">
                  {selectedProducts.map((p: any) => {
                    const available = isProductAvailableForCombo(p);
                    return (
                      <Badge
                        key={p._id}
                        variant={available ? 'secondary' : 'destructive'}
                        className="gap-1.5 py-1 pl-1.5 pr-2 text-xs"
                      >
                        {p.images?.[0] && (
                          <img
                            src={p.images[0]}
                            alt={p.name}
                            className="h-4 w-4 rounded object-cover"
                          />
                        )}
                        <span className="max-w-[160px] truncate">{p.name}</span>
                        {!available && <span className="text-[10px]">(Out of Stock)</span>}
                        <button
                          type="button"
                          onClick={() => toggleProduct(String(p._id))}
                          className="ml-0.5 hover:opacity-70"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </Badge>
                    );
                  })}
                </div>
              )}

              {/* Search input */}
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search products by name or SKU..."
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  className="pl-9"
                />
              </div>

              {/* Product List */}
              {loadingProducts ? (
                <div className="py-10 flex items-center justify-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading products...
                </div>
              ) : (
                <div className="max-h-96 overflow-y-auto divide-y divide-border rounded-lg border border-border">
                  {filteredProducts.length === 0 ? (
                    <div className="p-6 text-center text-sm text-muted-foreground">
                      No matching products found.
                    </div>
                  ) : (
                    filteredProducts.map((p: any) => {
                      const id = String(p._id);
                      const isSelected = selectedProductIds.includes(id);
                      const totalStock = getProductTotalStock(p);
                      const available = isProductAvailableForCombo(p);
                      const unitPrice = getProductRegularUnitPrice(p);

                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => toggleProduct(id)}
                          className={`w-full flex items-center gap-3 p-2.5 text-left transition-colors cursor-pointer ${
                            isSelected ? 'bg-primary/10' : 'hover:bg-muted/50'
                          }`}
                        >
                          <div
                            className={`h-5 w-5 rounded border flex items-center justify-center shrink-0 ${
                              isSelected
                                ? 'bg-primary border-primary text-primary-foreground'
                                : 'border-border bg-background'
                            }`}
                          >
                            {isSelected && <Check className="h-3.5 w-3.5" />}
                          </div>
                          <div className="h-11 w-11 rounded-md border border-border bg-muted overflow-hidden shrink-0 flex items-center justify-center">
                            {p.images?.[0] ? (
                              <img
                                src={p.images[0]}
                                alt={p.name}
                                className="h-full w-full object-cover"
                                loading="lazy"
                              />
                            ) : (
                              <Package className="h-4 w-4 text-muted-foreground" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs sm:text-sm font-semibold text-foreground truncate">
                              {p.name}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                              <span>৳{Math.round(unitPrice)}</span>
                              {p.sku && <span>SKU: {p.sku}</span>}
                              {p.variants?.length > 0 && (
                                <span>{p.variants.length} variants</span>
                              )}
                            </div>
                          </div>
                          <Badge
                            variant={available ? 'outline' : 'destructive'}
                            className="text-[10px] shrink-0"
                          >
                            {available ? `Stock: ${totalStock}` : 'Out of Stock (Hidden)'}
                          </Badge>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Media (1:1 Card Image + 3:1 Banner) */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Card Image (1:1 Ratio)</CardTitle>
              <CardDescription>
                Shown on Homepage &amp; /combo-offer cards. Optional — defaults to first product image.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <ImageUpload
                value={cardImage}
                onUpload={(url) => setCardImage(url)}
                aspect="square"
                folder="combos"
                label="Upload 1:1 Card Image"
              />
              {cardImage && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setCardImage('')}
                  className="w-full text-xs text-destructive"
                >
                  Remove Card Image
                </Button>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Combo Page Banner (3:1 Ratio)</CardTitle>
              <CardDescription>
                Displayed at the top of /combo/[slug]. Can also be changed/deleted inline via 3-dot menu.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <ImageUpload
                value={bannerImage}
                onUpload={(url) => setBannerImage(url)}
                aspect="banner"
                folder="combos"
                label="Upload 3:1 Banner"
                className="aspect-[3/1]"
              />
              {bannerImage && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setBannerImage('')}
                  className="w-full text-xs text-destructive"
                >
                  Remove Banner
                </Button>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </form>
  );
}
