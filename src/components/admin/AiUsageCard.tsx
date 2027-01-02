'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Sparkles, RefreshCw, AlertTriangle, Loader2, Save, RotateCcw, ShieldCheck } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import Swal from 'sweetalert2';

interface AiUsageData {
  usage: number;
  usageDaily: number;
  usageMonthly: number;
  totalRequests: number;
  totalTokens: number;
  limit: number | null;
  limitRemaining: number | null;
  limitReached: boolean;
  lastUsedAt: string | null;
  masterKeyInfo: {
    label: string;
    usage: number;
    limit: number | null;
    remaining: number | null;
  } | null;
  fetchedAt: string;
}

const fmtUsd = (n: number) => `$${Number(n || 0).toFixed(n > 0 && n < 0.01 ? 4 : 3)}`;

export function AiUsageCard({ className = '' }: { className?: string }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<AiUsageData | null>(null);
  const [limitInput, setLimitInput] = useState('');

  const loadUsage = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/ai-usage', { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json?.message || `HTTP ${res.status}`);
        setData(null);
      } else if (json?.ok && json?.data) {
        setConfigured(Boolean(json.configured));
        setData(json.data);
        setLimitInput(json.data.limit !== null ? String(json.data.limit) : '0');
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load AI usage');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsage();
  }, [loadUsage]);

  const handleSaveLimit = async () => {
    const val = Number(limitInput);
    if (!Number.isFinite(val) || val < 0) {
      toast.error('Please enter a valid USD limit (0 = Unlimited)');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/admin/ai-usage', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ creditLimitUsd: val }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        toast.error(json?.message || 'Failed to save AI limit');
      } else {
        toast.success(val > 0 ? `Project AI limit set to $${val.toFixed(2)}` : 'Project AI limit set to Unlimited');
        await loadUsage();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleResetUsage = async () => {
    const confirm = await Swal.fire({
      title: 'Reset Project AI Usage?',
      text: 'This will reset this project’s tracked AI cost & token counters to $0.000.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Yes, Reset',
      cancelButtonText: 'Cancel',
    });
    if (!confirm.isConfirmed) return;

    setSaving(true);
    try {
      const res = await fetch('/api/admin/ai-usage', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resetUsage: true }),
      });
      if (res.ok) {
        toast.success('Project AI usage reset to $0.000');
        await loadUsage();
      } else {
        toast.error('Failed to reset AI usage');
      }
    } finally {
      setSaving(false);
    }
  };

  const limit = data?.limit ?? null;
  const used = data?.usage ?? 0;
  const remaining = data?.limitRemaining ?? (limit !== null ? Math.max(0, limit - used) : null);
  const pct = limit && limit > 0 ? Math.min(100, (used / limit) * 100) : 0;
  const isLow = Boolean(data?.limitReached) || (limit !== null && pct >= 85);

  return (
    <Card className={`border-2 border-primary/15 bg-card shadow-none overflow-hidden rounded-3xl ${className}`}>
      <CardHeader className="bg-primary/5 border-b border-border flex flex-row flex-wrap items-center justify-between gap-3 py-4">
        <div className="space-y-0.5">
          <CardTitle className="flex items-center gap-2 text-base font-bold text-foreground">
            <Sparkles className="h-4 w-4 text-primary" />
            Project AI Usage &amp; Credit Limit (Super Admin Only)
            {data?.limitReached ? (
              <span className="ml-1 rounded-full bg-destructive/15 px-2.5 py-0.5 text-[11px] font-semibold text-destructive">
                Limit Reached — AI Paused
              </span>
            ) : (
              <span className="ml-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                {limit !== null ? 'Hard Limit Active' : 'Unlimited'}
              </span>
            )}
          </CardTitle>
          <CardDescription className="text-xs text-muted-foreground">
            Per-project AI cost tracking &amp; enforcement (works with a single shared unlimited OpenRouter API key)
          </CardDescription>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={loadUsage}
          disabled={loading}
          className="h-8 gap-1.5 text-xs"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </CardHeader>

      <CardContent className="p-6 space-y-5">
        {loading && !data ? (
          <div className="flex items-center justify-center py-6 text-muted-foreground gap-2 text-sm">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            Loading live project AI usage...
          </div>
        ) : error ? (
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 text-xs text-destructive flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : data ? (
          <>
            {!configured && (
              <div className="rounded-xl border border-dashed border-border bg-muted/20 p-3 text-xs text-muted-foreground">
                OpenRouter API Key এখনো সেট করা হয়নি। উপরে আপনার মাস্টার OpenRouter API Key বসিয়ে Save করুন।
              </div>
            )}

            <div className="space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-extrabold tracking-tight text-foreground">
                    {fmtUsd(used)}
                  </span>
                  <span className="text-xs font-medium text-muted-foreground">
                    / {limit !== null ? `${fmtUsd(limit)} project limit` : 'No project limit'}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs font-semibold">
                  {limit !== null && (
                    <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-primary">
                      {pct.toFixed(1)}% Used
                    </span>
                  )}
                  {remaining !== null && (
                    <span
                      className={`rounded-full px-2.5 py-0.5 ${
                        isLow
                          ? 'bg-destructive/10 text-destructive'
                          : 'bg-muted text-foreground'
                      }`}
                    >
                      {fmtUsd(remaining)} Remaining
                    </span>
                  )}
                </div>
              </div>

              {limit !== null && (
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      isLow ? 'bg-destructive' : 'bg-primary'
                    }`}
                    style={{ width: `${Math.max(pct, used > 0 ? 1.5 : 0)}%` }}
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <p className="text-[11px] font-medium text-muted-foreground">Today</p>
                <p className="mt-0.5 text-base font-bold text-foreground">{fmtUsd(data.usageDaily)}</p>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <p className="text-[11px] font-medium text-muted-foreground">This Month</p>
                <p className="mt-0.5 text-base font-bold text-foreground">{fmtUsd(data.usageMonthly)}</p>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <p className="text-[11px] font-medium text-muted-foreground">AI Replies</p>
                <p className="mt-0.5 text-base font-bold text-foreground">
                  {data.totalRequests.toLocaleString()}
                </p>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <p className="text-[11px] font-medium text-muted-foreground">Remaining</p>
                <p className={`mt-0.5 text-base font-bold ${isLow ? 'text-destructive' : 'text-primary'}`}>
                  {remaining !== null ? fmtUsd(remaining) : 'Unlimited'}
                </p>
              </div>
            </div>

            {/* Super Admin Per-Project Limit Control */}
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 rounded-2xl border border-border bg-muted/20 p-4">
              <div className="space-y-1.5 flex-1">
                <label htmlFor="project-ai-limit-usd" className="text-xs font-bold text-foreground block">
                  Set Project AI Credit Limit (USD) — <span className="font-normal text-muted-foreground">0 = Unlimited</span>
                </label>
                <input
                  id="project-ai-limit-usd"
                  type="number"
                  min="0"
                  step="0.1"
                  value={limitInput}
                  onChange={(e) => setLimitInput(e.target.value)}
                  placeholder="e.g. 1.00"
                  className="h-10 w-full sm:max-w-xs rounded-xl border border-border bg-background px-3.5 text-sm text-foreground"
                />
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleSaveLimit}
                  disabled={saving}
                  className="h-10 gap-1.5"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save Limit
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleResetUsage}
                  disabled={saving}
                  className="h-10 gap-1.5"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Usage
                </Button>
              </div>
            </div>

            {data.masterKeyInfo && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground pt-1 border-t border-border">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                  Shared Master Key ({data.masterKeyInfo.label}) Total Used: <strong className="text-foreground">{fmtUsd(data.masterKeyInfo.usage)}</strong>
                </span>
                <span>
                  Master Key Limit:{' '}
                  <strong className="text-foreground">
                    {data.masterKeyInfo.limit !== null ? fmtUsd(data.masterKeyInfo.limit) : 'Unlimited'}
                  </strong>
                </span>
              </div>
            )}
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}

export default AiUsageCard;
