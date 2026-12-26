'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Wallet,
  RefreshCw,
  RotateCcw,
  Receipt,
  Webhook,
  Copy,
  KeyRound,
  Loader2,
  Warehouse,
  CheckCircle2,
  AlertCircle,
  Settings,
  Send,
  Package,
  Clock,
  Truck,
  PauseCircle,
  XCircle,
  Calendar,
  ExternalLink,
  AlertTriangle,
  TrendingUp,
} from 'lucide-react';
import { toast } from 'sonner';
import Swal from 'sweetalert2';

interface BalanceItem {
  id: string;
  name: string;
  isDefault: boolean;
  managerName?: string;
  success: boolean;
  balance: number | null;
  message?: string;
}

interface AccountItem {
  id: string;
  name: string;
  isDefault: boolean;
  managerName?: string;
}

interface WarehouseParcelStat {
  id: string;
  name: string;
  total: number;
  totalCod: number;
  inTransitCod: number;
  deliveredCod: number;
  cancelledCod: number;
  inReview: number;
  pending: number;
  delivered: number;
  hold: number;
  cancelled: number;
  other: number;
  delayedCount: number;
  successRate: number | null;
}

interface DelayedParcelItem {
  orderId: string;
  shortId: string;
  warehouseId: string;
  warehouseName: string;
  customerName: string;
  phone: string;
  consignmentId: string;
  trackingUrl?: string;
  courierStatus: string;
  codAmount: number;
  daysOld: number;
}

interface ParcelStatsPayload {
  totals: Omit<WarehouseParcelStat, 'id' | 'name'>;
  byWarehouse: WarehouseParcelStat[];
  delayedParcels?: DelayedParcelItem[];
}

export default function SteadfastHubPage() {
  const { data: session } = useSession();
  const isWarehouseManager = (session?.user as any)?.role === 'store_manager';
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [selectedProvider, setSelectedProvider] = useState<'steadfast' | 'pathao' | 'redx'>('steadfast');
  const [configuredProviders, setConfiguredProviders] = useState({ steadfast: true, pathao: false, redx: false });
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [balances, setBalances] = useState<BalanceItem[]>([]);
  const [parcelStats, setParcelStats] = useState<ParcelStatsPayload | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [statsScope, setStatsScope] = useState<'all' | 'selected'>('all');
  const [dateRange, setDateRange] = useState<{ from: string; to: string }>({ from: '', to: '' });
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<string>('shipments');
  const [syncingCouriers, setSyncingCouriers] = useState(false);

  // Recent shipments state
  const [shipmentsList, setShipmentsList] = useState<any[]>([]);
  const [loadingShipments, setLoadingShipments] = useState(false);
  const [shipmentsLoadedKey, setShipmentsLoadedKey] = useState<string>('');
  const [shipmentStatusFilter, setShipmentStatusFilter] = useState<string>('all');

  // Webhook state
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookToken, setWebhookToken] = useState('');
  const [hasWebhookToken, setHasWebhookToken] = useState(false);
  const [rotatingToken, setRotatingToken] = useState(false);

  // Return requests state
  const [returnsList, setReturnsList] = useState<any[]>([]);
  const [loadingReturns, setLoadingReturns] = useState(false);
  const [returnsLoadedFor, setReturnsLoadedFor] = useState<string>('');
  const [returnIdType, setReturnIdType] = useState<'consignment_id' | 'invoice' | 'tracking_code'>('consignment_id');
  const [returnIdValue, setReturnIdValue] = useState('');
  const [returnReason, setReturnReason] = useState('');
  const [submittingReturn, setSubmittingReturn] = useState(false);

  // Payments state
  const [paymentsList, setPaymentsList] = useState<any[]>([]);
  const [loadingPayments, setLoadingPayments] = useState(false);
  const [paymentsLoadedFor, setPaymentsLoadedFor] = useState<string>('');

  const overviewAbortRef = useRef<AbortController | null>(null);
  const statsAbortRef = useRef<AbortController | null>(null);
  const shipmentsAbortRef = useRef<AbortController | null>(null);

  const fetchOverview = useCallback(async (prov = selectedProvider, fromVal = dateRange.from, toVal = dateRange.to) => {
    overviewAbortRef.current?.abort();
    const controller = new AbortController();
    overviewAbortRef.current = controller;
    setLoadingOverview(true);
    try {
      const qs = new URLSearchParams({ type: 'overview', provider: prov });
      if (fromVal) qs.set('from', fromVal);
      if (toVal) qs.set('to', toVal);
      const res = await fetch(`/api/admin/courier/steadfast/hub?${qs.toString()}`, { signal: controller.signal });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.message || 'Failed to load Courier Hub');
        return;
      }
      if (data.configuredProviders) {
        setConfiguredProviders(data.configuredProviders);
      }
      const accs: AccountItem[] = Array.isArray(data.accounts) ? data.accounts : [];
      setAccounts(accs);
      setBalances(Array.isArray(data.balances) ? data.balances : []);
      setParcelStats(data.stats || null);
      if (data.webhook) {
        setWebhookUrl(data.webhook.url || '');
        setHasWebhookToken(Boolean(data.webhook.hasToken));
        setWebhookToken(data.webhook.token || '');
      }
      if (accs.length > 0) {
        setSelectedAccountId((prev) => {
          if (prev && accs.some((a) => a.id === prev)) return prev;
          return (accs.find((a) => a.isDefault) || accs[0]).id;
        });
      } else {
        setSelectedAccountId('');
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      toast.error('Network error loading Courier Hub');
    } finally {
      if (overviewAbortRef.current === controller) {
        setLoadingOverview(false);
      }
    }
  }, [selectedProvider, dateRange.from, dateRange.to]);

  const fetchStatsOnly = useCallback(async (fromVal: string, toVal: string, prov = selectedProvider) => {
    statsAbortRef.current?.abort();
    const controller = new AbortController();
    statsAbortRef.current = controller;
    setLoadingStats(true);
    try {
      const qs = new URLSearchParams({ type: 'stats', provider: prov });
      if (fromVal) qs.set('from', fromVal);
      if (toVal) qs.set('to', toVal);
      const res = await fetch(`/api/admin/courier/steadfast/hub?${qs.toString()}`, { signal: controller.signal });
      const data = await res.json();
      if (res.ok && data.stats) {
        setParcelStats(data.stats);
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      toast.error('Error loading parcel stats');
    } finally {
      if (statsAbortRef.current === controller) {
        setLoadingStats(false);
      }
    }
  }, [selectedProvider]);

  const applyDatePreset = (preset: 'all' | 'today' | '7d' | '30d') => {
    const today = new Date();
    const toIso = (d: Date) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };
    let nextFrom = '';
    let nextTo = '';
    if (preset === 'today') {
      nextFrom = toIso(today);
      nextTo = toIso(today);
    } else if (preset === '7d') {
      const start = new Date(today);
      start.setDate(start.getDate() - 6);
      nextFrom = toIso(start);
      nextTo = toIso(today);
    } else if (preset === '30d') {
      const start = new Date(today);
      start.setDate(start.getDate() - 29);
      nextFrom = toIso(start);
      nextTo = toIso(today);
    }
    setDateRange({ from: nextFrom, to: nextTo });
    fetchStatsOnly(nextFrom, nextTo);
  };

  useEffect(() => {
    fetchOverview(selectedProvider, dateRange.from, dateRange.to);
    setShipmentsLoadedKey('');
    setShipmentsList([]);
    setReturnsLoadedFor('');
    setPaymentsLoadedFor('');
    if (selectedProvider !== 'steadfast' && (activeTab === 'returns' || activeTab === 'payments')) {
      setActiveTab('shipments');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProvider]);

  const fetchReturns = useCallback(async (accId: string) => {
    if (!accId) return;
    setLoadingReturns(true);
    try {
      const res = await fetch(`/api/admin/courier/steadfast/hub?type=returns&accountId=${encodeURIComponent(accId)}`);
      const data = await res.json();
      if (res.ok && data.success) {
        setReturnsList(Array.isArray(data.returns) ? data.returns : []);
        setReturnsLoadedFor(accId);
      } else {
        setReturnsList([]);
        toast.error(data.message || 'Failed to fetch return requests');
      }
    } catch {
      toast.error('Error loading return requests');
    } finally {
      setLoadingReturns(false);
    }
  }, []);

  const fetchPayments = useCallback(async (accId: string) => {
    if (!accId) return;
    setLoadingPayments(true);
    try {
      const res = await fetch(`/api/admin/courier/steadfast/hub?type=payments&accountId=${encodeURIComponent(accId)}`);
      const data = await res.json();
      if (res.ok && data.success) {
        setPaymentsList(Array.isArray(data.payments) ? data.payments : []);
        setPaymentsLoadedFor(accId);
      } else {
        setPaymentsList([]);
        toast.error(data.message || 'Failed to fetch payment statements');
      }
    } catch {
      toast.error('Error loading payment statements');
    } finally {
      setLoadingPayments(false);
    }
  }, []);

  const fetchShipments = useCallback(async (accId: string, fromVal = dateRange.from, toVal = dateRange.to, prov = selectedProvider) => {
    if (!accId) return;
    shipmentsAbortRef.current?.abort();
    const controller = new AbortController();
    shipmentsAbortRef.current = controller;
    setLoadingShipments(true);
    try {
      const qs = new URLSearchParams({ type: 'shipments', provider: prov, accountId: accId });
      if (fromVal) qs.set('from', fromVal);
      if (toVal) qs.set('to', toVal);
      const res = await fetch(`/api/admin/courier/steadfast/hub?${qs.toString()}`, { signal: controller.signal });
      const data = await res.json();
      if (res.ok && data.success) {
        setShipmentsList(Array.isArray(data.shipments) ? data.shipments : []);
        setShipmentsLoadedKey(`${prov}|${accId}|${fromVal}|${toVal}`);
      } else {
        setShipmentsList([]);
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      toast.error('Error loading recent shipments');
    } finally {
      if (shipmentsAbortRef.current === controller) {
        setLoadingShipments(false);
      }
    }
  }, [dateRange.from, dateRange.to, selectedProvider]);

  const handleSyncCouriersNow = async () => {
    setSyncingCouriers(true);
    toast.info('Syncing live parcel statuses from Steadfast...');
    try {
      const res = await fetch('/api/cron/sync-courier-status', { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(data.message || 'Courier statuses synced!');
        await fetchStatsOnly(dateRange.from, dateRange.to);
        if (activeTab === 'shipments' && selectedAccountId) {
          fetchShipments(selectedAccountId, dateRange.from, dateRange.to);
        }
      } else {
        toast.error(data.message || 'Courier sync failed');
      }
    } catch {
      toast.error('Error syncing courier statuses');
    } finally {
      setSyncingCouriers(false);
    }
  };

  const handleQuickReturnFromShipment = async (shipment: any) => {
    const promptRes = await Swal.fire({
      title: 'Submit Steadfast Return?',
      text: `Request return for Order #${shipment.shortId} (Consignment #${shipment.consignmentId})`,
      input: 'text',
      inputPlaceholder: 'Optional reason (e.g. Customer cancelled)...',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Submit Return',
      cancelButtonText: 'Cancel',
    });
    if (!promptRes.isConfirmed) return;

    try {
      const res = await fetch('/api/admin/courier/steadfast/hub', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_return',
          orderId: shipment.orderId,
          accountId: selectedAccountId,
          consignment_id: shipment.consignmentId,
          reason: promptRes.value || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(data.message || 'Return request submitted!');
        fetchShipments(selectedAccountId, dateRange.from, dateRange.to);
        fetchStatsOnly(dateRange.from, dateRange.to);
      } else {
        toast.error(data.message || 'Return request failed');
      }
    } catch {
      toast.error('Network error submitting return request');
    }
  };

  // Lazy-load tab data only when active tab & account change
  useEffect(() => {
    if (!selectedAccountId) return;
    const shipKey = `${selectedProvider}|${selectedAccountId}|${dateRange.from}|${dateRange.to}`;
    if (activeTab === 'shipments' && shipmentsLoadedKey !== shipKey) {
      fetchShipments(selectedAccountId, dateRange.from, dateRange.to, selectedProvider);
    } else if (selectedProvider === 'steadfast' && activeTab === 'returns' && returnsLoadedFor !== selectedAccountId) {
      fetchReturns(selectedAccountId);
    } else if (selectedProvider === 'steadfast' && activeTab === 'payments' && paymentsLoadedFor !== selectedAccountId) {
      fetchPayments(selectedAccountId);
    }
  }, [
    selectedProvider,
    activeTab,
    selectedAccountId,
    dateRange.from,
    dateRange.to,
    shipmentsLoadedKey,
    returnsLoadedFor,
    paymentsLoadedFor,
    fetchShipments,
    fetchReturns,
    fetchPayments,
  ]);

  const handleCreateReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnIdValue.trim()) {
      toast.error('Please enter Consignment ID, Invoice, or Tracking Code.');
      return;
    }

    const confirm = await Swal.fire({
      title: 'Submit Return Request?',
      text: `Send a Steadfast return request for ${returnIdValue.trim()}?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Yes, Submit Return',
      cancelButtonText: 'Cancel',
    });
    if (!confirm.isConfirmed) return;

    setSubmittingReturn(true);
    try {
      const res = await fetch('/api/admin/courier/steadfast/hub', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_return',
          accountId: selectedAccountId,
          [returnIdType]: returnIdValue.trim(),
          reason: returnReason.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(data.message || 'Return request submitted!');
        setReturnIdValue('');
        setReturnReason('');
        fetchReturns(selectedAccountId);
      } else {
        toast.error(data.message || 'Return request failed');
      }
    } catch {
      toast.error('Network error submitting return request');
    } finally {
      setSubmittingReturn(false);
    }
  };

  const handleGenerateWebhookToken = async () => {
    const providerLabel = selectedProvider === 'pathao' ? 'Pathao' : selectedProvider === 'redx' ? 'RedX' : 'Steadfast';
    const confirm = await Swal.fire({
      title: hasWebhookToken ? `Rotate ${providerLabel} Webhook Token?` : `Generate ${providerLabel} Webhook Token?`,
      text: hasWebhookToken
        ? `Generating a new token will invalidate the previous ${providerLabel} token. Update it in your ${providerLabel} dashboard.`
        : `Generate a secure token to authenticate incoming ${providerLabel} webhook requests.`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: hasWebhookToken ? 'Yes, Rotate Token' : 'Generate Token',
      cancelButtonText: 'Cancel',
    });
    if (!confirm.isConfirmed) return;

    setRotatingToken(true);
    try {
      const res = await fetch('/api/admin/courier/steadfast/hub', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'generate_webhook_token', provider: selectedProvider }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setWebhookToken(data.token || '');
        if (data.url) setWebhookUrl(data.url);
        setHasWebhookToken(true);
        toast.success(`${providerLabel} Webhook token generated!`);
      } else {
        toast.error(data.message || 'Failed to generate token');
      }
    } catch {
      toast.error('Network error generating token');
    } finally {
      setRotatingToken(false);
    }
  };

  const copyText = (value: string, label: string) => {
    if (!value) return;
    navigator.clipboard?.writeText(value).then(
      () => toast.success(`${label} copied!`),
      () => toast.error(`Failed to copy ${label}`)
    );
  };

  const totalBalance = balances.reduce((sum, b) => sum + (b.success && typeof b.balance === 'number' ? b.balance : 0), 0);

  const providerDisplayName =
    selectedProvider === 'pathao' ? 'Pathao' : selectedProvider === 'redx' ? 'RedX' : 'Steadfast';

  return (
    <div className="flex-1 space-y-6 w-full max-w-6xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl md:text-3xl font-bold tracking-tight flex items-center gap-2">
            <Truck className="h-6 w-6 text-primary shrink-0" />
            <span>Courier Hub ({providerDisplayName})</span>
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Parcel analytics, COD pipeline, live balances, return requests &amp; real-time webhook auto-sync for Steadfast, Pathao &amp; RedX.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            variant="default"
            size="sm"
            onClick={handleSyncCouriersNow}
            disabled={syncingCouriers}
            className="h-9 text-xs font-bold gap-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingCouriers ? 'animate-spin' : ''}`} />
            {syncingCouriers ? 'Syncing...' : 'Sync Status Now'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchOverview(selectedProvider, dateRange.from, dateRange.to)}
            disabled={loadingOverview}
            className="h-9 text-xs font-semibold gap-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingOverview ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          {!isWarehouseManager && (
            <Link href="/admin/marketing">
              <Button variant="outline" size="sm" className="h-9 text-xs font-semibold gap-1.5">
                <Settings className="h-3.5 w-3.5" />
                API Settings
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Static Courier Provider Switcher (Steadfast | Pathao | RedX) */}
      <div className="grid grid-cols-3 gap-2 p-1 bg-muted/40 rounded-xl border border-border max-w-md">
        {(['steadfast', 'pathao', 'redx'] as const).map((prov) => {
          const label = prov === 'steadfast' ? 'Steadfast' : prov === 'pathao' ? 'Pathao' : 'RedX';
          const isActive = selectedProvider === prov;
          return (
            <button
              key={prov}
              type="button"
              onClick={() => setSelectedProvider(prov)}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                isActive
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
              }`}
            >
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Live Balances Grid (Steadfast) */}
      {loadingOverview ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
        </div>
      ) : accounts.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center space-y-3">
            <AlertCircle className="h-10 w-10 text-muted-foreground mx-auto" />
            <h3 className="font-bold text-base">No {providerDisplayName} API Configured</h3>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Configure your {providerDisplayName} credentials in Marketing &amp; Integration &rarr; Courier Settings to view parcel analytics, shipments, and real-time webhook auto-sync.
            </p>
            {!isWarehouseManager && (
              <Link href="/admin/marketing">
                <Button size="sm" className="mt-2">Configure {providerDisplayName} API</Button>
              </Link>
            )}
          </CardContent>
        </Card>
      ) : (
        <>
          {selectedProvider === 'steadfast' && balances.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* Combined Total Card when multiple accounts */}
            {balances.length > 1 && (
              <Card className="border-primary/30 bg-primary/5">
                <CardHeader className="pb-2">
                  <CardDescription className="text-xs font-semibold uppercase tracking-wider text-primary flex items-center gap-1.5">
                    <Wallet className="h-3.5 w-3.5" /> Total Combined Balance
                  </CardDescription>
                  <CardTitle className="text-2xl sm:text-3xl font-black text-foreground">
                    ৳{Math.round(totalBalance).toLocaleString()}
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0">
                  <p className="text-xs text-muted-foreground">
                    Across {balances.filter((b) => b.success).length} of {balances.length} active Steadfast warehouse(s)
                  </p>
                </CardContent>
              </Card>
            )}

            {balances.map((item) => (
              <Card
                key={item.id}
                onClick={() => setSelectedAccountId(item.id)}
                className={`cursor-pointer transition-all ${
                  selectedAccountId === item.id
                    ? 'border-primary ring-1 ring-primary/20'
                    : 'hover:border-primary/40'
                }`}
              >
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <CardDescription className="text-xs font-bold text-foreground flex items-center gap-1.5 truncate">
                      <Warehouse className="h-3.5 w-3.5 text-primary shrink-0" />
                      <span className="truncate">{item.name}</span>
                    </CardDescription>
                    {item.isDefault && (
                      <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-5 shrink-0">
                        Default
                      </Badge>
                    )}
                  </div>
                  <CardTitle className="text-2xl font-black">
                    {item.success && item.balance !== null ? (
                      `৳${Math.round(item.balance).toLocaleString()}`
                    ) : (
                      <span className="text-sm font-semibold text-destructive">Unavailable</span>
                    )}
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-muted-foreground truncate">
                    {item.success
                      ? item.managerName
                        ? `Manager: ${item.managerName}`
                        : 'Current Steadfast Balance'
                      : item.message || 'Check API keys'}
                  </span>
                  {selectedAccountId === item.id && (
                    <Badge variant="outline" className="text-[10px] border-primary/40 text-primary shrink-0">
                      Selected
                    </Badge>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
          )}

          {/* Parcel Status Breakdown + Date Filter */}
          {parcelStats && (() => {
            const selectedWhStats = parcelStats.byWarehouse.find((w) => w.id === selectedAccountId);
            const activeSummary =
              accounts.length > 1 && statsScope === 'all'
                ? parcelStats.totals
                : selectedWhStats || parcelStats.totals;

            return (
              <Card>
                <CardHeader className="pb-3 space-y-3">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div>
                      <CardTitle className="text-base flex items-center gap-2">
                        <Package className="h-4 w-4 text-primary" />
                        <span>Parcel Status Overview</span>
                        {loadingStats && <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />}
                      </CardTitle>
                      <CardDescription className="text-xs">
                        {accounts.length > 1 && statsScope === 'all'
                          ? 'Combined Steadfast parcel counts across all warehouses'
                          : `Steadfast parcel counts for ${accounts.find((a) => a.id === selectedAccountId)?.name || 'Selected Warehouse'}`}
                      </CardDescription>
                    </div>

                    {/* Date Filter Controls */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {accounts.length > 1 && (
                        <div className="flex items-center bg-muted/40 rounded-lg p-0.5 border border-border h-8">
                          <button
                            type="button"
                            onClick={() => setStatsScope('all')}
                            className={`text-[11px] px-2 py-0.5 rounded font-semibold transition-colors ${
                              statsScope === 'all' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                            }`}
                          >
                            All Stores
                          </button>
                          <button
                            type="button"
                            onClick={() => setStatsScope('selected')}
                            className={`text-[11px] px-2 py-0.5 rounded font-semibold transition-colors ${
                              statsScope === 'selected' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                            }`}
                          >
                            Selected
                          </button>
                        </div>
                      )}

                      <div className="flex items-center bg-muted/40 rounded-lg p-0.5 border border-border h-8">
                        <button
                          type="button"
                          onClick={() => applyDatePreset('all')}
                          className={`text-[11px] px-2 py-0.5 rounded font-semibold transition-colors ${
                            !dateRange.from && !dateRange.to ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          All
                        </button>
                        <button
                          type="button"
                          onClick={() => applyDatePreset('today')}
                          className="text-[11px] px-2 py-0.5 rounded text-muted-foreground hover:bg-background hover:text-foreground font-semibold transition-colors"
                        >
                          Today
                        </button>
                        <button
                          type="button"
                          onClick={() => applyDatePreset('7d')}
                          className="text-[11px] px-2 py-0.5 rounded text-muted-foreground hover:bg-background hover:text-foreground font-semibold transition-colors"
                        >
                          7D
                        </button>
                        <button
                          type="button"
                          onClick={() => applyDatePreset('30d')}
                          className="text-[11px] px-2 py-0.5 rounded text-muted-foreground hover:bg-background hover:text-foreground font-semibold transition-colors"
                        >
                          30D
                        </button>
                      </div>

                      <div className="flex items-center gap-1 bg-muted/50 px-2 py-0.5 rounded-lg border border-border h-8">
                        <Calendar className="h-3 w-3 text-muted-foreground shrink-0" />
                        <Input
                          type="date"
                          value={dateRange.from}
                          onChange={(e) => {
                            const nextFrom = e.target.value;
                            setDateRange((prev) => ({ ...prev, from: nextFrom }));
                            fetchStatsOnly(nextFrom, dateRange.to);
                          }}
                          className="h-6 w-28 border-none bg-transparent focus-visible:ring-0 p-0 text-[11px] cursor-pointer"
                        />
                        <span className="text-[10px] text-muted-foreground">to</span>
                        <Input
                          type="date"
                          value={dateRange.to}
                          onChange={(e) => {
                            const nextTo = e.target.value;
                            setDateRange((prev) => ({ ...prev, to: nextTo }));
                            fetchStatsOnly(dateRange.from, nextTo);
                          }}
                          className="h-6 w-28 border-none bg-transparent focus-visible:ring-0 p-0 text-[11px] cursor-pointer"
                        />
                      </div>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* 6 Status KPI Boxes */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                    <div className="p-3 rounded-xl border border-border bg-muted/20 space-y-1">
                      <span className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
                        <Package className="h-3.5 w-3.5 text-primary" /> Total Parcels
                      </span>
                      <p className="text-xl font-black text-foreground">{activeSummary.total}</p>
                      <p className="text-[10px] text-muted-foreground">COD: ৳{Math.round(activeSummary.totalCod).toLocaleString()}</p>
                    </div>

                    <div className="p-3 rounded-xl border border-border bg-muted/20 space-y-1">
                      <span className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-primary" /> In Review
                      </span>
                      <p className="text-xl font-black text-foreground">{activeSummary.inReview}</p>
                      <p className="text-[10px] text-muted-foreground">Awaiting approval</p>
                    </div>

                    <div className="p-3 rounded-xl border border-border bg-muted/20 space-y-1">
                      <span className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
                        <Truck className="h-3.5 w-3.5 text-primary" /> Pending
                      </span>
                      <p className="text-xl font-black text-foreground">{activeSummary.pending}</p>
                      <p className="text-[10px] text-muted-foreground">In transit / processing</p>
                    </div>

                    <div className="p-3 rounded-xl border border-primary/30 bg-primary/5 space-y-1">
                      <span className="text-[11px] font-semibold text-primary flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Delivered
                      </span>
                      <p className="text-xl font-black text-foreground">{activeSummary.delivered}</p>
                      <p className="text-[10px] text-muted-foreground">Value: ৳{Math.round(activeSummary.deliveredCod).toLocaleString()}</p>
                    </div>

                    <div className="p-3 rounded-xl border border-border bg-muted/20 space-y-1">
                      <span className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
                        <PauseCircle className="h-3.5 w-3.5 text-muted-foreground" /> On Hold
                      </span>
                      <p className="text-xl font-black text-foreground">{activeSummary.hold}</p>
                      <p className="text-[10px] text-muted-foreground">Paused shipments</p>
                    </div>

                    <div className="p-3 rounded-xl border border-destructive/20 bg-destructive/5 space-y-1">
                      <span className="text-[11px] font-semibold text-destructive flex items-center gap-1">
                        <XCircle className="h-3.5 w-3.5" /> Cancelled / Return
                      </span>
                      <p className="text-xl font-black text-foreground">{activeSummary.cancelled}</p>
                      <p className="text-[10px] text-muted-foreground">Cancelled or returned</p>
                    </div>
                  </div>

                  {/* COD Pipeline & Delivery Success Rate Strip */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <div className="p-3 rounded-xl border border-primary/25 bg-primary/5 flex items-center justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
                          <TrendingUp className="h-3.5 w-3.5 text-primary" /> Delivery Success Rate
                        </span>
                        <p className="text-xl font-black text-foreground mt-0.5">
                          {activeSummary.successRate !== null ? `${activeSummary.successRate}%` : '—'}
                        </p>
                      </div>
                      <Badge variant="outline" className="text-[10px] border-primary/30 text-primary">
                        {activeSummary.delivered}/{activeSummary.delivered + activeSummary.cancelled} Final
                      </Badge>
                    </div>

                    <div className="p-3 rounded-xl border border-border bg-muted/20">
                      <span className="text-[11px] font-semibold text-muted-foreground">In-Transit COD (Pending)</span>
                      <p className="text-xl font-black text-foreground mt-0.5">
                        ৳{Math.round(activeSummary.inTransitCod || 0).toLocaleString()}
                      </p>
                    </div>

                    <div className="p-3 rounded-xl border border-border bg-muted/20">
                      <span className="text-[11px] font-semibold text-muted-foreground">Delivered COD Value</span>
                      <p className="text-xl font-black text-primary mt-0.5">
                        ৳{Math.round(activeSummary.deliveredCod || 0).toLocaleString()}
                      </p>
                    </div>

                    <div className="p-3 rounded-xl border border-destructive/20 bg-destructive/5">
                      <span className="text-[11px] font-semibold text-destructive">Cancelled / Returned Value</span>
                      <p className="text-xl font-black text-foreground mt-0.5">
                        ৳{Math.round(activeSummary.cancelledCod || 0).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  {/* Delayed / Stuck Parcels (> 3 Days) Alert */}
                  {(() => {
                    const visibleDelayed = (parcelStats.delayedParcels || []).filter(
                      (p) => (accounts.length > 1 && statsScope === 'all') || p.warehouseId === selectedAccountId
                    );
                    if (visibleDelayed.length === 0) return null;
                    return (
                      <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3.5 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-bold text-destructive">
                            <AlertTriangle className="h-4 w-4 shrink-0" />
                            <span>
                              Delayed / Stuck Parcels ({visibleDelayed.length} parcel{visibleDelayed.length > 1 ? 's' : ''} pending &gt; 3 days)
                            </span>
                          </div>
                          <span className="text-[11px] text-muted-foreground">Follow up with Steadfast support before return</span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-48 overflow-y-auto">
                          {visibleDelayed.map((dp) => (
                            <div
                              key={dp.orderId}
                              className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-bold truncate">
                                  #{dp.shortId} • {dp.customerName}
                                </p>
                                <p className="text-[11px] text-muted-foreground truncate">
                                  CID: <span className="font-mono font-semibold text-foreground">{dp.consignmentId}</span> • {dp.daysOld}d stuck • {dp.warehouseName}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <Badge variant="outline" className="text-[10px] capitalize">
                                  {dp.courierStatus}
                                </Badge>
                                {dp.trackingUrl && (
                                  <a
                                    href={dp.trackingUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-primary hover:underline text-[11px] font-semibold flex items-center gap-0.5"
                                  >
                                    Track <ExternalLink className="h-3 w-3" />
                                  </a>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Per-Warehouse Breakdown (Desktop Table + Mobile Cards) */}
                  {parcelStats.byWarehouse.length > 0 && (
                    <>
                      {/* Desktop Table */}
                      <div className="hidden md:block overflow-x-auto rounded-lg border border-border">
                        <Table>
                          <TableHeader>
                            <TableRow className="bg-muted/30">
                              <TableHead className="text-xs font-bold">Warehouse / Store</TableHead>
                              <TableHead className="text-xs font-bold text-center">Total</TableHead>
                              <TableHead className="text-xs font-bold text-center">In Review</TableHead>
                              <TableHead className="text-xs font-bold text-center">Pending</TableHead>
                              <TableHead className="text-xs font-bold text-center">Delivered</TableHead>
                              <TableHead className="text-xs font-bold text-center">Hold</TableHead>
                              <TableHead className="text-xs font-bold text-center">Cancelled</TableHead>
                              <TableHead className="text-xs font-bold text-center">Success %</TableHead>
                              <TableHead className="text-xs font-bold text-right">In-Transit COD</TableHead>
                              <TableHead className="text-xs font-bold text-right">Delivered Value</TableHead>
                              <TableHead className="text-xs font-bold text-right">Orders</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {parcelStats.byWarehouse.map((wh) => (
                              <TableRow
                                key={wh.id}
                                onClick={() => {
                                  setSelectedAccountId(wh.id);
                                  setStatsScope('selected');
                                }}
                                className={`cursor-pointer ${
                                  selectedAccountId === wh.id && statsScope === 'selected' ? 'bg-primary/5' : ''
                                }`}
                              >
                                <TableCell className="text-xs font-bold flex items-center gap-1.5">
                                  <Warehouse className="h-3.5 w-3.5 text-primary shrink-0" />
                                  <span>{wh.name}</span>
                                </TableCell>
                                <TableCell className="text-xs font-bold text-center">{wh.total}</TableCell>
                                <TableCell className="text-xs text-center">{wh.inReview}</TableCell>
                                <TableCell className="text-xs text-center">{wh.pending}</TableCell>
                                <TableCell className="text-xs font-bold text-primary text-center">{wh.delivered}</TableCell>
                                <TableCell className="text-xs text-center">{wh.hold}</TableCell>
                                <TableCell className="text-xs font-semibold text-destructive text-center">{wh.cancelled}</TableCell>
                                <TableCell className="text-xs font-bold text-center">
                                  {wh.successRate !== null ? `${wh.successRate}%` : '—'}
                                </TableCell>
                                <TableCell className="text-xs text-right">
                                  ৳{Math.round(wh.inTransitCod || 0).toLocaleString()}
                                </TableCell>
                                <TableCell className="text-xs font-bold text-right">
                                  ৳{Math.round(wh.deliveredCod).toLocaleString()}
                                </TableCell>
                                <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                                  <Link
                                    href={`/admin/orders?warehouseId=${encodeURIComponent(wh.id)}`}
                                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                                  >
                                    View <ExternalLink className="h-3 w-3" />
                                  </Link>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>

                      {/* Mobile Cards */}
                      <div className="md:hidden space-y-2.5">
                        {parcelStats.byWarehouse.map((wh) => (
                          <div
                            key={wh.id}
                            onClick={() => {
                              setSelectedAccountId(wh.id);
                              setStatsScope('selected');
                            }}
                            className={`rounded-xl border p-3 space-y-2.5 bg-card transition-colors ${
                              selectedAccountId === wh.id && statsScope === 'selected'
                                ? 'border-primary bg-primary/5'
                                : 'border-border'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <Warehouse className="h-4 w-4 text-primary shrink-0" />
                                <span className="text-xs font-bold truncate">{wh.name}</span>
                              </div>
                              <Link
                                href={`/admin/orders?warehouseId=${encodeURIComponent(wh.id)}`}
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline shrink-0"
                              >
                                View Orders <ExternalLink className="h-3 w-3" />
                              </Link>
                            </div>

                            <div className="grid grid-cols-3 gap-1.5 text-center">
                              <div className="rounded-lg bg-muted/40 p-1.5">
                                <p className="text-[10px] text-muted-foreground">Total</p>
                                <p className="text-xs font-black">{wh.total}</p>
                              </div>
                              <div className="rounded-lg bg-muted/40 p-1.5">
                                <p className="text-[10px] text-muted-foreground">In Review</p>
                                <p className="text-xs font-bold">{wh.inReview}</p>
                              </div>
                              <div className="rounded-lg bg-muted/40 p-1.5">
                                <p className="text-[10px] text-muted-foreground">Pending</p>
                                <p className="text-xs font-bold">{wh.pending}</p>
                              </div>
                              <div className="rounded-lg bg-primary/10 p-1.5">
                                <p className="text-[10px] text-primary">Delivered</p>
                                <p className="text-xs font-black text-primary">{wh.delivered}</p>
                              </div>
                              <div className="rounded-lg bg-muted/40 p-1.5">
                                <p className="text-[10px] text-muted-foreground">Hold</p>
                                <p className="text-xs font-bold">{wh.hold}</p>
                              </div>
                              <div className="rounded-lg bg-destructive/10 p-1.5">
                                <p className="text-[10px] text-destructive">Cancelled</p>
                                <p className="text-xs font-bold text-destructive">{wh.cancelled}</p>
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-2 border-t border-border text-[11px]">
                              <span className="text-muted-foreground">
                                Success: <strong className="text-foreground">{wh.successRate !== null ? `${wh.successRate}%` : '—'}</strong>
                              </span>
                              <span className="text-muted-foreground">
                                Pending COD: <strong className="text-foreground">৳{Math.round(wh.inTransitCod || 0).toLocaleString()}</strong>
                              </span>
                              <span className="text-muted-foreground">
                                Delivered: <strong className="text-primary">৳{Math.round(wh.deliveredCod).toLocaleString()}</strong>
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            );
          })()}

          {/* Account Switcher & Feature Tabs */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                  <TabsList
                    className={`w-full sm:w-auto grid ${
                      selectedProvider === 'steadfast'
                        ? isWarehouseManager
                          ? 'grid-cols-3'
                          : 'grid-cols-2 sm:grid-cols-4'
                        : isWarehouseManager
                        ? 'grid-cols-1'
                        : 'grid-cols-2'
                    } sm:inline-flex !h-auto p-1.5 gap-1.5 rounded-xl bg-muted/60 border border-border`}
                  >
                    <TabsTrigger value="shipments" className="text-xs font-semibold gap-1.5 py-2 px-2.5 rounded-lg whitespace-nowrap">
                      <Truck className="h-3.5 w-3.5 shrink-0" /> Recent Parcels
                    </TabsTrigger>
                    {selectedProvider === 'steadfast' && (
                      <>
                        <TabsTrigger value="returns" className="text-xs font-semibold gap-1.5 py-2 px-2.5 rounded-lg whitespace-nowrap">
                          <RotateCcw className="h-3.5 w-3.5 shrink-0" /> Return Requests
                        </TabsTrigger>
                        <TabsTrigger value="payments" className="text-xs font-semibold gap-1.5 py-2 px-2.5 rounded-lg whitespace-nowrap">
                          <Receipt className="h-3.5 w-3.5 shrink-0" /> Payments
                        </TabsTrigger>
                      </>
                    )}
                    {!isWarehouseManager && (
                      <TabsTrigger value="webhook" className="text-xs font-semibold gap-1.5 py-2 px-2.5 rounded-lg whitespace-nowrap">
                        <Webhook className="h-3.5 w-3.5 shrink-0" /> Webhook Sync
                      </TabsTrigger>
                    )}
                  </TabsList>

                  {accounts.length > 1 && activeTab !== 'webhook' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <Label htmlFor="hub-account-select" className="text-xs font-bold text-muted-foreground shrink-0">
                        Warehouse:
                      </Label>
                      <select
                        id="hub-account-select"
                        value={selectedAccountId}
                        onChange={(e) => setSelectedAccountId(e.target.value)}
                        className="h-9 rounded-lg border border-border bg-background px-3 text-xs font-semibold text-foreground outline-none focus:border-primary"
                      >
                        {accounts.map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.name}{acc.isDefault ? ' (Default)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {/* 0. Recent Steadfast Shipments Tab */}
                <TabsContent value="shipments" className="space-y-4 mt-0">
                  <Card>
                    <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <CardTitle className="text-base flex items-center gap-2">
                          <Truck className="h-4 w-4 text-primary" /> Recent {providerDisplayName} Parcels
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Latest 50 {providerDisplayName} shipments for {accounts.find((a) => a.id === selectedAccountId)?.name}
                        </CardDescription>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={shipmentStatusFilter}
                          onChange={(e) => setShipmentStatusFilter(e.target.value)}
                          className="h-8 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:border-primary"
                        >
                          <option value="all">All Statuses</option>
                          <option value="in_review">In Review</option>
                          <option value="pending">Pending</option>
                          <option value="delivered">Delivered</option>
                          <option value="hold">On Hold</option>
                          <option value="cancelled">Cancelled / Return</option>
                        </select>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => fetchShipments(selectedAccountId, dateRange.from, dateRange.to)}
                          disabled={loadingShipments}
                          className="h-8 text-xs gap-1"
                        >
                          <RefreshCw className={`h-3 w-3 ${loadingShipments ? 'animate-spin' : ''}`} />
                          Refresh
                        </Button>
                      </div>
                    </CardHeader>
                    <CardContent>
                      {loadingShipments ? (
                        <div className="flex justify-center py-8">
                          <Loader2 className="h-6 w-6 animate-spin text-primary" />
                        </div>
                      ) : (() => {
                        const filtered = shipmentsList.filter((s) => {
                          if (shipmentStatusFilter === 'all') return true;
                          const cs = String(s.courierStatus || '').toLowerCase();
                          const os = String(s.orderStatus || '').toLowerCase();
                          if (shipmentStatusFilter === 'delivered') return cs.includes('deliver') || os === 'delivered';
                          if (shipmentStatusFilter === 'cancelled') return cs.includes('cancel') || cs.includes('return') || os === 'cancelled';
                          if (shipmentStatusFilter === 'in_review') return cs === 'in_review' || cs === 'in review';
                          if (shipmentStatusFilter === 'hold') return cs === 'hold' || os === 'hold';
                          if (shipmentStatusFilter === 'pending') return !cs || cs === 'pending' || cs === 'created' || cs === 'approval_pending';
                          return true;
                        });
                        if (filtered.length === 0) {
                          return (
                            <p className="text-center text-xs text-muted-foreground py-8">
                              No Steadfast parcels found for this warehouse and filter.
                            </p>
                          );
                        }
                        return (
                          <>
                            {/* Desktop Table */}
                            <div className="hidden md:block overflow-x-auto">
                              <Table>
                                <TableHeader>
                                  <TableRow>
                                    <TableHead className="text-xs">Order</TableHead>
                                    <TableHead className="text-xs">Customer</TableHead>
                                    <TableHead className="text-xs">Consignment ID</TableHead>
                                    <TableHead className="text-xs text-right">COD</TableHead>
                                    <TableHead className="text-xs">Status</TableHead>
                                    <TableHead className="text-xs">Date</TableHead>
                                    <TableHead className="text-xs text-right">Actions</TableHead>
                                  </TableRow>
                                </TableHeader>
                                <TableBody>
                                  {filtered.map((s) => {
                                    const isFinal =
                                      String(s.orderStatus || '').toLowerCase() === 'delivered' ||
                                      String(s.orderStatus || '').toLowerCase() === 'cancelled';
                                    return (
                                      <TableRow key={s.orderId}>
                                        <TableCell className="text-xs font-mono font-bold">#{s.shortId}</TableCell>
                                        <TableCell className="text-xs">
                                          <div className="font-semibold">{s.customerName}</div>
                                          <div className="text-[11px] text-muted-foreground">{s.phone}</div>
                                        </TableCell>
                                        <TableCell className="text-xs font-mono">
                                          <div className="flex items-center gap-1">
                                            <span className="font-bold">{s.consignmentId}</span>
                                            <button
                                              type="button"
                                              onClick={() => copyText(s.consignmentId, 'Consignment ID')}
                                              className="p-0.5 text-muted-foreground hover:text-primary"
                                              title="Copy Consignment ID"
                                            >
                                              <Copy className="h-3 w-3" />
                                            </button>
                                          </div>
                                        </TableCell>
                                        <TableCell className="text-xs font-bold text-right">
                                          ৳{Math.round(s.codAmount).toLocaleString()}
                                        </TableCell>
                                        <TableCell className="max-w-[260px] whitespace-normal break-words">
                                          <Badge variant="outline" className="text-[10px] capitalize">
                                            {s.courierStatus}
                                          </Badge>
                                          {(s.latestTrackingNote || s.deliveryNote) && (
                                            <p
                                              className="text-[11px] text-muted-foreground mt-1 line-clamp-2 break-words"
                                              title={s.latestTrackingNote || s.deliveryNote}
                                            >
                                              {s.latestTrackingNote || `Note: ${s.deliveryNote}`}
                                            </p>
                                          )}
                                        </TableCell>
                                        <TableCell className="text-[11px] text-muted-foreground whitespace-nowrap">
                                          {s.createdAt ? new Date(s.createdAt).toLocaleDateString() : '—'}
                                        </TableCell>
                                        <TableCell className="text-right">
                                          <div className="flex items-center justify-end gap-1.5">
                                            {s.trackingUrl && (
                                              <a
                                                href={s.trackingUrl}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-primary hover:underline px-1.5 py-1"
                                              >
                                                Track <ExternalLink className="h-3 w-3" />
                                              </a>
                                            )}
                                            {selectedProvider === 'steadfast' && !isFinal && (
                                              <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={() => handleQuickReturnFromShipment(s)}
                                                className="h-7 px-2 text-[11px] gap-1"
                                              >
                                                <RotateCcw className="h-3 w-3" /> Return
                                              </Button>
                                            )}
                                          </div>
                                        </TableCell>
                                      </TableRow>
                                    );
                                  })}
                                </TableBody>
                              </Table>
                            </div>

                            {/* Mobile Cards */}
                            <div className="md:hidden space-y-2.5">
                              {filtered.map((s) => {
                                const isFinal =
                                  String(s.orderStatus || '').toLowerCase() === 'delivered' ||
                                  String(s.orderStatus || '').toLowerCase() === 'cancelled';
                                return (
                                  <div
                                    key={s.orderId}
                                    className="rounded-xl border border-border bg-card p-3 space-y-2"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-xs font-mono font-black text-primary">#{s.shortId}</span>
                                      <div className="flex items-center gap-1.5">
                                        <Badge variant="outline" className="text-[10px] capitalize">
                                          {s.courierStatus}
                                        </Badge>
                                        <span className="text-xs font-black text-foreground">
                                          ৳{Math.round(s.codAmount).toLocaleString()}
                                        </span>
                                      </div>
                                    </div>

                                    <div className="text-xs">
                                      <p className="font-bold text-foreground">{s.customerName}</p>
                                      <p className="text-[11px] text-muted-foreground">{s.phone}</p>
                                    </div>

                                    <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-2.5 py-1.5 text-[11px]">
                                      <span className="text-muted-foreground">Consignment ID</span>
                                      <div className="flex items-center gap-1 font-mono font-bold text-foreground">
                                        <span>{s.consignmentId}</span>
                                        <button
                                          type="button"
                                          onClick={() => copyText(s.consignmentId, 'Consignment ID')}
                                          className="p-0.5 text-muted-foreground hover:text-primary"
                                          title="Copy Consignment ID"
                                        >
                                          <Copy className="h-3 w-3" />
                                        </button>
                                      </div>
                                    </div>

                                    {(s.latestTrackingNote || s.deliveryNote) && (
                                      <div className="rounded-lg border border-border/70 bg-muted/20 px-2.5 py-1.5 text-[11px] space-y-0.5">
                                        <span className="text-[10px] font-semibold text-primary">
                                          {s.latestTrackingNote ? 'Latest Courier Update' : 'Delivery Note'}
                                        </span>
                                        <p className="text-foreground break-words leading-snug">
                                          {s.latestTrackingNote || s.deliveryNote}
                                        </p>
                                      </div>
                                    )}

                                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-border">
                                      <span className="text-[11px] text-muted-foreground">
                                        {s.createdAt ? new Date(s.createdAt).toLocaleDateString() : '—'}
                                      </span>
                                      <div className="flex items-center gap-1.5">
                                        {s.trackingUrl && (
                                          <a
                                            href={s.trackingUrl}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline px-2 py-1 rounded-md border border-primary/20 bg-primary/5"
                                          >
                                            Track <ExternalLink className="h-3 w-3" />
                                          </a>
                                        )}
                                        {selectedProvider === 'steadfast' && !isFinal && (
                                          <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() => handleQuickReturnFromShipment(s)}
                                            className="h-7 px-2 text-[11px] gap-1"
                                          >
                                            <RotateCcw className="h-3 w-3" /> Return
                                          </Button>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </>
                        );
                      })()}
                    </CardContent>
                  </Card>
                </TabsContent>

                {/* 1. Return Requests Tab */}
                <TabsContent value="returns" className="space-y-4 mt-0">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base flex items-center gap-2">
                        <RotateCcw className="h-4 w-4 text-primary" /> Create Return Request
                      </CardTitle>
                      <CardDescription className="text-xs">
                        Request Steadfast to return a parcel back to the selected warehouse ({accounts.find((a) => a.id === selectedAccountId)?.name}).
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <form onSubmit={handleCreateReturn} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                        <div className="space-y-1">
                          <Label className="text-xs font-bold">Identifier Type</Label>
                          <select
                            value={returnIdType}
                            onChange={(e) => setReturnIdType(e.target.value as any)}
                            className="w-full h-9 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:border-primary"
                          >
                            <option value="consignment_id">Consignment ID</option>
                            <option value="invoice">Invoice / Order ID</option>
                            <option value="tracking_code">Tracking Code</option>
                          </select>
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs font-bold">ID Value</Label>
                          <Input
                            placeholder={returnIdType === 'consignment_id' ? 'e.g. 337880162' : returnIdType === 'invoice' ? 'e.g. 79E28203' : 'e.g. SFR2612...'}
                            value={returnIdValue}
                            onChange={(e) => setReturnIdValue(e.target.value)}
                            className="h-9 text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs font-bold">Reason (Optional)</Label>
                          <Input
                            placeholder="e.g. Customer cancelled"
                            value={returnReason}
                            onChange={(e) => setReturnReason(e.target.value)}
                            className="h-9 text-xs"
                          />
                        </div>
                        <Button type="submit" disabled={submittingReturn} className="h-9 text-xs font-bold gap-1.5">
                          {submittingReturn ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                          Submit Return
                        </Button>
                      </form>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader className="flex flex-row items-center justify-between gap-2">
                      <div>
                        <CardTitle className="text-base">Return Requests History</CardTitle>
                        <CardDescription className="text-xs">
                          Live return requests from Steadfast for {accounts.find((a) => a.id === selectedAccountId)?.name}
                        </CardDescription>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => fetchReturns(selectedAccountId)}
                        disabled={loadingReturns}
                        className="h-8 text-xs gap-1"
                      >
                        <RefreshCw className={`h-3 w-3 ${loadingReturns ? 'animate-spin' : ''}`} />
                        Refresh
                      </Button>
                    </CardHeader>
                    <CardContent>
                      {loadingReturns ? (
                        <div className="flex justify-center py-8">
                          <Loader2 className="h-6 w-6 animate-spin text-primary" />
                        </div>
                      ) : returnsList.length === 0 ? (
                        <p className="text-center text-xs text-muted-foreground py-8">
                          No return requests found for this Steadfast account.
                        </p>
                      ) : (
                        <>
                          {/* Desktop Table */}
                          <div className="hidden md:block overflow-x-auto">
                            <Table>
                              <TableHeader>
                                <TableRow>
                                  <TableHead className="text-xs">ID</TableHead>
                                  <TableHead className="text-xs">Consignment ID</TableHead>
                                  <TableHead className="text-xs">Reason</TableHead>
                                  <TableHead className="text-xs">Status</TableHead>
                                  <TableHead className="text-xs">Created At</TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {returnsList.map((r: any, idx: number) => (
                                  <TableRow key={r.id || idx}>
                                    <TableCell className="text-xs font-mono">#{r.id ?? idx + 1}</TableCell>
                                    <TableCell className="text-xs font-mono font-bold">{r.consignment_id || '—'}</TableCell>
                                    <TableCell className="text-xs">{r.reason || '—'}</TableCell>
                                    <TableCell>
                                      <Badge variant="outline" className="text-[10px] capitalize">
                                        {r.status || 'pending'}
                                      </Badge>
                                    </TableCell>
                                    <TableCell className="text-xs text-muted-foreground">
                                      {r.created_at ? new Date(r.created_at).toLocaleString() : '—'}
                                    </TableCell>
                                  </TableRow>
                                ))}
                              </TableBody>
                            </Table>
                          </div>

                          {/* Mobile Cards */}
                          <div className="md:hidden space-y-2.5">
                            {returnsList.map((r: any, idx: number) => (
                              <div key={r.id || idx} className="rounded-xl border border-border bg-card p-3 space-y-1.5 text-xs">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-mono font-bold text-primary">#{r.id ?? idx + 1}</span>
                                  <Badge variant="outline" className="text-[10px] capitalize">
                                    {r.status || 'pending'}
                                  </Badge>
                                </div>
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="text-muted-foreground">Consignment ID</span>
                                  <span className="font-mono font-bold">{r.consignment_id || '—'}</span>
                                </div>
                                {r.reason && (
                                  <p className="text-[11px] text-muted-foreground bg-muted/40 rounded-md px-2 py-1">
                                    {r.reason}
                                  </p>
                                )}
                                <p className="text-[10px] text-muted-foreground pt-1 border-t border-border">
                                  {r.created_at ? new Date(r.created_at).toLocaleString() : '—'}
                                </p>
                              </div>
                            ))}
                          </div>
                        </>
                      )}
                    </CardContent>
                  </Card>
                </TabsContent>

                {/* 2. Payments / COD Statements Tab */}
                <TabsContent value="payments" className="space-y-4 mt-0">
                  <Card>
                    <CardHeader className="flex flex-row items-center justify-between gap-2">
                      <div>
                        <CardTitle className="text-base flex items-center gap-2">
                          <Receipt className="h-4 w-4 text-primary" /> Steadfast Payment Statements
                        </CardTitle>
                        <CardDescription className="text-xs">
                          COD disbursement &amp; payout history for {accounts.find((a) => a.id === selectedAccountId)?.name}
                        </CardDescription>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => fetchPayments(selectedAccountId)}
                        disabled={loadingPayments}
                        className="h-8 text-xs gap-1"
                      >
                        <RefreshCw className={`h-3 w-3 ${loadingPayments ? 'animate-spin' : ''}`} />
                        Refresh
                      </Button>
                    </CardHeader>
                    <CardContent>
                      {loadingPayments ? (
                        <div className="flex justify-center py-8">
                          <Loader2 className="h-6 w-6 animate-spin text-primary" />
                        </div>
                      ) : paymentsList.length === 0 ? (
                        <p className="text-center text-xs text-muted-foreground py-8">
                          No payment statements found for this Steadfast account.
                        </p>
                      ) : (
                        <>
                          {/* Desktop Table */}
                          <div className="hidden md:block overflow-x-auto">
                            <Table>
                              <TableHeader>
                                <TableRow>
                                  <TableHead className="text-xs">Payment ID</TableHead>
                                  <TableHead className="text-xs">Amount</TableHead>
                                  <TableHead className="text-xs">Method / Details</TableHead>
                                  <TableHead className="text-xs">Status</TableHead>
                                  <TableHead className="text-xs">Date</TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {paymentsList.map((p: any, idx: number) => (
                                  <TableRow key={p.id || p.payment_id || idx}>
                                    <TableCell className="text-xs font-mono font-bold">
                                      #{p.payment_id || p.id || idx + 1}
                                    </TableCell>
                                    <TableCell className="text-xs font-bold text-primary">
                                      ৳{Math.round(Number(p.amount ?? p.total_amount ?? p.payable ?? 0)).toLocaleString()}
                                    </TableCell>
                                    <TableCell className="text-xs text-muted-foreground">
                                      {p.payment_method || p.method || p.note || 'Steadfast Payout'}
                                    </TableCell>
                                    <TableCell>
                                      <Badge variant="secondary" className="text-[10px] capitalize">
                                        {p.status || 'completed'}
                                      </Badge>
                                    </TableCell>
                                    <TableCell className="text-xs text-muted-foreground">
                                      {p.created_at || p.date ? new Date(p.created_at || p.date).toLocaleString() : '—'}
                                    </TableCell>
                                  </TableRow>
                                ))}
                              </TableBody>
                            </Table>
                          </div>

                          {/* Mobile Cards */}
                          <div className="md:hidden space-y-2.5">
                            {paymentsList.map((p: any, idx: number) => (
                              <div key={p.id || p.payment_id || idx} className="rounded-xl border border-border bg-card p-3 space-y-1.5 text-xs">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-mono font-bold">#{p.payment_id || p.id || idx + 1}</span>
                                  <span className="text-sm font-black text-primary">
                                    ৳{Math.round(Number(p.amount ?? p.total_amount ?? p.payable ?? 0)).toLocaleString()}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between gap-2 text-[11px]">
                                  <span className="text-muted-foreground truncate">
                                    {p.payment_method || p.method || p.note || 'Steadfast Payout'}
                                  </span>
                                  <Badge variant="secondary" className="text-[10px] capitalize shrink-0">
                                    {p.status || 'completed'}
                                  </Badge>
                                </div>
                                <p className="text-[10px] text-muted-foreground pt-1 border-t border-border">
                                  {p.created_at || p.date ? new Date(p.created_at || p.date).toLocaleString() : '—'}
                                </p>
                              </div>
                            ))}
                          </div>
                        </>
                      )}
                    </CardContent>
                  </Card>
                </TabsContent>

                {/* 3. Webhook Auto-Sync Tab */}
                <TabsContent value="webhook" className="space-y-4 mt-0">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base flex items-center gap-2">
                        <Webhook className="h-4 w-4 text-primary" /> Real-Time {providerDisplayName} Webhook Auto-Sync
                      </CardTitle>
                      <CardDescription className="text-xs">
                        Automatically update order statuses (Delivered, Cancelled, Hold) the moment {providerDisplayName} updates a parcel — no manual Sync click required.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-5">
                      <div className="space-y-2">
                        <Label className="text-xs font-bold">Webhook Endpoint URL (POST)</Label>
                        <div className="flex items-center gap-2">
                          <Input value={webhookUrl} readOnly className="h-10 font-mono text-xs bg-muted/40" />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => copyText(webhookUrl, 'Webhook URL')}
                            className="h-10 px-3 text-xs shrink-0 gap-1.5"
                          >
                            <Copy className="h-3.5 w-3.5" /> Copy
                          </Button>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <Label className="text-xs font-bold">Authorization Bearer Token</Label>
                          {hasWebhookToken && (
                            <Badge variant="outline" className="text-[10px] text-primary border-primary/30 gap-1">
                              <CheckCircle2 className="h-3 w-3" /> Active
                            </Badge>
                          )}
                        </div>
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                          <Input
                            value={webhookToken || (hasWebhookToken ? 'Configured (Admin only)' : 'Not generated yet')}
                            readOnly
                            className="h-10 font-mono text-xs bg-muted/40 flex-1"
                          />
                          <div className="flex items-center gap-2 shrink-0">
                            {webhookToken && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => copyText(webhookToken, 'Bearer Token')}
                                className="h-10 px-3 text-xs gap-1.5"
                              >
                                <Copy className="h-3.5 w-3.5" /> Copy
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              disabled={rotatingToken}
                              onClick={handleGenerateWebhookToken}
                              className="h-10 px-3 text-xs font-bold gap-1.5"
                            >
                              {rotatingToken ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <KeyRound className="h-3.5 w-3.5" />
                              )}
                              {hasWebhookToken ? 'Rotate Token' : 'Generate Token'}
                            </Button>
                          </div>
                        </div>
                      </div>

                      <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-2 text-xs text-muted-foreground">
                        <p className="font-bold text-foreground">Setup Steps in {providerDisplayName} Dashboard:</p>
                        {selectedProvider === 'steadfast' && (
                          <ol className="list-decimal list-inside space-y-1">
                            <li>Open your Steadfast Merchant Dashboard &rarr; <strong>API</strong> &rarr; click <strong>Set up webhook</strong>.</li>
                            <li>Paste the <strong>Webhook Endpoint URL</strong> above into the Callback URL field.</li>
                            <li>Paste the <strong>Bearer Token</strong> above into the Auth Token field and save.</li>
                          </ol>
                        )}
                        {selectedProvider === 'pathao' && (
                          <ol className="list-decimal list-inside space-y-1">
                            <li>Open Pathao Merchant Panel &rarr; <strong>Developer API</strong> &rarr; <strong>Webhook Integration</strong>.</li>
                            <li>Paste the <strong>Webhook Endpoint URL</strong> above into the Callback URL field.</li>
                            <li>Paste the <strong>Secret Token</strong> above into the Webhook Secret field and click Save/Verify (our server automatically completes Pathao&apos;s handshake).</li>
                          </ol>
                        )}
                        {selectedProvider === 'redx' && (
                          <ol className="list-decimal list-inside space-y-1">
                            <li>Click <strong>Generate Token</strong> above — the token is automatically appended as <code>?token=...</code> to your RedX Callback URL.</li>
                            <li>Open RedX Merchant Dashboard &rarr; <strong>Developer API</strong> &rarr; <strong>Webhook Settings</strong>.</li>
                            <li>Paste the full <strong>Webhook Endpoint URL</strong> (including <code>?token=...</code>) and save.</li>
                          </ol>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </TabsContent>
              </Tabs>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
