/* eslint-disable @typescript-eslint/no-explicit-any */
'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { ShoppingBasket, Heart, Eye } from 'lucide-react';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { toggleWishlist } from '@/store/slices/wishlistSlice';
import { toast } from 'sonner';
import { useSession } from 'next-auth/react';
import { useState } from 'react';
import { QuickViewModal } from './QuickViewModal';
import { ProductActionMenu } from './ProductActionMenu';
import { validateAndAddToCart } from '@/lib/cart-seller';
import { fbEvent } from '@/lib/fpixel';
import { ttEvent } from '@/lib/tiktok';
import { RatingStars } from '@/components/ui/rating-stars';

interface ProductCardProps {
  product: {
    _id: string;
    name: string;
    slug: string;
    description?: string;
    shortDescription?: string;
    price: number;
    salePrice?: number;
    images: string[];
    isFeatured?: boolean;
    isNewArrival?: boolean;
    isTrending?: boolean;
    stock: number;
    categories?: any[];
    variants?: any[];
    ratings?: number;
    numReviews?: number;
    sku?: string;
    uploadedBy?: any;
    isFreeDelivery?: boolean;
  };
  isFlashSale?: boolean;
  priority?: boolean;
  layout?: string;
}

function stripHtml(html?: string): string {
  if (!html) return '';
  return String(html)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export default function ProductCardV8({ product: initialProduct, isFlashSale, priority }: ProductCardProps) {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const { data: session, status } = useSession();
  const wishlist = useAppSelector((state) => state.wishlist.items);
  const cartItems = useAppSelector((state) => state.cart.items);
  const isInWishlist = wishlist.includes(initialProduct._id);

  const hasVariants = Boolean(initialProduct.variants && initialProduct.variants.length > 0);
  const firstVariant = hasVariants ? initialProduct.variants![0] : null;

  const displayPrice =
    firstVariant && firstVariant.price !== undefined && firstVariant.price !== null
      ? Number(firstVariant.price)
      : Number(initialProduct.price ?? (initialProduct as any).retailPrice ?? 0);

  const rawSale = firstVariant
    ? firstVariant.salePrice !== undefined && firstVariant.salePrice !== null
      ? Number(firstVariant.salePrice)
      : undefined
    : initialProduct.salePrice !== undefined && initialProduct.salePrice !== null
    ? Number(initialProduct.salePrice)
    : undefined;

  const hasDiscount = Boolean(rawSale !== undefined && rawSale > 0 && rawSale < displayPrice);
  const displaySalePrice = hasDiscount ? rawSale : undefined;

  const product = {
    ...initialProduct,
    price: isNaN(displayPrice) ? 0 : displayPrice,
    salePrice: displaySalePrice,
    stock: firstVariant?.stock ?? initialProduct.stock ?? 0,
    sku: firstVariant?.sku ?? initialProduct.sku,
    images: firstVariant?.image
      ? [firstVariant.image, ...(initialProduct.images || []).filter((img: string) => img !== firstVariant.image)]
      : initialProduct.images || [],
  };

  const discount =
    hasDiscount && product.salePrice && product.price > 0
      ? Math.round(((product.price - product.salePrice) / product.price) * 100)
      : 0;

  const cleanDescription = stripHtml(product.shortDescription || product.description);

  const [showQuickViewModal, setShowQuickViewModal] = useState(false);

  const getTrackingUser = () => ({
    em: session?.user?.email || undefined,
    ph: (session?.user as any)?.phone || undefined,
    fn: session?.user?.name || undefined,
  });

  const buildCartItem = () => ({
    productId: (product as any).productId || product._id,
    resellerProductId: (product as any).productId ? product._id : undefined,
    name: product.name,
    price: product.salePrice ?? product.price,
    basePrice: product.price,
    quantity: 1,
    image: product.images?.[0],
    uploadedBy: (initialProduct as any).uploadedBy ? String((initialProduct as any).uploadedBy) : null,
    isFreeDelivery: Boolean((product as any).isFreeDelivery),
  });

  const trackAddToCart = () => {
    const addToCartPayload = {
      content_name: product.name,
      content_category: product.categories?.[0]?.name || 'Uncategorized',
      content_ids: [product._id],
      content_type: 'product',
      value: product.salePrice ?? product.price,
      currency: 'BDT',
      quantity: 1,
    };
    const trackingUser = getTrackingUser();
    fbEvent('AddToCart', addToCartPayload, trackingUser);
    ttEvent('AddToCart', addToCartPayload, trackingUser);
  };

  const handleAddToCartClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (product.stock === 0) {
      toast.error('This product is out of stock');
      return;
    }

    if (hasVariants) {
      setShowQuickViewModal(true);
      return;
    }

    await validateAndAddToCart({
      cartItems,
      newItem: buildCartItem(),
      dispatch,
      onSuccess: () => {
        trackAddToCart();
        toast.success(`${product.name} added to cart`);
      },
    });
  };

  const handleBuyNowClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (product.stock === 0) {
      toast.error('This product is out of stock');
      return;
    }

    if (hasVariants) {
      setShowQuickViewModal(true);
      return;
    }

    let added = false;
    await validateAndAddToCart({
      cartItems,
      newItem: buildCartItem(),
      dispatch,
      onSuccess: () => {
        added = true;
        trackAddToCart();
      },
    });

    if (added) {
      router.push('/checkout');
    }
  };

  const handleWishlist = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (status === 'unauthenticated') {
      toast.error('Please login to save to wishlist');
      return;
    }

    dispatch(toggleWishlist(product._id));
    const willBeInWishlist = !isInWishlist;

    try {
      const res = await fetch('/api/wishlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: product._id }),
      });

      if (!res.ok) {
        throw new Error('Server error updating wishlist');
      }

      if (willBeInWishlist) {
        const addToWishlistPayload = {
          content_name: product.name,
          content_category: product.categories?.[0]?.name || 'Uncategorized',
          content_ids: [product._id],
          content_type: 'product',
          value: product.salePrice ?? product.price,
          currency: 'BDT',
        };
        const trackingUser = getTrackingUser();
        fbEvent('AddToWishlist', addToWishlistPayload, trackingUser);
        ttEvent('AddToWishlist', addToWishlistPayload, trackingUser);
        toast.success('Added to wishlist');
      } else {
        toast.info('Removed from wishlist');
      }
    } catch {
      dispatch(toggleWishlist(product._id));
      toast.error('Failed to sync wishlist. Please try again.');
    }
  };

  return (
    <div className="group relative h-full flex flex-col pt-9 sm:pt-11 pb-2 font-body">
      <div className="relative flex-1 flex flex-col bg-card text-card-foreground rounded-xl p-3 sm:p-4 border border-border/50 shadow-[0_1px_3px_rgba(0,0,0,0.12),0_1px_2px_rgba(0,0,0,0.24)] transition-all duration-200 ease-in-out">
        {/* Floating Image Container (lifts 40px up on hover with deep shadow, stays lifted on mobile) */}
        <div className="relative aspect-[4/5] w-full rounded-lg overflow-hidden bg-muted transition-all duration-200 ease-in-out -translate-y-7 lg:translate-y-0 lg:group-hover:-translate-y-11 shadow-[0_19px_38px_rgba(0,0,0,0.30),0_15px_12px_rgba(0,0,0,0.22)] lg:shadow-none lg:group-hover:shadow-[0_19px_38px_rgba(0,0,0,0.30),0_15px_12px_rgba(0,0,0,0.22)]">
          <Link prefetch={true} href={`/product/${product.slug}`} className="relative block h-full w-full">
            <Image
              src={product.images?.[0] || '/placeholder.png'}
              alt={product.name}
              fill
              sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
              priority={priority}
              className="object-cover rounded-lg"
            />
          </Link>

          {/* Discount / Flash Sale Badges */}
          {(discount > 0 || isFlashSale) && (
            <div className="absolute top-2 left-2 flex flex-col gap-1 z-10">
              {discount > 0 && (
                <span className="bg-primary text-primary-foreground text-[10px] font-bold px-2 py-0.5 rounded-full shadow-sm">
                  -{discount}%
                </span>
              )}
              {isFlashSale && (
                <span className="bg-destructive text-destructive-foreground text-[10px] font-bold px-2 py-0.5 rounded-full shadow-sm animate-pulse">
                  Flash
                </span>
              )}
            </div>
          )}

          {/* Quick Actions (Top Right) */}
          <div className="absolute top-2 right-2 flex flex-col gap-1.5 z-10 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity duration-200">
            <button
              type="button"
              onClick={handleWishlist}
              className="h-7 w-7 sm:h-8 sm:w-8 rounded-full bg-background/85 backdrop-blur-sm text-foreground hover:bg-primary hover:text-primary-foreground flex items-center justify-center shadow-sm transition-colors cursor-pointer"
              title={isInWishlist ? 'Remove from wishlist' : 'Add to wishlist'}
            >
              <Heart className={`h-3.5 w-3.5 ${isInWishlist ? 'fill-primary text-primary' : ''}`} />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setShowQuickViewModal(true);
              }}
              className="hidden sm:flex h-8 w-8 rounded-full bg-background/85 backdrop-blur-sm text-foreground hover:bg-primary hover:text-primary-foreground items-center justify-center shadow-sm transition-colors cursor-pointer"
              title="Quick View"
            >
              <Eye className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Admin & Reseller Action Menu */}
          <ProductActionMenu product={product} className="bottom-3 right-2 z-20" />
        </div>

        {/* Center Overlapping Pill Buy Now Button */}
        <div className="relative z-10 -mt-5 lg:-mt-6 mb-4 flex justify-center transition-all duration-200 ease-in-out">
          <button
            type="button"
            onClick={handleBuyNowClick}
            disabled={product.stock === 0}
            className="px-6 sm:px-7 py-2 sm:py-2.5 rounded-full bg-foreground text-background border border-border/40 text-[11px] sm:text-xs font-bold tracking-wide transition-all duration-150 ease-in-out cursor-pointer shadow-none lg:shadow-[0_19px_38px_rgba(0,0,0,0.30),0_15px_12px_rgba(0,0,0,0.22)] lg:group-hover:shadow-none lg:group-hover:border-border lg:group-hover:px-6 lg:group-hover:py-2 hover:bg-primary hover:text-primary-foreground hover:border-primary disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {product.stock === 0 ? 'Out of Stock' : 'Buy Now'}
          </button>
        </div>

        {/* Title & Description */}
        <div className="flex-1 flex flex-col items-center text-center px-0">
          <Link prefetch={true} href={`/product/${product.slug}`} className="w-full">
            <h3
              className="text-[11px] sm:text-[13px] font-semibold leading-snug tracking-tight text-foreground group-hover:text-primary transition-colors line-clamp-2 min-h-[2.6em] w-full mb-1.5"
              title={product.name}
            >
              {product.name}
            </h3>
          </Link>

          {cleanDescription ? (
            <p className="text-[11px] sm:text-xs text-muted-foreground leading-relaxed line-clamp-3 min-h-[3.6em] mb-3 w-full">
              {cleanDescription}
            </p>
          ) : (product.numReviews || 0) > 0 ? (
            <div className="flex items-center justify-center gap-1 min-h-[2.4em] mb-3">
              <RatingStars rating={product.ratings || 0} starClassName="h-3 w-3" />
              <span className="text-[11px] text-muted-foreground font-medium">({product.numReviews})</span>
            </div>
          ) : (
            <div className="min-h-[1.2em] mb-2" />
          )}
        </div>

        {/* Card Footer: Price Left + Circular Add-to-Cart Button Right */}
        <div className="mt-auto pt-4 pb-1 border-t border-border flex items-center justify-between gap-2">
          <div className="flex flex-col min-w-0">
            <span className="text-base sm:text-lg font-bold text-foreground leading-tight">
              ৳{Math.round(hasDiscount && product.salePrice ? product.salePrice : product.price).toLocaleString()}
            </span>
            {hasDiscount && (
              <span className="text-[10px] sm:text-xs text-muted-foreground line-through leading-tight">
                ৳{Math.round(product.price).toLocaleString()}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={handleAddToCartClick}
            disabled={product.stock === 0}
            aria-label={`Add ${product.name} to cart`}
            title={product.stock === 0 ? 'Out of stock' : hasVariants ? 'Select options' : 'Add to cart'}
            className="h-9 w-9 shrink-0 rounded-full border border-primary bg-primary text-primary-foreground lg:border-foreground lg:bg-transparent lg:text-foreground hover:bg-primary hover:border-primary hover:text-primary-foreground flex items-center justify-center transition-all duration-200 ease-in-out disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <ShoppingBasket className="h-4 w-4" />
          </button>
        </div>
      </div>

      <QuickViewModal
        product={initialProduct}
        isOpen={showQuickViewModal}
        onClose={() => setShowQuickViewModal(false)}
      />
    </div>
  );
}
