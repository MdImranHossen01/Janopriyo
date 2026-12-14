'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Copy,
  Edit,
  ExternalLink,
  Layers,
  Loader2,
  Package,
  Plus,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { toast } from 'sonner';
import Swal from 'sweetalert2';
import { getComboDeliveryLabel, isProductAvailableForCombo } from '@/lib/combo-utils';

export default function AdminCombosPage() {
  const [combos, setCombos] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const fetchCombos = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/combos?admin=true');
      if (res.ok) {
        const data = await res.json();
        setCombos(Array.isArray(data) ? data : []);
      }
    } catch {
      toast.error('Failed to load combo offers');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCombos();
  }, []);

  const handleToggleActive = async (combo: any) => {
    setTogglingId(combo._id);
    try {
      const res = await fetch(`/api/combos/${combo._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !combo.isActive }),
      });
      if (res.ok) {
        setCombos((prev) =>
          prev.map((c) => (c._id === combo._id ? { ...c, isActive: !combo.isActive } : c))
        );
        toast.success(`Combo ${!combo.isActive ? 'activated' : 'hidden'}`);
      } else {
        toast.error('Failed to update status');
      }
    } catch {
      toast.error('Failed to update status');
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (combo: any) => {
    const result = await Swal.fire({
      title: 'Delete Combo Offer?',
      text: `"${combo.name}" will be permanently deleted.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#dc2626',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'Yes, delete',
    });
    if (!result.isConfirmed) return;

    try {
      const res = await fetch(`/api/combos/${combo._id}`, { method: 'DELETE' });
      if (res.ok) {
        setCombos((prev) => prev.filter((c) => c._id !== combo._id));
        toast.success('Combo offer deleted');
      } else {
        toast.error('Failed to delete combo offer');
      }
    } catch {
      toast.error('Error deleting combo offer');
    }
  };

  const handleCopyLink = async (slug: string) => {
    const url = `${window.location.origin}/combo/${slug}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Combo link copied!');
    } catch {
      toast.error('Failed to copy link');
    }
  };

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <Layers className="h-5 w-5 text-primary" />
            Combo Offers
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground">
            Create mix-and-match combo offers with custom pricing and dedicated delivery rates.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href="/combo-offer" target="_blank" className="gap-1.5">
              <ExternalLink className="h-3.5 w-3.5" /> Public Page
            </Link>
          </Button>
          <Button size="sm" asChild className="gap-1.5">
            <Link href="/admin/combos/new">
              <Plus className="h-4 w-4" /> Create Combo
            </Link>
          </Button>
        </div>
      </div>

      <Card className="border-border overflow-hidden">
        <CardContent className="p-0">
          {loading ? (
            <div className="py-16 flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin text-primary" /> Loading combo offers...
            </div>
          ) : combos.length === 0 ? (
            <div className="py-16 text-center space-y-3 px-4">
              <Layers className="h-10 w-10 text-muted-foreground/40 mx-auto" />
              <h3 className="text-base font-semibold text-foreground">No Combo Offers Yet</h3>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                Create your first combo offer so customers can pick their favorite products and variants at a bundle price.
              </p>
              <Button asChild size="sm" className="gap-1.5">
                <Link href="/admin/combos/new">
                  <Plus className="h-4 w-4" /> Create First Combo
                </Link>
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Combo Offer</TableHead>
                    <TableHead>Offer Price</TableHead>
                    <TableHead>Products</TableHead>
                    <TableHead>Delivery</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {combos.map((combo) => {
                    const products = Array.isArray(combo.products) ? combo.products : [];
                    const inStockCount = products.filter((p: any) =>
                      typeof p === 'object' ? isProductAvailableForCombo(p) : true
                    ).length;
                    const thumb = combo.cardImage || products[0]?.images?.[0] || '';

                    return (
                      <TableRow key={combo._id}>
                        <TableCell>
                          <div className="flex items-center gap-3 min-w-[220px]">
                            <div className="h-12 w-12 rounded-lg border border-border bg-muted overflow-hidden shrink-0 flex items-center justify-center">
                              {thumb ? (
                                <img
                                  src={thumb}
                                  alt={combo.name}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <Package className="h-5 w-5 text-muted-foreground" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="font-semibold text-sm text-foreground truncate max-w-[240px]">
                                {combo.name}
                              </div>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="text-[11px] font-mono text-muted-foreground truncate max-w-[180px]">
                                  /combo/{combo.slug}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleCopyLink(combo.slug)}
                                  className="text-muted-foreground hover:text-primary cursor-pointer"
                                  title="Copy public combo link"
                                >
                                  <Copy className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="font-bold text-sm text-foreground">
                            ৳{Math.round(Number(combo.comboPrice) || 0).toLocaleString()}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            Pick {combo.requiredQuantity} items
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary" className="text-xs">
                            {inStockCount} / {products.length} in stock
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-xs">
                            {getComboDeliveryLabel(combo)}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Switch
                            checked={combo.isActive}
                            disabled={togglingId === combo._id}
                            onCheckedChange={() => handleToggleActive(combo)}
                          />
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button variant="ghost" size="icon" asChild title="View Live">
                              <Link href={`/combo/${combo.slug}`} target="_blank">
                                <ExternalLink className="h-4 w-4" />
                              </Link>
                            </Button>
                            <Button variant="ghost" size="icon" asChild title="Edit">
                              <Link href={`/admin/combos/${combo._id}/edit`}>
                                <Edit className="h-4 w-4 text-primary" />
                              </Link>
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleDelete(combo)}
                              title="Delete"
                            >
                              <Trash2 className="h-4 w-4 text-destructive" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
