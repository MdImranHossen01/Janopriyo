'use client';

import { Suspense, use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  CreditCard,
  Download,
  FileText,
  MapPin,
  Phone,
  Printer,
  Share2,
  Truck,
  User,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { toast } from 'sonner';
import { generateInvoicePDF } from '@/lib/invoice-generator';

function PublicOrderInvoiceContent({ id }: { id: string }) {
  const searchParams = useSearchParams();
  const paymentParam = searchParams.get('payment');

  const [order, setOrder] = useState<any>(null);
  const [settings, setSettings] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadOrder() {
      try {
        setLoading(true);
        const res = await fetch(`/api/public/orders/${encodeURIComponent(id)}`);
        if (!res.ok) {
          throw new Error('Order invoice not found');
        }
        const data = await res.json();
        setOrder(data.order || null);
        setSettings(data.settings || null);
      } catch (err: any) {
        setError(err.message || 'Failed to load order invoice');
      } finally {
        setLoading(false);
      }
    }

    if (id) {
      loadOrder();
    }
  }, [id]);

  useEffect(() => {
    if (paymentParam === 'success') {
      toast.success('Payment completed successfully!');
    } else if (paymentParam === 'failed') {
      toast.error('Payment failed. Please try again.');
    } else if (paymentParam === 'cancelled') {
      toast.info('Payment was cancelled.');
    }
  }, [paymentParam]);

  const handlePayOnline = async () => {
    if (!order?._id) return;
    setPaying(true);
    try {
      const res = await fetch('/api/payment/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: order._id, redirect: 'public' }),
      });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      } else {
        toast.error(data.message || 'Payment initialization failed');
      }
    } catch {
      toast.error('Something went wrong. Please try again.');
    } finally {
      setPaying(false);
    }
  };

  const handleShare = async () => {
    const orderRef = order?.shortId || String(order?._id || id).slice(-8).toUpperCase();
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Invoice #${orderRef}`,
          text: `Order Invoice #${orderRef} from ${settings?.brandName || 'Store'}`,
          url: window.location.href,
        });
      } catch {}
    } else {
      await navigator.clipboard.writeText(window.location.href);
      toast.success('Invoice link copied to clipboard!');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-muted/30 flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3">
          <div className="animate-spin rounded-full h-10 w-10 border-4 border-primary border-t-transparent" />
          <p className="text-sm font-medium text-muted-foreground">Loading order invoice...</p>
        </div>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="min-h-screen bg-muted/30 flex items-center justify-center p-4">
        <Card className="max-w-md w-full text-center p-6 border-border shadow-lg">
          <AlertCircle className="h-12 w-12 text-destructive mx-auto mb-3" />
          <h2 className="text-xl font-bold text-foreground mb-2">Invoice Not Found</h2>
          <p className="text-sm text-muted-foreground mb-6">
            The requested order invoice could not be found or may have been removed.
          </p>
          <Button asChild className="w-full">
            <Link href="/">Back to Home</Link>
          </Button>
        </Card>
      </div>
    );
  }

  const brandName = settings?.brandName || process.env.NEXT_PUBLIC_STORE_NAME || 'Store';
  const brandPhone = settings?.contact?.phone || '';
  const brandEmail = settings?.contact?.email || '';
  const brandAddress = settings?.contact?.address || '';

  const orderRef = order.shortId || String(order._id || '').slice(-8).toUpperCase();
  const items = Array.isArray(order.items) ? order.items : [];
  const subtotal = items.reduce(
    (sum: number, item: any) => sum + (Number(item.price) || 0) * (Number(item.quantity) || 0),
    0
  );
  const deliveryCharge = Number(order.deliveryCharge) || 0;
  const couponDiscount = Number(order.couponDiscountAmount) || 0;
  const comboDiscount = Number(order.comboDiscountAmount) || 0;
  const walletUsed = Number(order.walletAmountUsed) || 0;
  const totalAmount = Number(order.totalAmount) || 0;
  const paidAmount =
    order.paymentStatus === 'Paid' ? totalAmount : Number(order.paidAmount) || 0;
  const dueAmount = Math.max(0, totalAmount - paidAmount);
  const isPaid = order.paymentStatus === 'Paid' || dueAmount <= 0;
  const canPayOnline =
    !isPaid &&
    order.status !== 'Cancelled' &&
    settings?.paymentConfig?.activeMethod === 'sslcommerz';

  const shipping = order.shippingAddress || {};
  const addressParts = [shipping.street, shipping.city, shipping.state, shipping.division, shipping.zipCode]
    .filter(Boolean)
    .join(', ');

  return (
    <div className="min-h-screen bg-muted/30 py-8 px-2 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Action Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-card p-4 rounded-xl border border-border shadow-sm">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" />
            <span className="font-bold text-foreground text-sm sm:text-base">
              Invoice #{orderRef}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild className="h-9 gap-1.5 text-xs font-semibold">
              <Link href={`/track-order?id=${encodeURIComponent(order._id)}`}>
                <Truck className="h-4 w-4" /> Track Order
              </Link>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleShare}
              className="h-9 gap-1.5 text-xs font-semibold"
            >
              <Share2 className="h-4 w-4" /> Share
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => generateInvoicePDF(order, settings, 'print')}
              className="h-9 gap-1.5 text-xs font-semibold"
            >
              <Printer className="h-4 w-4" /> Print A4
            </Button>
            <Button
              size="sm"
              onClick={() => generateInvoicePDF(order, settings, 'download')}
              className="h-9 gap-1.5 text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90"
            >
              <Download className="h-4 w-4" /> Download PDF
            </Button>
          </div>
        </div>

        {/* Invoice Card */}
        <Card className="border-border shadow-md overflow-hidden bg-card">
          <CardHeader className="border-b border-border bg-muted/40 p-5 sm:p-8">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="space-y-1">
                <h1 className="text-2xl font-black text-foreground tracking-tight">{brandName}</h1>
                <div className="text-xs text-muted-foreground space-y-0.5">
                  {brandAddress && <div>{brandAddress}</div>}
                  {brandPhone && <div>Phone: {brandPhone}</div>}
                  {brandEmail && <div>Email: {brandEmail}</div>}
                </div>
              </div>
              <div className="sm:text-right space-y-1.5">
                <Badge
                  variant="outline"
                  className="text-xs font-black px-3 py-1 bg-background border-border uppercase tracking-wider"
                >
                  ORDER INVOICE
                </Badge>
                <div className="text-xs text-muted-foreground font-bold">
                  Order: <span className="text-foreground font-black">#{orderRef}</span>
                </div>
                <div className="text-xs text-muted-foreground flex items-center sm:justify-end gap-1">
                  <Calendar className="h-3.5 w-3.5" />
                  {new Date(order.createdAt).toLocaleDateString('en-US', {
                    dateStyle: 'medium',
                  })}
                </div>
                <div className="flex flex-wrap sm:justify-end gap-1.5 pt-0.5">
                  {order.isComboOrder && (
                    <Badge variant="outline" className="text-xs font-bold border-primary text-primary">
                      Combo Offer
                    </Badge>
                  )}
                  <Badge variant="secondary" className="text-xs font-bold">
                    {order.status}
                  </Badge>
                  <Badge
                    variant={isPaid ? 'default' : 'destructive'}
                    className="font-bold text-xs uppercase px-2.5 py-0.5"
                  >
                    {isPaid ? 'PAID' : 'DUE'}
                  </Badge>
                </div>
              </div>
            </div>

            {/* Customer & Shipping Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-6 pt-4 border-t border-border">
              <div className="space-y-1">
                <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                  Billed & Shipped To
                </span>
                <div className="font-bold text-foreground text-sm flex items-center gap-1.5">
                  <User className="h-4 w-4 text-muted-foreground shrink-0" />
                  {shipping.fullName || 'Customer'}
                </div>
                {shipping.phone && (
                  <div className="text-xs text-muted-foreground flex items-center gap-1.5 font-medium">
                    <Phone className="h-3.5 w-3.5 shrink-0" />
                    {shipping.phone}
                  </div>
                )}
                {addressParts && (
                  <div className="text-xs text-muted-foreground flex items-start gap-1.5">
                    <MapPin className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>{addressParts}</span>
                  </div>
                )}
              </div>

              <div className="space-y-1 sm:text-right">
                <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                  Payment & Delivery
                </span>
                <div className="text-xs text-foreground font-semibold">
                  Method: {order.paymentMethod || 'Cash on Delivery'}
                </div>
                {order.shippingDetails?.courierName && (
                  <div className="text-xs text-muted-foreground">
                    Courier: <span className="font-semibold text-foreground">{order.shippingDetails.courierName}</span>
                  </div>
                )}
                {(order.shippingDetails?.trackingId || order.shippingDetails?.consignmentId) && (
                  <div className="text-xs text-muted-foreground">
                    Tracking:{' '}
                    <span className="font-mono font-semibold text-foreground">
                      {order.shippingDetails.trackingId || order.shippingDetails.consignmentId}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-5 sm:p-8 space-y-6">
            {/* Items Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-border text-muted-foreground font-bold uppercase text-[11px]">
                    <th className="pb-3">Item Description</th>
                    <th className="pb-3 text-center">Qty</th>
                    <th className="pb-3 text-right">Price</th>
                    <th className="pb-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {items.map((item: any, idx: number) => {
                    const qty = Number(item.quantity) || 1;
                    const price = Number(item.price) || 0;
                    const variantText = [item.color, item.size].filter(Boolean).join(' / ');
                    return (
                      <tr key={idx}>
                        <td className="py-3.5 pr-3">
                          <div className="font-semibold text-foreground">{item.name}</div>
                          {variantText && (
                            <div className="text-[11px] text-muted-foreground mt-0.5">
                              Variant: {variantText}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 text-center font-medium text-foreground">{qty}</td>
                        <td className="py-3.5 text-right text-muted-foreground">
                          ৳{price.toLocaleString()}
                        </td>
                        <td className="py-3.5 text-right font-bold text-foreground">
                          ৳{(price * qty).toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Totals */}
            <div className="border-t border-border pt-4 flex flex-col items-end">
              <div className="w-full sm:w-72 space-y-2 text-sm">
                <div className="flex justify-between text-muted-foreground">
                  <span>Subtotal</span>
                  <span className="font-medium text-foreground">৳{subtotal.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>Delivery Charge</span>
                  <span className="font-medium text-foreground">
                    {deliveryCharge > 0 ? `৳${deliveryCharge.toLocaleString()}` : 'Free'}
                  </span>
                </div>
                {comboDiscount > 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>Combo Discount</span>
                    <span className="font-medium text-primary">-৳{Math.round(comboDiscount).toLocaleString()}</span>
                  </div>
                )}
                {couponDiscount > 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>Discount {order.couponCode ? `(${order.couponCode})` : ''}</span>
                    <span className="font-medium text-primary">-৳{couponDiscount.toLocaleString()}</span>
                  </div>
                )}
                {walletUsed > 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>Wallet Credit</span>
                    <span className="font-medium text-primary">-৳{walletUsed.toLocaleString()}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-border pt-2.5 text-base font-black text-foreground">
                  <span>Total Amount</span>
                  <span>৳{totalAmount.toLocaleString()}</span>
                </div>
                {paidAmount > 0 && (
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>Paid Amount</span>
                    <span className="font-semibold text-foreground">৳{paidAmount.toLocaleString()}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-bold pt-1">
                  <span className="text-muted-foreground">Due Balance</span>
                  <span className={dueAmount > 0 ? 'text-destructive' : 'text-primary'}>
                    ৳{dueAmount.toLocaleString()}
                  </span>
                </div>
              </div>
            </div>

            {/* Pay Online CTA if applicable */}
            {canPayOnline && (
              <div className="pt-4 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-4 bg-muted/40 p-4 rounded-xl">
                <div className="text-center sm:text-left">
                  <p className="text-sm font-bold text-foreground">Pay Remaining Balance Online</p>
                  <p className="text-xs text-muted-foreground">
                    Pay ৳{dueAmount.toLocaleString()} securely via SSLCommerz
                  </p>
                </div>
                <Button
                  onClick={handlePayOnline}
                  disabled={paying}
                  className="w-full sm:w-auto gap-2 bg-primary text-primary-foreground hover:bg-primary/90 font-bold"
                >
                  <CreditCard className="h-4 w-4" />
                  {paying ? 'Redirecting...' : `Pay ৳${dueAmount.toLocaleString()} Now`}
                </Button>
              </div>
            )}

            {isPaid && (
              <div className="flex items-center justify-center gap-2 text-xs font-semibold text-primary bg-primary/10 py-2.5 px-4 rounded-xl">
                <CheckCircle2 className="h-4 w-4" />
                This invoice is fully paid. Thank you for shopping with {brandName}!
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function PublicOrderInvoicePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-muted/30 flex items-center justify-center p-4">
          <div className="animate-spin rounded-full h-10 w-10 border-4 border-primary border-t-transparent" />
        </div>
      }
    >
      <PublicOrderInvoiceContent id={id} />
    </Suspense>
  );
}
