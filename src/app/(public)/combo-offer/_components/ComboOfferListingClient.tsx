'use client';

import { useMemo, useState } from 'react';
import { Layers, Search, Truck } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Pagination } from '@/components/ui/pagination';
import { ComboCard } from '@/components/storefront/ComboCard';

interface ComboOfferListingClientProps {
  combos: any[];
}

const ITEMS_PER_PAGE = 10;

export function ComboOfferListingClient({ combos }: ComboOfferListingClientProps) {
  const [search, setSearch] = useState('');
  const [freeDeliveryOnly, setFreeDeliveryOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'default' | 'price-asc' | 'price-desc'>('default');
  const [currentPage, setCurrentPage] = useState(1);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = combos.filter((c) => {
      if (freeDeliveryOnly && c.deliveryType !== 'free') return false;
      if (q) {
        const nameMatch = String(c.name || '').toLowerCase().includes(q);
        const subMatch = String(c.subtitle || '').toLowerCase().includes(q);
        return nameMatch || subMatch;
      }
      return true;
    });

    if (sortBy === 'price-asc') {
      list = [...list].sort((a, b) => (Number(a.comboPrice) || 0) - (Number(b.comboPrice) || 0));
    } else if (sortBy === 'price-desc') {
      list = [...list].sort((a, b) => (Number(b.comboPrice) || 0) - (Number(a.comboPrice) || 0));
    }

    return list;
  }, [combos, search, freeDeliveryOnly, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const paginated = filtered.slice((safePage - 1) * ITEMS_PER_PAGE, safePage * ITEMS_PER_PAGE);

  return (
    <div className="min-h-screen bg-muted/20 py-6 md:py-10 px-[2px] md:px-4">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 px-2 md:px-0">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary">
              <Layers className="h-4 w-4" />
              Special Bundles
            </div>
            <h1 className="text-2xl md:text-3xl font-black tracking-tight text-foreground">
              Combo Offers
            </h1>
            <p className="text-xs md:text-sm text-muted-foreground">
              Pick your favorite products and variants together at a special bundle price.
            </p>
          </div>

          {/* Search & Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search combo offers..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setCurrentPage(1);
                }}
                className="pl-9 h-9 bg-background"
              />
            </div>

            <Button
              type="button"
              size="sm"
              variant={freeDeliveryOnly ? 'default' : 'outline'}
              onClick={() => {
                setFreeDeliveryOnly((prev) => !prev);
                setCurrentPage(1);
              }}
              className="h-9 gap-1.5 text-xs"
            >
              <Truck className="h-3.5 w-3.5" />
              Free Delivery
            </Button>

            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as any);
                setCurrentPage(1);
              }}
              className="h-9 rounded-md border border-input bg-background px-2.5 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="default">Sort: Featured</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
            </select>
          </div>
        </div>

        {/* Results Info */}
        <div className="px-2 md:px-0 text-xs text-muted-foreground">
          Showing {paginated.length} of {filtered.length} combo offer{filtered.length === 1 ? '' : 's'}
        </div>

        {/* 2 Cards per row on Desktop, 1 Card per row on Mobile */}
        {paginated.length === 0 ? (
          <div className="py-20 text-center bg-card rounded-xl border border-border space-y-2 mx-1 md:mx-0">
            <Layers className="h-10 w-10 text-muted-foreground/40 mx-auto" />
            <h3 className="text-base font-bold text-foreground">No Combo Offers Available</h3>
            <p className="text-xs text-muted-foreground">
              Try adjusting your search or check back later for new bundle deals.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-5 px-1 md:px-0">
            {paginated.map((combo) => (
              <ComboCard key={combo._id} combo={combo} />
            ))}
          </div>
        )}

        {/* Pagination (10 per page) */}
        {totalPages > 1 && (
          <div className="pt-4 flex justify-center">
            <Pagination
              currentPage={safePage}
              totalPages={totalPages}
              onPageChange={(page) => {
                setCurrentPage(page);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
