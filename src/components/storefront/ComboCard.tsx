'use client';

import Link from 'next/link';
import { Layers, Package, ShoppingBag, Truck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ComboAdminMenu } from '@/components/admin/ComboAdminMenu';
import { getComboDeliveryLabel } from '@/lib/combo-utils';

interface ComboCardProps {
  combo: any;
}

export function ComboCard({ combo }: ComboCardProps) {
  const regularPrice = Math.round(Number(combo.estimatedRegularPrice || combo.compareAtPrice) || 0);
  const offerPrice = Math.round(Number(combo.comboPrice) || 0);
  const savings = regularPrice > offerPrice ? regularPrice - offerPrice : 0;
  const deliveryLabel = getComboDeliveryLabel(combo);
  const href = `/combo/${encodeURIComponent(combo.slug)}`;

  return (
    <div className="group relative flex flex-col md:flex-row rounded-xl border border-border bg-card overflow-hidden shadow-xs hover:shadow-md hover:border-primary/40 transition-all duration-200 h-full">
      {/* Admin 3-dot Quick Menu (zero API cost for guests) */}
      <ComboAdminMenu
        combo={{ _id: combo._id, name: combo.name, slug: combo.slug }}
        variant="card"
        className="absolute top-2.5 right-2.5 z-20"
      />

      {/* 1:1 Image — Top on mobile, Left on desktop */}
      <Link
        href={href}
        className="relative block w-full aspect-square md:w-44 lg:w-52 md:h-auto shrink-0 bg-muted/40 overflow-hidden"
      >
        {combo.cardImage ? (
          <img
            src={combo.cardImage}
            alt={combo.name}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            loading="lazy"
          />
        ) : (
          <div className="h-full w-full flex items-center justify-center text-muted-foreground">
            <Package className="h-10 w-10 opacity-40" />
          </div>
        )}

        {/* Top-left Combo Badge */}
        <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5">
          <Badge className="bg-primary text-primary-foreground border-none text-[10px] font-bold px-2 py-0.5 shadow-sm">
            <Layers className="h-3 w-3 mr-1" />
            {combo.requiredQuantity} Items
          </Badge>
          {savings > 0 && (
            <Badge variant="secondary" className="text-[10px] font-bold px-2 py-0.5 shadow-sm">
              Save ৳{savings.toLocaleString()}
            </Badge>
          )}
        </div>
      </Link>

      {/* Content — Below image on mobile, Right side on desktop */}
      <div className="flex flex-col justify-between flex-1 p-4 md:p-5 gap-3 min-w-0">
        <div className="space-y-2 pr-7 md:pr-8">
          <Link href={href} className="block">
            <h3 className="font-bold text-foreground text-base lg:text-lg leading-snug line-clamp-2 group-hover:text-primary transition-colors">
              {combo.name}
            </h3>
          </Link>

          {combo.subtitle && (
            <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
              {combo.subtitle}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary bg-primary/10 px-2 py-0.5 rounded-full">
              <Truck className="h-3 w-3" />
              {deliveryLabel}
            </span>
            {combo.inStockProductCount > 0 && (
              <span className="text-[11px] text-muted-foreground">
                Choose from {combo.inStockProductCount} designs
              </span>
            )}
          </div>
        </div>

        {/* Price + Action Button */}
        <div className="space-y-3 pt-1">
          <div className="flex items-baseline gap-2.5 flex-wrap">
            <span className="text-xl lg:text-2xl font-black text-foreground">
              ৳{offerPrice.toLocaleString()}
            </span>
            {regularPrice > offerPrice && (
              <span className="text-sm font-medium text-muted-foreground line-through">
                ৳{regularPrice.toLocaleString()}
              </span>
            )}
          </div>

          <Button
            asChild
            variant="outline"
            className="w-full md:w-auto gap-2 font-bold border-foreground/80 hover:bg-primary hover:text-primary-foreground hover:border-primary transition-colors"
          >
            <Link href={href}>
              <ShoppingBag className="h-4 w-4" />
              BUY NOW
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
