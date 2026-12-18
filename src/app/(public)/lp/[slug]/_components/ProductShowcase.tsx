'use client'; 

import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Star } from 'lucide-react';
import Image from 'next/image';
import { generateHtml } from '@/lib/server-html';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { addToCart } from '@/store/slices/cartSlice';
import { toast } from 'sonner';
import { fbEvent } from '@/lib/fpixel';
import { ttEvent } from '@/lib/tiktok';

export default function ProductShowcase({ content, productShowcaseCount }: { content: any; productShowcaseCount?: number }) {
  const dispatch = useAppDispatch();
  const cartItems = useAppSelector((state) => state.cart.items);
  const [descExpanded, setDescExpanded] = useState(false);
  const [descOverflows, setDescOverflows] = useState(false);
  const descRef = useRef<HTMLDivElement | null>(null);

  const variants = useMemo(
    () => (Array.isArray(content.variants) ? content.variants : []),
    [content.variants]
  );
  const uniqueColors = useMemo(
    () => Array.from(new Set(variants.map((v: any) => v.color).filter(Boolean))) as string[],
    [variants]
  );
  const defaultVariant = useMemo(
    () => variants.find((v: any) => (v.stock ?? 0) > 0) || variants[0] || null,
    [variants]
  );
  const [selectedColor, setSelectedColor] = useState<string>(defaultVariant?.color || '');
  const [selectedSize, setSelectedSize] = useState<string>(defaultVariant?.size || '');

  useEffect(() => {
    setSelectedColor(defaultVariant?.color || '');
    setSelectedSize(defaultVariant?.size || '');
  }, [content.productId, defaultVariant?.color, defaultVariant?.size]);

  const availableSizes = useMemo(() => {
    const filtered = selectedColor
      ? variants.filter((v: any) => v.color === selectedColor)
      : variants;
    return Array.from(new Set(filtered.map((v: any) => v.size).filter(Boolean))) as string[];
  }, [variants, selectedColor]);

  const activeVariant = useMemo(() => {
    if (variants.length === 0) return null;
    return (
      variants.find(
        (v: any) =>
          (!selectedColor || v.color === selectedColor) &&
          (!selectedSize || v.size === selectedSize)
      ) ||
      variants.find((v: any) => !selectedColor || v.color === selectedColor) ||
      variants[0]
    );
  }, [variants, selectedColor, selectedSize]);

  const displayRegularPrice = Number(
    activeVariant && activeVariant.price > 0 ? activeVariant.price : content.price || 0
  );
  const displaySalePrice =
    activeVariant && activeVariant.salePrice && activeVariant.salePrice > 0
      ? Number(activeVariant.salePrice)
      : !activeVariant && content.salePrice
      ? Number(content.salePrice)
      : undefined;
  const displayUnitPrice = Number(displaySalePrice || displayRegularPrice || 0);
  const displayImage =
    (activeVariant?.image && !String(activeVariant.image).includes('product-placeholder')
      ? activeVariant.image
      : '') ||
    content.image ||
    content.productImage ||
    '';

  const rawDesc = content.shortDescription || content.description || '';
  const renderedDescHtml = useMemo(() => (rawDesc ? generateHtml(rawDesc) : ''), [rawDesc]);

  useEffect(() => {
    setDescExpanded(false);
  }, [rawDesc]);

  useEffect(() => {
    const el = descRef.current;
    if (!el || descExpanded) return;
    setDescOverflows(el.scrollHeight > el.clientHeight + 2);
  }, [renderedDescHtml, descExpanded]);

  const hasTrackedViewRef = useRef<string | null>(null);
  useEffect(() => {
    if (!content.productId) return;
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')) return;
    if (hasTrackedViewRef.current === content.productId) return;
    hasTrackedViewRef.current = content.productId;

    const unitPrice = Number(content.salePrice || content.price || 0);
    const viewContentPayload = {
      content_ids: [content.productId],
      content_name: content.title,
      content_type: 'product',
      value: unitPrice,
      currency: 'BDT',
      contents: [{ id: content.productId, quantity: 1, item_price: unitPrice }],
    };
    fbEvent('ViewContent', viewContentPayload, { country: 'bd' });
    ttEvent('ViewContent', viewContentPayload, { country: 'bd' });
  }, [content.productId, content.title, content.salePrice, content.price]);

  return (
    <div className="container mx-auto px-4 max-w-6xl">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
        {/* Product Image */}
        <div className="relative group">
          <div className="absolute -inset-4 bg-primary/10 rounded-[3rem] blur-2xl group-hover:bg-primary/20 transition-all" />
          {(() => {
            const rawImg = displayImage;
            const resolvedImg = rawImg && !String(rawImg).includes('product-placeholder') ? rawImg : '';
            return resolvedImg ? (
              <Image
                src={resolvedImg}
                alt={content.title || 'Product'}
                width={600}
                height={600}
                priority
                unoptimized
                className="relative w-full h-auto rounded-[2rem] shadow-2xl object-cover"
              />
            ) : (
              <div className="relative w-full aspect-square rounded-[2rem] shadow-2xl bg-muted flex items-center justify-center text-muted-foreground text-sm font-semibold">
                No Product Image
              </div>
            );
          })()}
          {content.price > 0 && content.salePrice && content.salePrice < content.price && (
            <div className="absolute top-6 right-6 bg-red-600 text-white font-black px-6 py-2 rounded-full shadow-xl rotate-3">
              -{Math.round(((content.price - content.salePrice) / content.price) * 100)}% OFF
            </div>
          )}
          {content.price > 0 && content.salePrice && content.salePrice >= content.price && (
             <div className="absolute top-6 right-6 bg-emerald-600 text-white font-black px-6 py-2 rounded-full shadow-xl rotate-3">
               SALE
             </div>
          )}
        </div>

        {/* Product Details */}
        <div className="space-y-8">
          <div className="space-y-4">
            <div className="flex items-center gap-1 text-orange-500">
               {[1,2,3,4,5].map(i => <Star key={i} className="h-4 w-4 fill-current" />)}
               <span className="text-xs font-bold text-muted-foreground ml-2">(4.9/5 Based on 120+ Reviews)</span>
            </div>
            <h2 className="text-xl md:text-2xl font-bold tracking-tight leading-snug text-foreground">
              {content.title}
            </h2>
            <div className="flex items-baseline gap-4">
              <span className="text-4xl font-black text-primary">৳{displayUnitPrice}</span>
              {displaySalePrice && displaySalePrice < displayRegularPrice && (
                <span className="text-2xl text-muted-foreground line-through opacity-50 font-bold">৳{displayRegularPrice}</span>
              )}
            </div>
          </div>

          {(uniqueColors.length > 0 || availableSizes.length > 0) && (
            <div className="space-y-4">
              {uniqueColors.length > 0 && (
                <div className="space-y-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    কালার (Color): <span className="text-foreground">{selectedColor}</span>
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {uniqueColors.map((color) => {
                      const hasStock = variants.some((v: any) => v.color === color && (v.stock ?? 0) > 0);
                      const isSelected = selectedColor === color;
                      return (
                        <button
                          key={color}
                          type="button"
                          onClick={() => {
                            setSelectedColor(color);
                            const matchingSizes = variants.filter((v: any) => v.color === color);
                            const firstInStock = matchingSizes.find((v: any) => (v.stock ?? 0) > 0) || matchingSizes[0];
                            if (firstInStock?.size) setSelectedSize(firstInStock.size);
                          }}
                          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                            isSelected
                              ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                              : 'bg-background text-foreground border-border hover:border-primary/60'
                          } ${!hasStock ? 'opacity-50 line-through' : ''}`}
                        >
                          {color}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {availableSizes.length > 0 && (
                <div className="space-y-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    সাইজ (Size): <span className="text-foreground">{selectedSize}</span>
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {availableSizes.map((size) => {
                      const matched = variants.find(
                        (v: any) => (!selectedColor || v.color === selectedColor) && v.size === size
                      );
                      const inStock = matched ? (matched.stock ?? 0) > 0 : true;
                      const isSelected = selectedSize === size;
                      return (
                        <button
                          key={size}
                          type="button"
                          disabled={!inStock}
                          onClick={() => setSelectedSize(size)}
                          className={`min-w-[2.75rem] px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                            isSelected
                              ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                              : 'bg-background text-foreground border-border hover:border-primary/60'
                          } ${!inStock ? 'opacity-40 line-through cursor-not-allowed' : ''}`}
                        >
                          {size}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {renderedDescHtml && (
            <div className="space-y-1.5">
              <div className="relative">
                <div
                  ref={descRef}
                  className={`ProseMirror !px-0 !py-0 max-w-none text-base md:text-lg text-muted-foreground leading-relaxed ${
                    descExpanded ? '' : 'max-h-[4.9rem] overflow-hidden'
                  }`}
                  dangerouslySetInnerHTML={{ __html: renderedDescHtml }}
                />
                {!descExpanded && descOverflows && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t from-background to-transparent" />
                )}
              </div>
              {(descOverflows || descExpanded) && (
                <button
                  type="button"
                  onClick={() => setDescExpanded((v) => !v)}
                  className="text-sm font-bold text-primary hover:underline cursor-pointer"
                >
                  {descExpanded ? 'Show less' : 'More'}
                </button>
              )}
            </div>
          )}

          {Array.isArray(content.benefits) && content.benefits.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {content.benefits.map((benefit: string, idx: number) => (
                <div key={idx} className="flex items-center gap-3 bg-gray-50 p-4 rounded-2xl border-2 border-transparent hover:border-primary/20 transition-all">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                  <span className="font-bold text-sm text-gray-800">{benefit}</span>
                </div>
              ))}
            </div>
          )}

          <div className="pt-2 flex flex-nowrap sm:flex-wrap items-center gap-2.5 sm:gap-3">
             <a 
               href="#order" 
               onClick={(e) => {
                 e.preventDefault();
                 if (activeVariant && (activeVariant.stock ?? 0) <= 0) {
                   toast.error('এই ভ্যারিয়েন্টটি বর্তমানে স্টক আউট। অন্য সাইজ বা কালার সিলেক্ট করুন।');
                   return;
                 }
                 const unitPrice = displayUnitPrice;
                 if (content.productId && !(typeof window !== 'undefined' && window.location.pathname.startsWith('/admin'))) {
                   const addToCartPayload = {
                     content_ids: [content.productId],
                     content_name: content.title,
                     content_type: 'product',
                     value: unitPrice,
                     currency: 'BDT',
                     contents: [{ id: content.productId, quantity: 1, item_price: unitPrice }],
                   };
                   fbEvent('AddToCart', addToCartPayload, { country: 'bd' });
                   ttEvent('AddToCart', addToCartPayload, { country: 'bd' });
                 }
                 window.dispatchEvent(new CustomEvent('select-lp-product', {
                   detail: {
                     productId: content.productId,
                     productName: content.title,
                     price: unitPrice,
                     productImage: displayImage,
                     isFreeDelivery: content.isFreeDelivery,
                     variants,
                     selectedColor: selectedColor || '',
                     selectedSize: selectedSize || '',
                   }
                 }));
                 setTimeout(() => {
                   document.getElementById('order')?.scrollIntoView({ behavior: 'smooth' });
                 }, 100);
               }}
               className="inline-flex items-center justify-center flex-1 sm:flex-none bg-primary text-primary-foreground h-10 sm:h-11 px-4 sm:px-7 rounded-xl font-bold text-xs sm:text-sm hover:bg-primary/90 transition-colors shadow-sm whitespace-nowrap"
             >
               Order Now
             </a>
             {productShowcaseCount && productShowcaseCount > 1 && (
               <button
                 type="button"
                 onClick={() => {
                   if (activeVariant && (activeVariant.stock ?? 0) <= 0) {
                     toast.error('এই ভ্যারিয়েন্টটি বর্তমানে স্টক আউট। অন্য সাইজ বা কালার সিলেক্ট করুন।');
                     return;
                   }
                   const existing = cartItems.find(
                     (item: any) =>
                       item.productId === content.productId &&
                       (item.color || '') === (selectedColor || '') &&
                       (item.size || '') === (selectedSize || '')
                   );
                   if (existing) {
                     toast.info('Already added to cart');
                     return;
                   }
                   dispatch(addToCart({
                     productId: content.productId,
                     name: content.title,
                     price: displayUnitPrice,
                     basePrice: displayRegularPrice,
                     quantity: 1,
                     color: selectedColor || undefined,
                     size: selectedSize || undefined,
                     image: displayImage
                   }));
                   
                   // Add To Cart Pixel Tracking
                   const addToCartPayload = {
                     content_ids: [content.productId],
                     content_name: content.title,
                     content_type: 'product',
                     value: displayUnitPrice,
                     currency: 'BDT',
                     num_items: 1,
                     contents: [{
                       id: content.productId,
                       quantity: 1,
                       item_price: displayUnitPrice
                     }]
                   };
                   fbEvent('AddToCart', addToCartPayload, { em: '', ph: '' });
                   ttEvent('AddToCart', addToCartPayload, { em: '', ph: '' });
                   
                   // Propagate selection to the checkout form
                   window.dispatchEvent(new CustomEvent('select-lp-product', {
                     detail: {
                       productId: content.productId,
                       productName: content.title,
                       price: displayUnitPrice,
                       productImage: displayImage,
                       isFreeDelivery: content.isFreeDelivery,
                       variants,
                       selectedColor: selectedColor || '',
                       selectedSize: selectedSize || '',
                     }
                   }));
                   
                   toast.success(`"${content.title}" added to cart!`);
                 }}
                 className="inline-flex items-center justify-center flex-1 sm:flex-none border border-foreground text-foreground h-10 sm:h-11 px-4 sm:px-6 rounded-xl font-bold text-xs sm:text-sm hover:bg-muted transition-colors whitespace-nowrap"
               >
                 Add to Cart
               </button>
             )}
          </div>
        </div>
      </div>
    </div>
  );
}
