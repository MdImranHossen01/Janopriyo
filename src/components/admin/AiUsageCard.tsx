'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Sparkles, RefreshCw, AlertTriangle, Loader2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

interface AiUsageData {
  label: string;
  usage: number;
  usageDaily: number;
  usageWeekly: number;
  usageMonthly: number;
  limit: number | null;
  limitRemaining: number | null;
  isFreeTier: boolean;
  fetchedAt: string;
}

const fmtUsd = (n: number) => `$${Number(n || 0).toFixed(n > 0 && n < 0.01 ? 4 : 3)}`;

export function AiUsageCard({ className = '' }: { className?: string }) {
  const [loading, setLoading] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<AiUsageData | null>(null);

  const loadUsage = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/ai-usage', { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json?.message || `HTTP ${res.status}`);
        setData(null);
      } else if (json?.configured === false) {
        setConfigured(false);
        setData(null);
      } else if (json?.ok && json?.data) {
        setConfigured(true);
        setData(json.data);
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

  const limit = data?.limit ?? null;
  const used = data?.usage ?? 0;
  const remaining = data?.limitRemaining ?? (limit !== null ? Math.max(0, limit - used) : null);
  const pct = limit && limit > 0 ? Math.min(100, (used / limit) * 100) : 0;
  const isLow = limit !== null && pct >= 85;

  return (
    <Card className={`border-2 border-primary/15 bg-card shadow-none overflow-hidden rounded-3xl ${className}`}>
      <CardHeader className="bg-primary/5 border-b border-border flex flex-row items-center justify-between gap-3 py-4">
        <div className="space-y-0.5">
          <CardTitle className="flex items-center gap-2 text-base font-bold text-foreground">
            <Sparkles className="h-4 w-4 text-primary" />
            AI Usage &amp; Credit Limits (Super Admin Only)
            {data && (
              <span className="ml-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                {data.isFreeTier ? 'Free Tier' : 'Paid Credit'}
              </span>
            )}
          </CardTitle>
          <CardDescription className="text-xs text-muted-foreground">
            {data?.label ? `OpenRouter Key: ${data.label}` : 'Live OpenRouter AI token & credit metering'}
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

      <CardContent className="p-6 space-y-4">
        {loading && !data ? (
          <div className="flex items-center justify-center py-6 text-muted-foreground gap-2 text-sm">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            Loading live AI usage...
          </div>
        ) : !configured ? (
          <div className="rounded-xl border border-dashed border-border bg-muted/20 p-4 text-xs text-muted-foreground">
            OpenRouter API Key এখনো সেট করা হয়নি। উপরে OpenRouter API Key দিয়ে Save করলে এখানে লাইভ AI ক্রেডিট ও খরচ দেখা যাবে।
          </div>
        ) : error ? (
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 text-xs text-destructive flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : data ? (
          <>
            <div className="space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-extrabold tracking-tight text-foreground">
                    {fmtUsd(used)}
                  </span>
                  <span className="text-xs font-medium text-muted-foreground">
                    / {limit !== null ? `${fmtUsd(limit)} limit` : 'No key limit'}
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
                <p className="text-[11px] font-medium text-muted-foreground">This Week</p>
                <p className="mt-0.5 text-base font-bold text-foreground">{fmtUsd(data.usageWeekly)}</p>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <p className="text-[11px] font-medium text-muted-foreground">This Month</p>
                <p className="mt-0.5 text-base font-bold text-foreground">{fmtUsd(data.usageMonthly)}</p>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <p className="text-[11px] font-medium text-muted-foreground">Remaining</p>
                <p className={`mt-0.5 text-base font-bold ${isLow ? 'text-destructive' : 'text-primary'}`}>
                  {remaining !== null ? fmtUsd(remaining) : 'Unlimited'}
                </p>
              </div>
            </div>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}

export default AiUsageCard;
