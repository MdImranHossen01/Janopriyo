'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Loader2,
  Search,
  Eye,
  ShieldAlert,
  RefreshCw,
  Activity,
  LogIn,
  Trash2,
  Clock,
  Download,
  Monitor,
  Globe,
  Filter,
} from 'lucide-react';
import { toast } from 'sonner';
import { format, formatDistanceToNow } from 'date-fns';
import { Pagination } from '@/components/ui/pagination';

const ITEMS_PER_PAGE = 25;

interface ActivityChangeItem {
  field: string;
  label: string;
  from: unknown;
  to: unknown;
}

interface ActivityLogItem {
  _id: string;
  userName?: string;
  userEmail?: string;
  role?: string;
  action: string;
  resource: string;
  resourceId?: string;
  summary?: string;
  method?: string;
  changes?: ActivityChangeItem[];
  details?: Record<string, unknown>;
  ip?: string;
  userAgent?: string;
  device?: string;
  success: boolean;
  errorMessage?: string;
  createdAt: string;
}

function formatChangeVal(val: unknown): string {
  if (val === undefined || val === null || val === '') return 'Empty';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (typeof val === 'number') return String(val);
  if (typeof val === 'string') return val.length > 80 ? `${val.slice(0, 77)}...` : val;
  try {
    const s = JSON.stringify(val);
    return s.length > 80 ? `${s.slice(0, 77)}...` : s;
  } catch {
    return String(val);
  }
}

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  manager: 'Manager',
  moderator: 'Moderator',
  store_manager: 'Store Manager',
  warehouse_manager: 'Store Manager',
};

function getActionBadgeClass(action: string): string {
  const upper = (action || '').toUpperCase();
  if (upper.startsWith('DELETE') || upper.startsWith('CANCEL')) {
    return 'bg-destructive/10 text-destructive border-destructive/25';
  }
  if (upper === 'LOGIN' || upper === 'LOGOUT') {
    return 'bg-secondary text-secondary-foreground border-border';
  }
  if (upper.startsWith('CREATE') || upper.includes('BOOK_COURIER') || upper.includes('APPROVE')) {
    return 'bg-primary/10 text-primary border-primary/25';
  }
  return 'bg-muted text-foreground border-border';
}

export default function AdminActivityLogsPage() {
  const [logs, setLogs] = useState<ActivityLogItem[]>([]);
  const [stats, setStats] = useState({
    total: 0,
    todayCount: 0,
    authCount: 0,
    deleteCount: 0,
    resources: [] as string[],
  });
  const [pagination, setPagination] = useState({
    total: 0,
    page: 1,
    limit: ITEMS_PER_PAGE,
    totalPages: 1,
  });

  const [loading, setLoading] = useState(true);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [resourceFilter, setResourceFilter] = useState('all');
  const [actionFilter, setActionFilter] = useState('all');
  const [datePreset, setDatePreset] = useState<'all' | 'today' | '7d' | '30d'>('all');
  const [dateRange, setDateRange] = useState({ from: '', to: '' });
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedLog, setSelectedLog] = useState<ActivityLogItem | null>(null);
  const [showMobileFilters, setShowMobileFilters] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  // Debounce search input (400ms)
  useEffect(() => {
    if (searchInput === debouncedSearch) return;
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setCurrentPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [searchInput, debouncedSearch]);

  const applyDatePreset = (preset: 'all' | 'today' | '7d' | '30d') => {
    setDatePreset(preset);
    const today = new Date();
    const toIso = (d: Date) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };
    if (preset === 'all') {
      setDateRange({ from: '', to: '' });
    } else if (preset === 'today') {
      const s = toIso(today);
      setDateRange({ from: s, to: s });
    } else if (preset === '7d') {
      const start = new Date(today);
      start.setDate(start.getDate() - 6);
      setDateRange({ from: toIso(start), to: toIso(today) });
    } else {
      const start = new Date(today);
      start.setDate(start.getDate() - 29);
      setDateRange({ from: toIso(start), to: toIso(today) });
    }
    setCurrentPage(1);
  };

  const fetchLogs = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(currentPage),
        limit: String(ITEMS_PER_PAGE),
      });
      if (debouncedSearch) params.set('search', debouncedSearch);
      if (roleFilter !== 'all') params.set('role', roleFilter);
      if (resourceFilter !== 'all') params.set('resource', resourceFilter);
      if (actionFilter !== 'all') params.set('action', actionFilter);
      if (dateRange.from) params.set('from', dateRange.from);
      if (dateRange.to) params.set('to', dateRange.to);

      const res = await fetch(`/api/admin/activity-logs?${params.toString()}`, {
        signal: controller.signal,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || 'Failed to load activity logs');
        return;
      }
      const data = await res.json();
      setLogs(Array.isArray(data.logs) ? data.logs : []);
      if (data.stats) setStats(data.stats);
      if (data.pagination) setPagination(data.pagination);
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      toast.error('Network error loading activity logs');
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  }, [currentPage, debouncedSearch, roleFilter, resourceFilter, actionFilter, dateRange.from, dateRange.to]);

  useEffect(() => {
    fetchLogs();
    return () => abortRef.current?.abort();
  }, [fetchLogs]);

  const handleExportCsv = () => {
    if (logs.length === 0) {
      toast.error('No logs to export');
      return;
    }
    const headers = ['Timestamp', 'User', 'Email', 'Role', 'Action', 'Module', 'Summary', 'Resource ID', 'Device', 'IP'];
    const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = logs.map((l) => [
      format(new Date(l.createdAt), 'yyyy-MM-dd HH:mm:ss'),
      l.userName || '',
      l.userEmail || '',
      ROLE_LABELS[l.role || ''] || l.role || '',
      l.action,
      l.resource,
      l.summary || '',
      l.resourceId || '',
      l.device || '',
      l.ip || '',
    ]);
    const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `activity-logs-page-${currentPage}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight flex items-center gap-2 text-foreground">
            <Activity className="h-5 w-5 sm:h-6 sm:w-6 text-primary shrink-0" />
            Staff Activity Logs
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground">
            Mother Shop real-time audit trail for Super Admin, Admin, Manager, Moderator &amp; Store Manager (auto-retained 90 days)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            disabled={logs.length === 0}
            className="h-9 text-xs gap-1.5"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fetchLogs()}
            disabled={loading}
            className="h-9 text-xs gap-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="border-border">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Matching Events</p>
              <p className="text-2xl font-black text-foreground mt-0.5">{stats.total}</p>
            </div>
            <div className="h-9 w-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
              <Activity className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>
        <Card className="border-border">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Today&apos;s Activity</p>
              <p className="text-2xl font-black text-foreground mt-0.5">{stats.todayCount}</p>
            </div>
            <div className="h-9 w-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
              <Clock className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>
        <Card className="border-border">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Logins / Logouts</p>
              <p className="text-2xl font-black text-foreground mt-0.5">{stats.authCount}</p>
            </div>
            <div className="h-9 w-9 rounded-lg bg-secondary text-secondary-foreground flex items-center justify-center">
              <LogIn className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>
        <Card className="border-border">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Deletions / Cancels</p>
              <p className="text-2xl font-black text-destructive mt-0.5">{stats.deleteCount}</p>
            </div>
            <div className="h-9 w-9 rounded-lg bg-destructive/10 text-destructive flex items-center justify-center">
              <Trash2 className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card className="border-border">
        <CardContent className="p-3 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by staff name, email, order ID, action, IP..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="pl-9 h-9 text-xs sm:text-sm"
              />
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="md:hidden h-9 text-xs gap-1.5"
              onClick={() => setShowMobileFilters((v) => !v)}
            >
              <Filter className="h-3.5 w-3.5" />
              Filters
            </Button>

            {/* Quick Date Presets */}
            <div className="hidden md:flex items-center gap-1 bg-muted/50 p-1 rounded-lg border border-border">
              {(['all', 'today', '7d', '30d'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => applyDatePreset(p)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                    datePreset === p
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {p === 'all' ? 'All Time' : p === 'today' ? 'Today' : p === '7d' ? '7 Days' : '30 Days'}
                </button>
              ))}
            </div>
          </div>

          <div className={`${showMobileFilters ? 'grid' : 'hidden'} md:grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-1`}>
            <select
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="h-9 rounded-md border border-input bg-background px-3 text-xs text-foreground outline-none focus:border-primary"
            >
              <option value="all">All Staff Roles</option>
              <option value="super_admin">Super Admin</option>
              <option value="admin">Admin</option>
              <option value="manager">Manager</option>
              <option value="moderator">Moderator</option>
              <option value="store_manager">Store Manager</option>
            </select>

            <select
              value={resourceFilter}
              onChange={(e) => {
                setResourceFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="h-9 rounded-md border border-input bg-background px-3 text-xs text-foreground outline-none focus:border-primary"
            >
              <option value="all">All Modules</option>
              {stats.resources.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>

            <select
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="h-9 rounded-md border border-input bg-background px-3 text-xs text-foreground outline-none focus:border-primary"
            >
              <option value="all">All Actions</option>
              <option value="AUTH">Login / Logout</option>
              <option value="CREATE">Created</option>
              <option value="UPDATE">Updated / Status</option>
              <option value="DELETE">Deleted / Cancelled</option>
              <option value="COURIER">Courier / Webhook</option>
            </select>

            <Input
              type="date"
              value={dateRange.from}
              onChange={(e) => {
                setDatePreset('all');
                setDateRange((prev) => ({ ...prev, from: e.target.value }));
                setCurrentPage(1);
              }}
              className="h-9 text-xs"
              aria-label="From date"
            />
            <Input
              type="date"
              value={dateRange.to}
              onChange={(e) => {
                setDatePreset('all');
                setDateRange((prev) => ({ ...prev, to: e.target.value }));
                setCurrentPage(1);
              }}
              className="h-9 text-xs"
              aria-label="To date"
            />
          </div>
        </CardContent>
      </Card>

      {/* Logs List (Desktop Table + Mobile Cards) */}
      <Card className="border-border overflow-hidden">
        <CardContent className="p-0">
          {loading ? (
            <div className="flex justify-center py-20">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : logs.length === 0 ? (
            <div className="text-center py-20 text-muted-foreground px-4">
              <ShieldAlert className="h-12 w-12 mx-auto mb-3 opacity-40" />
              <p className="font-semibold text-foreground">No activity logs found</p>
              <p className="text-xs mt-1">Try adjusting your filters or date range.</p>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/30">
                      <TableHead className="w-[165px]">Time</TableHead>
                      <TableHead>Staff Member</TableHead>
                      <TableHead>Action &amp; Module</TableHead>
                      <TableHead>Activity Summary</TableHead>
                      <TableHead>Device / IP</TableHead>
                      <TableHead className="text-right w-[70px]">Details</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {logs.map((log) => (
                      <TableRow key={log._id} className="hover:bg-muted/20">
                        <TableCell className="align-top">
                          <div className="text-xs font-semibold text-foreground">
                            {format(new Date(log.createdAt), 'dd MMM, hh:mm a')}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {formatDistanceToNow(new Date(log.createdAt), { addSuffix: true })}
                          </div>
                        </TableCell>
                        <TableCell className="align-top">
                          <div className="flex items-center gap-2">
                            <div className="h-7 w-7 rounded-full bg-primary/10 text-primary font-bold text-[11px] flex items-center justify-center shrink-0">
                              {(log.userName || log.userEmail || 'ST').slice(0, 2).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-foreground truncate max-w-[180px]">
                                {log.userName || log.userEmail || 'Staff'}
                              </div>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <Badge variant="secondary" className="text-[10px] h-4 px-1.5 font-semibold">
                                  {ROLE_LABELS[log.role || ''] || log.role || 'Staff'}
                                </Badge>
                              </div>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="align-top">
                          <div className="flex flex-col items-start gap-1">
                            <Badge variant="outline" className={`text-[10px] font-bold ${getActionBadgeClass(log.action)}`}>
                              {log.action}
                            </Badge>
                            <span className="text-[11px] text-muted-foreground font-medium">{log.resource}</span>
                          </div>
                        </TableCell>
                        <TableCell className="align-top max-w-[380px] whitespace-normal break-words">
                          <p className="text-xs text-foreground font-medium leading-snug break-words">
                            {log.summary || `${log.action} on ${log.resource}${log.resourceId ? ` (${log.resourceId})` : ''}`}
                          </p>
                          {Array.isArray(log.changes) && log.changes.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1.5">
                              {log.changes.slice(0, 3).map((ch, idx) => (
                                <span
                                  key={`${ch.field}-${idx}`}
                                  className="inline-flex flex-wrap items-center gap-1 rounded-md border border-border bg-muted/40 px-1.5 py-0.5 text-[10px] max-w-full break-all"
                                >
                                  <span className="font-semibold text-muted-foreground">{ch.label}:</span>
                                  <span className="line-through text-muted-foreground">{formatChangeVal(ch.from)}</span>
                                  <span className="text-muted-foreground">→</span>
                                  <span className="font-bold text-primary">{formatChangeVal(ch.to)}</span>
                                </span>
                              ))}
                              {log.changes.length > 3 && (
                                <span className="text-[10px] text-muted-foreground self-center">
                                  +{log.changes.length - 3} more
                                </span>
                              )}
                            </div>
                          )}
                          {log.resourceId && (
                            <span className="text-[10px] font-mono text-muted-foreground block mt-1 break-all">ID: {log.resourceId}</span>
                          )}
                        </TableCell>
                        <TableCell className="align-top">
                          <div className="text-[11px] text-foreground flex items-center gap-1">
                            <Monitor className="h-3 w-3 text-muted-foreground shrink-0" />
                            <span>{log.device || 'Unknown'}</span>
                          </div>
                          <div className="text-[10px] font-mono text-muted-foreground mt-0.5">
                            {log.ip || '—'}
                          </div>
                        </TableCell>
                        <TableCell className="text-right align-top">
                          <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => setSelectedLog(log)}>
                            <Eye className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden divide-y divide-border">
                {logs.map((log) => (
                  <div key={log._id} className="p-3.5 space-y-2.5 bg-background">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="h-8 w-8 rounded-full bg-primary/10 text-primary font-bold text-xs flex items-center justify-center shrink-0">
                          {(log.userName || log.userEmail || 'ST').slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-foreground truncate">
                            {log.userName || log.userEmail || 'Staff'}
                          </p>
                          <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                            <span className="font-semibold text-primary">
                              {ROLE_LABELS[log.role || ''] || log.role}
                            </span>
                            <span>•</span>
                            <span>{formatDistanceToNow(new Date(log.createdAt), { addSuffix: true })}</span>
                          </div>
                        </div>
                      </div>
                      <Button size="sm" variant="outline" className="h-7 px-2 text-[11px] shrink-0 gap-1" onClick={() => setSelectedLog(log)}>
                        <Eye className="h-3 w-3" />
                        View
                      </Button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline" className={`text-[10px] font-bold ${getActionBadgeClass(log.action)}`}>
                        {log.action}
                      </Badge>
                      <Badge variant="secondary" className="text-[10px]">
                        {log.resource}
                      </Badge>
                    </div>

                    <p className="text-xs text-foreground font-medium leading-snug">
                      {log.summary || `${log.action} on ${log.resource}`}
                    </p>

                    {Array.isArray(log.changes) && log.changes.length > 0 && (
                      <div className="space-y-1 rounded-lg border border-border bg-muted/30 p-2">
                        {log.changes.slice(0, 3).map((ch, idx) => (
                          <div key={`${ch.field}-${idx}`} className="flex flex-wrap items-center gap-1 text-[11px]">
                            <span className="font-semibold text-muted-foreground">{ch.label}:</span>
                            <span className="line-through text-muted-foreground">{formatChangeVal(ch.from)}</span>
                            <span className="text-muted-foreground">→</span>
                            <span className="font-bold text-primary">{formatChangeVal(ch.to)}</span>
                          </div>
                        ))}
                        {log.changes.length > 3 && (
                          <p className="text-[10px] text-muted-foreground">+{log.changes.length - 3} more change(s) — tap View</p>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px] text-muted-foreground border-t border-border/60">
                      <span className="flex items-center gap-1">
                        <Monitor className="h-3 w-3" /> {log.device || 'Unknown'}
                      </span>
                      <span className="flex items-center gap-1 font-mono">
                        <Globe className="h-3 w-3" /> {log.ip || '—'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>

        {!loading && pagination.totalPages > 1 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-2 p-4 border-t border-border">
            <p className="text-xs text-muted-foreground">
              Showing {(pagination.page - 1) * pagination.limit + 1}–
              {Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total} events
            </p>
            <Pagination
              currentPage={currentPage}
              totalPages={pagination.totalPages}
              onPageChange={setCurrentPage}
            />
          </div>
        )}
      </Card>

      {/* Details Dialog */}
      <Dialog open={selectedLog !== null} onOpenChange={(open) => !open && setSelectedLog(null)}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Activity className="h-4 w-4 text-primary" />
              Activity Log Details
            </DialogTitle>
          </DialogHeader>
          {selectedLog && (
            <div className="space-y-4 text-sm">
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <p className="text-xs text-muted-foreground">Summary</p>
                <p className="font-semibold text-foreground mt-0.5">
                  {selectedLog.summary || `${selectedLog.action} on ${selectedLog.resource}`}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 border-b border-border pb-3">
                <div>
                  <span className="text-xs text-muted-foreground">Staff Member</span>
                  <p className="font-semibold text-foreground">{selectedLog.userName || '—'}</p>
                  <p className="text-xs text-muted-foreground break-all">{selectedLog.userEmail || '—'}</p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground">Role &amp; Time</span>
                  <p className="font-semibold text-primary">
                    {ROLE_LABELS[selectedLog.role || ''] || selectedLog.role || '—'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {format(new Date(selectedLog.createdAt), 'dd MMM yyyy, hh:mm:ss a')}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 border-b border-border pb-3">
                <div>
                  <span className="text-xs text-muted-foreground">Action</span>
                  <p className="font-bold text-xs mt-0.5">{selectedLog.action}</p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground">Module</span>
                  <p className="font-semibold text-xs mt-0.5">{selectedLog.resource}</p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground">Resource ID</span>
                  <p className="font-mono text-[11px] break-all mt-0.5">{selectedLog.resourceId || '—'}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="text-xs text-muted-foreground">Device</span>
                  <p className="text-xs font-medium">{selectedLog.device || 'Unknown'}</p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground">IP Address</span>
                  <p className="font-mono text-xs">{selectedLog.ip || '—'}</p>
                </div>
              </div>

              {Array.isArray(selectedLog.changes) && selectedLog.changes.length > 0 && (
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-foreground">
                    Changes Made ({selectedLog.changes.length})
                  </span>
                  <div className="rounded-lg border border-border overflow-hidden">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/50 border-b border-border">
                        <tr>
                          <th className="text-left px-3 py-2 font-semibold text-muted-foreground">Field</th>
                          <th className="text-left px-3 py-2 font-semibold text-muted-foreground">Before (From)</th>
                          <th className="text-left px-3 py-2 font-semibold text-muted-foreground">After (To)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {selectedLog.changes.map((ch, idx) => (
                          <tr key={`${ch.field}-${idx}`}>
                            <td className="px-3 py-2 font-semibold text-foreground align-top">{ch.label}</td>
                            <td className="px-3 py-2 text-muted-foreground line-through break-words align-top">
                              {formatChangeVal(ch.from)}
                            </td>
                            <td className="px-3 py-2 font-bold text-primary break-words align-top">
                              {formatChangeVal(ch.to)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {selectedLog.userAgent && (
                <div>
                  <span className="text-xs text-muted-foreground">Full User Agent</span>
                  <p className="font-mono text-[11px] bg-muted p-2 rounded break-all mt-1">{selectedLog.userAgent}</p>
                </div>
              )}

              {selectedLog.details && Object.keys(selectedLog.details).length > 0 && (
                <details className="rounded-lg border border-border bg-muted/20 p-2.5">
                  <summary className="text-xs font-medium text-muted-foreground cursor-pointer select-none">
                    View Raw Metadata (JSON)
                  </summary>
                  <pre className="text-xs bg-muted p-3 rounded font-mono overflow-auto max-h-56 mt-2">
                    {JSON.stringify(selectedLog.details, null, 2)}
                  </pre>
                </details>
              )}

              {selectedLog.errorMessage && (
                <div className="rounded-lg border border-destructive/25 bg-destructive/10 p-3 text-destructive">
                  <p className="font-bold text-xs">Error Message:</p>
                  <p className="font-mono text-xs mt-0.5">{selectedLog.errorMessage}</p>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
