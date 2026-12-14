'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { MessageCircle, ShoppingBag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { QuickViewModal } from '@/components/templates/product-cards/QuickViewModal';
import { useSettings } from '@/components/SettingsProvider';
import { useAppDispatch } from '@/store/hooks';
import { addToCart } from '@/store/slices/cartSlice';
import { getWhatsAppLink } from '@/lib/utils';
import { fbEvent } from '@/lib/fpixel';
import { ttEvent } from '@/lib/tiktok';
import { toast } from 'sonner';

interface ProductFloatingCTAProps {
  product: any;
}

export function ProductFloatingCTA({ product }: ProductFloatingCTAProps) {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const settings = useSettings();
  const [isVisible, setIsVisible] = useState(false);
  const [quickViewOpen, setQuickViewOpen] = useState(false);

  useEffect(() => {
    let ticking = false;
    const onScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          setIsVisible(window.scrollY > 360);
          ticking = false;
        });
        ticking = true;
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  if (!product) return null;

  const hasVariants = Array.isArray(product.variants) && product.variants.length > 0;
  const rawPrice = Number(product.price ?? 0);
  const rawSale =
    product.salePrice !== undefined && product.salePrice !== null
      ? Number(product.salePrice)
      : undefined;
  const finalPrice =
    rawSale !== undefined && rawSale > 0 && rawSale < rawPrice ? rawSale : rawPrice;

  const whatsappRaw =
    settings?.socialLinks?.whatsapp ||
    settings?.contact?.phone ||
    '';
  const baseWaLink = whatsappRaw.startsWith('http')
    ? whatsappRaw
    : getWhatsAppLink(whatsappRaw);
  const waMessage = encodeURIComponent(
    `Hello, I would like to order "${product.name}".`
  );
  const waHref = baseWaLink
    ? `${baseWaLink}${baseWaLink.includes('?') ? '&' : '?'}text=${waMessage}`
    : '';

  const handleBuyNow = () => {
    if (hasVariants) {
      setQuickViewOpen(true);
      return;
    }

    const stock = Number(product.stock ?? 0);
    if (stock <= 0) {
      toast.error('This product is currently out of stock.');
      return;
    }

    dispatch(
      addToCart({
        productId: String(product._id),
        name: product.name,
        price: finalPrice,
        basePrice: rawPrice,
        quantity: 1,
        image: product.images?.[0] || '',
      })
    );
    const atcPayload = {
      content_name: product.name,
      content_ids: [String(product._id)],
      content_type: 'product',
      num_items: 1,
      value: finalPrice,
      currency: 'BDT',
    };
    fbEvent('AddToCart', atcPayload);
    ttEvent('AddToCart', atcPayload);

    router.push('/checkout');
  };

  return (
    <>
      <div
        className={`fixed bottom-[70px] md:bottom-4 left-1/2 -translate-x-1/2 z-40 max-w-[96vw] transition-all duration-300 ease-out ${
          isVisible
            ? 'translate-y-0 opacity-100 pointer-events-auto'
            : 'translate-y-24 opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            onClick={handleBuyNow}
            className="rounded-full px-3.5 sm:px-5 h-8 sm:h-9 text-[11px] sm:text-xs font-bold gap-1.5 bg-primary text-primary-foreground shadow-lg hover:bg-primary/90 hover:scale-[1.03] active:scale-95 transition-all cursor-pointer shrink-0"
          >
            <ShoppingBag className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            Buy Now
          </Button>

          {waHref && (
            <Button
              asChild
              variant="secondary"
              size="sm"
              className="rounded-full px-3 sm:px-4 h-8 sm:h-9 text-[11px] sm:text-xs font-bold gap-1.5 shadow-lg border border-border/60 hover:scale-[1.03] active:scale-95 transition-all shrink-0"
            >
              <a href={waHref} target="_blank" rel="noopener noreferrer">
                <MessageCircle className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-primary" />
                WhatsApp Us
              </a>
            </Button>
          )}
        </div>
      </div>

      {hasVariants && (
        <QuickViewModal
          product={product}
          isOpen={quickViewOpen}
          onClose={() => setQuickViewOpen(false)}
        />
      )}
    </>
  );
}
