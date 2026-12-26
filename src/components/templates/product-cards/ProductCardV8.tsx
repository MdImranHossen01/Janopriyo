/* eslint-disable @typescript-eslint/no-explicit-any */
'use client';

import Link from 'next/link';
import Image from 'next/image';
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

  const categoryLabel =
    product.categories?.[0]?.name ||
    (isFlashSale ? 'Flash Sale' : product.isFeatured ? 'Featured' : product.isNewArrival ? 'New Arrival' : 'Collection');

  const cleanDescription = stripHtml(product.shortDescription || product.description);

  const [showQuickViewModal, setShowQuickViewModal] = useState(false);

  const getTrackingUser = () => ({
    em: session?.user?.email || undefined,
    ph: (session?.user as any)?.phone || undefined,
    fn: session?.user?.name || undefined,
  });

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

    const itemToAdd = {
      productId: (product as any).productId || product._id,
      resellerProductId: (product as any).productId ? product._id : undefined,
      name: product.name,
      price: product.salePrice ?? product.price,
      basePrice: product.price,
      quantity: 1,
      image: product.images?.[0],
      uploadedBy: (initialProduct as any).uploadedBy ? String((initialProduct as any).uploadedBy) : null,
      isFreeDelivery: Boolean((product as any).isFreeDelivery),
    };

    await validateAndAddToCart({
      cartItems,
      newItem: itemToAdd,
      dispatch,
      onSuccess: () => {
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
        toast.success(`${product.name} added to cart`);
      },
    });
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
    <div className="group relative h-full flex flex-col pt-3 sm:pt-5 font-body">
      <div className="relative flex-1 flex flex-col bg-card text-card-foreground rounded-lg p-2.5 sm:p-3.5 border border-border/60 shadow-sm hover:shadow-xl transition-all duration-300">
        {/* Floating Image Container */}
        <div className="relative aspect-[4/5] w-full rounded-md overflow-hidden bg-muted transition-all duration-300 ease-out -translate-y-1.5 sm:translate-y-0 sm:group-hover:-translate-y-5 shadow-md sm:shadow-none sm:group-hover:shadow-2xl">
          <Link prefetch={true} href={`/product/${product.slug}`} className="relative block h-full w-full">
            <Image
              src={product.images?.[0] || '/placeholder.png'}
              alt={product.name}
              fill
              sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
              priority={priority}
              className="object-cover transition-transform duration-500 group-hover:scale-105"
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
          <div className="absolute top-2 right-2 flex flex-col gap-1.5 z-10 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity duration-200">
            <button
              type="button"
              onClick={handleWishlist}
              className="h-7 w-7 sm:h-8 sm:w-8 rounded-full bg-background/85 backdrop-blur-sm text-foreground hover:bg-primary hover:text-primary-foreground flex items-center justify-center shadow-sm transition-colors"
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
              className="hidden sm:flex h-8 w-8 rounded-full bg-background/85 backdrop-blur-sm text-foreground hover:bg-primary hover:text-primary-foreground items-center justify-center shadow-sm transition-colors"
              title="Quick View"
            >
              <Eye className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Admin & Reseller Action Menu */}
          <ProductActionMenu product={product} className="bottom-6 right-2 z-20" />
        </div>

        {/* Overlapping Pill Category Badge */}
        <div className="relative z-10 -mt-5 sm:-mt-4 mb-2.5 flex justify-center pointer-events-none">
          <span className="max-w-[85%] truncate px-4 sm:px-6 py-1.5 sm:py-2 rounded-full bg-foreground text-background border border-foreground/80 shadow-lg text-[10px] sm:text-xs font-bold tracking-wide transition-all duration-200 group-hover:bg-primary group-hover:text-primary-foreground group-hover:border-primary group-hover:shadow-md">
            {categoryLabel}
          </span>
        </div>

        {/* Title & Description */}
        <div className="flex-1 flex flex-col items-center text-center px-1">
          <Link prefetch={true} href={`/product/${product.slug}`} className="w-full">
            <h3
              className="text-xs sm:text-base font-bold text-foreground group-hover:text-primary transition-colors truncate w-full mb-1.5"
              title={product.name}
            >
              {product.name}
            </h3>
          </Link>

          {cleanDescription ? (
            <p className="text-[11px] sm:text-xs text-muted-foreground leading-relaxed line-clamp-2 min-h-[2.6em] mb-3 w-full">
              {cleanDescription}
            </p>
          ) : (product.numReviews || 0) > 0 ? (
            <div className="flex items-center justify-center gap-1 min-h-[2.6em] mb-3">
              <RatingStars rating={product.ratings || 0} starClassName="h-3 w-3" />
              <span className="text-[11px] text-muted-foreground font-medium">({product.numReviews})</span>
            </div>
          ) : (
            <div className="min-h-[1.2em] mb-2" />
          )}
        </div>

        {/* Card Footer: Price Left + Circular Cart Button Right */}
        <div className="mt-auto pt-2.5 sm:pt-3 border-t border-border flex items-center justify-between gap-2">
          <div className="flex flex-col min-w-0">
            <span className="text-sm sm:text-base font-black text-foreground leading-tight">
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
            className="h-8 w-8 sm:h-9 sm:w-9 shrink-0 rounded-full border border-primary bg-primary text-primary-foreground sm:border-foreground/70 sm:bg-transparent sm:text-foreground hover:bg-primary hover:border-primary hover:text-primary-foreground flex items-center justify-center transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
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
