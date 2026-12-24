'use client';

import { useState, useEffect, useCallback } from 'react';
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

export default function SteadfastHubPage() {
  const { data: session } = useSession();
  const isWarehouseManager = (session?.user as any)?.role === 'warehouse_manager';
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [balances, setBalances] = useState<BalanceItem[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<string>('returns');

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

  const fetchOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const res = await fetch('/api/admin/courier/steadfast/hub?type=overview');
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.message || 'Failed to load Steadfast Hub');
        return;
      }
      const accs: AccountItem[] = Array.isArray(data.accounts) ? data.accounts : [];
      setAccounts(accs);
      setBalances(Array.isArray(data.balances) ? data.balances : []);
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
      }
    } catch {
      toast.error('Network error loading Steadfast Hub');
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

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

  // Lazy-load tab data only when active tab & account change
  useEffect(() => {
    if (!selectedAccountId) return;
    if (activeTab === 'returns' && returnsLoadedFor !== selectedAccountId) {
      fetchReturns(selectedAccountId);
    } else if (activeTab === 'payments' && paymentsLoadedFor !== selectedAccountId) {
      fetchPayments(selectedAccountId);
    }
  }, [activeTab, selectedAccountId, returnsLoadedFor, paymentsLoadedFor, fetchReturns, fetchPayments]);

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
    const confirm = await Swal.fire({
      title: hasWebhookToken ? 'Rotate Webhook Bearer Token?' : 'Generate Webhook Bearer Token?',
      text: hasWebhookToken
        ? 'Generating a new token will invalidate the previous token. You will need to update it in your Steadfast Webhook settings.'
        : 'Generate a secure Bearer Token to authenticate incoming Steadfast webhook requests.',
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
        body: JSON.stringify({ action: 'generate_webhook_token' }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setWebhookToken(data.token || '');
        setHasWebhookToken(true);
        toast.success('Webhook Bearer Token generated!');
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

  return (
    <div className="flex-1 space-y-6 w-full max-w-6xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl md:text-3xl font-bold tracking-tight flex items-center gap-2">
            <Wallet className="h-6 w-6 text-primary shrink-0" />
            <span>Steadfast Courier Hub</span>
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Live merchant balances, return requests, payment statements &amp; real-time webhook auto-sync.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={fetchOverview}
            disabled={loadingOverview}
            className="h-9 text-xs font-semibold gap-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingOverview ? 'animate-spin' : ''}`} />
            Refresh Balances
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

      {/* Live Balances Grid */}
      {loadingOverview ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
        </div>
      ) : accounts.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center space-y-3">
            <AlertCircle className="h-10 w-10 text-muted-foreground mx-auto" />
            <h3 className="font-bold text-base">No Steadfast Accounts Configured</h3>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Add your Steadfast API Key &amp; Secret Key in Marketing &amp; Integration &rarr; Courier Settings to view live balances, payments, and return requests.
            </p>
            <Link href="/admin/marketing">
              <Button size="sm" className="mt-2">Configure Steadfast API</Button>
            </Link>
          </CardContent>
        </Card>
      ) : (
        <>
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

          {/* Account Switcher & Feature Tabs */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                  <TabsList className={`w-full sm:w-auto grid ${isWarehouseManager ? 'grid-cols-2' : 'grid-cols-3'} sm:inline-flex`}>
                    <TabsTrigger value="returns" className="text-xs gap-1.5">
                      <RotateCcw className="h-3.5 w-3.5" /> Return Requests
                    </TabsTrigger>
                    <TabsTrigger value="payments" className="text-xs gap-1.5">
                      <Receipt className="h-3.5 w-3.5" /> Payments
                    </TabsTrigger>
                    {!isWarehouseManager && (
                      <TabsTrigger value="webhook" className="text-xs gap-1.5">
                        <Webhook className="h-3.5 w-3.5" /> Webhook Sync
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
                        <div className="overflow-x-auto">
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
                        <div className="overflow-x-auto">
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
                      )}
                    </CardContent>
                  </Card>
                </TabsContent>

                {/* 3. Webhook Auto-Sync Tab */}
                <TabsContent value="webhook" className="space-y-4 mt-0">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base flex items-center gap-2">
                        <Webhook className="h-4 w-4 text-primary" /> Real-Time Steadfast Webhook Auto-Sync
                      </CardTitle>
                      <CardDescription className="text-xs">
                        Automatically update order statuses (Delivered, Cancelled, Hold) the moment Steadfast updates a parcel — no manual Sync click required.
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
                        <p className="font-bold text-foreground">Setup Steps in Steadfast Dashboard:</p>
                        <ol className="list-decimal list-inside space-y-1">
                          <li>Open your Steadfast Merchant Dashboard &rarr; <strong>API</strong> &rarr; click <strong>Set up webhook</strong>.</li>
                          <li>Paste the <strong>Webhook Endpoint URL</strong> above into the Callback URL field.</li>
                          <li>Paste the <strong>Bearer Token</strong> above into the Auth Token field and save. (Repeat for each Steadfast business/warehouse.)</li>
                        </ol>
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
