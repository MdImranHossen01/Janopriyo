/* eslint-disable @typescript-eslint/no-explicit-any */
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  PhoneCall,
  Smartphone,
  Copy,
  Check,
  RefreshCw,
  Clock,
  X,
  Loader2,
  PhoneOutgoing,
  PhoneIncoming,
  PhoneOff,
  AlertTriangle,
  Volume2,
  VolumeX,
  PhoneMissed,
  CheckCircle2,
  Download,
  MessageSquareText,
  Send,
  ExternalLink,
  Cpu,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';

export interface CallLogItem {
  _id: string;
  adminName: string;
  adminEmail: string;
  adminPhone?: string;
  customerPhone: string;
  customerName?: string;
  direction: 'outbound' | 'inbound';
  status: 'initiated' | 'ringing' | 'answered' | 'missed' | 'rejected' | 'no_answer' | 'failed';
  durationSeconds: number;
  note?: string;
  createdAt: string;
}

export function formatCallDuration(seconds?: number): string {
  const s = Math.max(0, Math.round(Number(seconds || 0)));
  if (s === 0) return '0s';
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m === 0) return `${rem}s`;
  return `${m}m ${rem}s`;
}

function CallStatusBadge({ status }: { status: CallLogItem['status'] }) {
  if (status === 'answered') {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-primary/15 text-primary px-1.5 py-0.5 text-[9px] font-bold">
        <CheckCircle2 className="h-2.5 w-2.5" /> Answered
      </span>
    );
  }
  if (status === 'missed' || status === 'rejected' || status === 'no_answer' || status === 'failed') {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-destructive/15 text-destructive px-1.5 py-0.5 text-[9px] font-bold capitalize">
        <PhoneMissed className="h-2.5 w-2.5" /> {status.replace('_', ' ')}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 rounded-full bg-muted text-muted-foreground px-1.5 py-0.5 text-[9px] font-bold capitalize">
      <PhoneOutgoing className="h-2.5 w-2.5" /> {status}
    </span>
  );
}

export function ClickToCallButton({
  phone,
  customerName,
  conversationId,
  orderId,
  label,
  className = '',
  onTriggered,
}: {
  phone?: string;
  customerName?: string;
  conversationId?: string;
  orderId?: string;
  label?: string;
  className?: string;
  onTriggered?: (call: CallLogItem) => void;
}) {
  const [calling, setCalling] = useState(false);
  const cleanDigits = String(phone || '').replace(/\D/g, '');
  if (cleanDigits.length < 7) return null;

  const handleCall = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (calling) return;
    setCalling(true);
    try {
      const res = await fetch('/api/calls/trigger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone,
          customerName,
          conversationId,
          orderId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Call trigger failed');

      if (data.call && onTriggered) {
        onTriggered(data.call);
      }

      if (data.deviceOnline) {
        toast.success(`Dialing ${phone} on your Android phone...`);
      } else {
        toast.info(`Call signal sent to your Android phone! (Make sure Janopriyo Call Companion is running in background)`);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Could not trigger call');
    } finally {
      setCalling(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleCall}
      disabled={calling}
      title={`Call ${phone} via your paired Android phone`}
      className={`inline-flex items-center justify-center gap-1 rounded-md border border-primary/40 bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground transition-colors cursor-pointer disabled:opacity-50 ${
        label ? 'h-7 px-2 text-[11px] font-semibold' : 'h-6 w-6 p-0'
      } ${className}`}
    >
      {calling ? <Loader2 className="h-3 w-3 animate-spin" /> : <PhoneCall className="h-3 w-3" />}
      {label && <span>{label}</span>}
    </button>
  );
}

const DEFAULT_SMS_TEMPLATES = [
  {
    label: 'Order Confirmed',
    text: 'আসসালামু আলাইকুম! Janopriyo থেকে আপনার অর্ডারটি কনফার্ম করা হয়েছে। খুব শীঘ্রই ডেলিভারির জন্য পাঠানো হবে। ধন্যবাদ!',
  },
  {
    label: 'Shipped / Courier',
    text: 'আসসালামু আলাইকুম! আপনার অর্ডারটি কুরিয়ারে হস্তান্তর করা হয়েছে। শীঘ্রই ডেলিভারি ম্যান যোগাযোগ করবেন। ধন্যবাদ — Janopriyo',
  },
  {
    label: 'Delivered Thanks',
    text: 'আসসালামু আলাইকুম! আপনার অর্ডারটি সফলভাবে ডেলিভারি হয়েছে। Janopriyo-এর সাথে কেনাকাটার জন্য অসংখ্য ধন্যবাদ!',
  },
  {
    label: 'Review Request',
    text: 'আসসালামু আলাইকুম! আমাদের পণ্য ও সার্ভিস কেমন লাগল তা জানিয়ে https://www.janopriyo.com -এ একটি রিভিউ দিলে আমরা কৃতজ্ঞ থাকব। ধন্যবাদ — Janopriyo',
  },
];

export function ClickToSmsButton({
  phone,
  customerName,
  conversationId,
  orderId,
  className = '',
}: {
  phone?: string;
  customerName?: string;
  conversationId?: string;
  orderId?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const cleanDigits = String(phone || '').replace(/\D/g, '');
  if (cleanDigits.length < 7) return null;

  const handleSend = async () => {
    const text = message.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      const res = await fetch('/api/sms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone,
          customerName,
          conversationId,
          orderId,
          message: text,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to send SMS');
      if (data.deviceOnline) {
        toast.success(`Sending SIM SMS to ${phone} via your Android phone...`);
      } else {
        toast.info(`SMS queued! Open Janopriyo Call Companion on your Android phone to send it.`);
      }
      setMessage('');
      setOpen(false);
    } catch (err: any) {
      toast.error(err?.message || 'Could not send SMS');
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        title={`Send SIM SMS to ${phone}`}
        className={`inline-flex items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:border-primary hover:text-primary transition-colors cursor-pointer h-6 w-6 p-0 ${className}`}
      >
        <MessageSquareText className="h-3 w-3" />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-card text-card-foreground shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-border">
              <div className="min-w-0">
                <h3 className="text-sm font-bold flex items-center gap-1.5">
                  <MessageSquareText className="h-4 w-4 text-primary" /> Send SIM SMS
                </h3>
                <p className="text-[11px] text-muted-foreground truncate">
                  To: {customerName ? `${customerName} (${phone})` : phone}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 rounded-lg hover:bg-muted text-muted-foreground cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div className="space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Quick Templates</p>
                <div className="flex flex-wrap gap-1.5">
                  {DEFAULT_SMS_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.label}
                      type="button"
                      onClick={() => setMessage(tpl.text)}
                      className="rounded-full border border-border bg-muted/60 hover:bg-primary/10 hover:border-primary/40 hover:text-primary px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer"
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <textarea
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Type your SMS message or click a template above..."
                  className="w-full rounded-lg border border-input bg-background p-2.5 text-xs text-foreground outline-none focus:border-primary resize-none"
                />
                <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                  <span>Sends directly from your paired Android phone SIM</span>
                  <span>{message.length} chars</span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)} className="h-8 text-xs">
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={sending || !message.trim()}
                  onClick={handleSend}
                  className="h-8 text-xs gap-1.5 font-bold"
                >
                  {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  Send SMS
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function CustomerCallHistory({
  phone,
  refreshKey = 0,
}: {
  phone?: string;
  refreshKey?: number;
}) {
  const [calls, setCalls] = useState<CallLogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [noteInput, setNoteInput] = useState('');

  const fetchCalls = useCallback(async () => {
    const digits = String(phone || '').replace(/\D/g, '');
    if (digits.length < 7) {
      setCalls([]);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`/api/calls?phone=${encodeURIComponent(digits)}&limit=10`);
      if (res.ok) {
        const data = await res.json();
        setCalls(data.calls || []);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [phone]);

  useEffect(() => {
    fetchCalls();
  }, [fetchCalls, refreshKey]);

  const saveNote = async (id: string) => {
    try {
      const res = await fetch('/api/calls', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, note: noteInput }),
      });
      if (res.ok) {
        setCalls((prev) => prev.map((c) => (c._id === id ? { ...c, note: noteInput.trim() } : c)));
        toast.success('Call note saved');
      }
    } finally {
      setEditingId(null);
    }
  };

  if (!phone || String(phone).replace(/\D/g, '').length < 7) return null;

  return (
    <div className="space-y-2 border-t border-border pt-3">
      <div className="flex items-center justify-between">
        <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
          <PhoneCall className="h-3 w-3 text-primary" /> Call Logs ({calls.length})
        </p>
        <button
          type="button"
          onClick={fetchCalls}
          className="text-[10px] text-muted-foreground hover:text-primary inline-flex items-center gap-0.5 cursor-pointer"
          title="Refresh call logs"
        >
          <RefreshCw className={`h-2.5 w-2.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {calls.length === 0 ? (
        <p className="text-[11px] text-muted-foreground italic">No calls logged for this number yet.</p>
      ) : (
        <div className="space-y-1.5">
          {calls.map((c) => (
            <div key={c._id} className="rounded-lg border border-border bg-muted/30 p-2 text-[11px] space-y-1">
              <div className="flex items-center justify-between gap-1">
                <CallStatusBadge status={c.status} />
                <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-foreground">
                  <Clock className="h-2.5 w-2.5 text-primary" />
                  {formatCallDuration(c.durationSeconds)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                <span className="truncate font-medium text-foreground/85">
                  {c.direction === 'inbound' ? '↙ ' : '↗ '}
                  {c.adminName}
                  {c.adminPhone ? ` (${c.adminPhone})` : ''}
                </span>
                <span className="shrink-0">
                  {new Date(c.createdAt).toLocaleString([], {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
              {editingId === c._id ? (
                <div className="flex items-center gap-1 pt-0.5">
                  <Input
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') saveNote(c._id);
                      if (e.key === 'Escape') setEditingId(null);
                    }}
                    placeholder="Call summary note..."
                    className="h-6 text-[10px] px-1.5"
                    autoFocus
                  />
                  <Button type="button" size="sm" onClick={() => saveNote(c._id)} className="h-6 px-2 text-[10px]">
                    Save
                  </Button>
                </div>
              ) : (
                <div
                  onDoubleClick={() => {
                    setEditingId(c._id);
                    setNoteInput(c.note || '');
                  }}
                  title="Double-click to add/edit call note"
                  className="text-[10px] text-muted-foreground italic cursor-pointer hover:text-foreground truncate"
                >
                  {c.note || 'Double-click to add call note...'}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function PhoneCompanionButton() {
  const [open, setOpen] = useState(false);
  const [device, setDevice] = useState<any>(null);
  const [recentCalls, setRecentCalls] = useState<CallLogItem[]>([]);
  const [simInput, setSimInput] = useState('');
  const [quickPhone, setQuickPhone] = useState('');
  const [quickDialing, setQuickDialing] = useState(false);
  const [preferredSimSlot, setPreferredSimSlot] = useState<number>(0);
  const [autoStatusSms, setAutoStatusSms] = useState<boolean>(true);
  const [autoSpeaker, setAutoSpeaker] = useState<boolean>(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadDevice = useCallback(async (includeCalls = false) => {
    setLoading(true);
    try {
      const devRes = await fetch('/api/calls/device');
      if (devRes.ok) {
        const d = await devRes.json();
        setDevice(d);
        setSimInput(d.callDevicePhone || '');
        setPreferredSimSlot(Number(d.preferredSimSlot || 0));
        setAutoStatusSms(d.autoStatusSmsEnabled !== false);
        setAutoSpeaker(Boolean(d.autoSpeaker));
      }
      if (includeCalls) {
        const callsRes = await fetch('/api/calls?limit=25');
        if (callsRes.ok) {
          const c = await callsRes.json();
          setRecentCalls(c.calls || []);
        }
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDevice(false);
  }, [loadDevice]);

  useEffect(() => {
    if (open) loadDevice(true);
  }, [open, loadDevice]);

  const copyText = (key: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    toast.success('Copied!');
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const handleSaveSim = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/calls/device', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          callDevicePhone: simInput,
          preferredSimSlot,
          autoStatusSmsEnabled: autoStatusSms,
        }),
      });
      if (res.ok) {
        toast.success('Phone & SIM settings saved');
        loadDevice();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleQuickSimSlot = async (slot: number) => {
    setPreferredSimSlot(slot);
    try {
      const res = await fetch('/api/calls/device', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preferredSimSlot: slot }),
      });
      if (res.ok) {
        toast.success(slot === 0 ? 'SIM set to Auto/Default' : `Selected SIM ${slot} for calls & SMS`);
      }
    } catch {
      // ignore
    }
  };

  const handleToggleAutoSms = async (enabled: boolean) => {
    setAutoStatusSms(enabled);
    try {
      const res = await fetch('/api/calls/device', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ autoStatusSmsEnabled: enabled }),
      });
      if (res.ok) {
        toast.success(enabled ? 'Auto Status SIM SMS enabled' : 'Auto Status SIM SMS paused');
      }
    } catch {
      // ignore
    }
  };

  const handleToggleAutoSpeaker = async (enabled: boolean) => {
    setAutoSpeaker(enabled);
    try {
      const res = await fetch('/api/calls/device', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ autoSpeaker: enabled }),
      });
      if (res.ok) {
        toast.success(enabled ? 'Auto Loud Speaker ON for outgoing calls' : 'Auto Loud Speaker OFF');
      }
    } catch {
      // ignore
    }
  };

  const handleRegenerate = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/calls/device', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ regenerate: true }),
      });
      if (res.ok) {
        toast.success('New pairing token generated');
        loadDevice();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleQuickDial = async () => {
    const digits = quickPhone.replace(/\D/g, '');
    if (digits.length < 7 || quickDialing) {
      toast.error('Enter a valid phone number');
      return;
    }
    setQuickDialing(true);
    try {
      const res = await fetch('/api/calls/trigger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: quickPhone.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Call trigger failed');
      toast.success(`Dialing ${quickPhone.trim()} on your Android phone...`);
      loadDevice(true);
    } catch (err: any) {
      toast.error(err?.message || 'Could not trigger call');
    } finally {
      setQuickDialing(false);
    }
  };

  const handlePasteQuickPhone = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text?.trim()) {
        setQuickPhone(text.trim());
      }
    } catch {
      toast.error('Clipboard access denied — paste manually (Ctrl+V)');
    }
  };

  const serverUrl = typeof window !== 'undefined' ? window.location.origin : 'https://www.janopriyo.com';

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        className="h-7 px-2 gap-1.5 text-[11px]"
        title="Pair your Android phone for 1-click SIM calling, Dual-SIM & Two-Way SMS"
      >
        <span
          className="h-2 w-2 rounded-full shrink-0"
          style={{ backgroundColor: device?.isOnline ? '#22c55e' : '#94a3b8' }}
        />
        <Smartphone className="h-3 w-3" />
        <span className="hidden sm:inline">{device?.isOnline ? 'Phone Ready' : 'Phone Call'}</span>
      </Button>

      {open && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-card text-card-foreground shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 border-b border-border bg-card">
              <div className="flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-primary" />
                <h3 className="text-sm font-bold">Android SIM Call &amp; SMS Companion</h3>
                <Badge variant={device?.isOnline ? 'default' : 'outline'} className="text-[10px] h-5">
                  {device?.isOnline ? 'Phone Online' : 'Offline'}
                </Badge>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 rounded-lg hover:bg-muted text-muted-foreground cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              {/* Quick Dial / SMS Any Number */}
              <div className="rounded-xl border border-border bg-muted/30 p-3 space-y-2">
                <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <PhoneCall className="h-3 w-3 text-primary" /> Quick Call / SMS Any Number
                </label>
                <div className="flex items-center gap-1.5">
                  <Input
                    value={quickPhone}
                    onChange={(e) => setQuickPhone(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleQuickDial();
                      }
                    }}
                    placeholder="Type or paste phone number (e.g. 01712345678)..."
                    className="h-9 text-xs font-mono bg-background flex-1"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handlePasteQuickPhone}
                    className="h-9 px-2.5 text-xs shrink-0"
                    title="Paste number from clipboard"
                  >
                    Paste
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={quickDialing || quickPhone.replace(/\D/g, '').length < 7}
                    onClick={handleQuickDial}
                    className="h-9 px-3 text-xs font-bold gap-1 shrink-0"
                  >
                    {quickDialing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PhoneCall className="h-3.5 w-3.5" />}
                    Call
                  </Button>
                  {quickPhone.replace(/\D/g, '').length >= 7 && (
                    <ClickToSmsButton phone={quickPhone.trim()} className="h-9 w-9 shrink-0" />
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 space-y-2.5 text-xs">
                <p className="font-bold text-foreground">
                  Pair your Android phone (Staff: {device?.adminName || '...'})
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Install the <strong>Janopriyo Call Companion APK</strong> on your Android phone and paste the Server URL &amp; Token below. Every admin/moderator gets their own token so each person dials &amp; sends SMS from their own SIM.
                </p>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase text-muted-foreground">1. Server URL</label>
                  <div className="flex items-center gap-1.5">
                    <Input readOnly value={serverUrl} className="h-8 text-xs font-mono bg-background" />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => copyText('url', serverUrl)}
                      className="h-8 px-2.5 shrink-0"
                    >
                      {copiedKey === 'url' ? <Check className="h-3.5 w-3.5 text-primary" /> : <Copy className="h-3.5 w-3.5" />}
                    </Button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase text-muted-foreground">2. Your Personal Pairing Token</label>
                  <div className="flex items-center gap-1.5">
                    <Input
                      readOnly
                      value={device?.callDeviceToken || (loading ? 'Loading...' : '')}
                      className="h-8 text-xs font-mono bg-background"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => device?.callDeviceToken && copyText('tok', device.callDeviceToken)}
                      className="h-8 px-2.5 shrink-0"
                    >
                      {copiedKey === 'tok' ? <Check className="h-3.5 w-3.5 text-primary" /> : <Copy className="h-3.5 w-3.5" />}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={saving}
                      onClick={handleRegenerate}
                      className="h-8 px-2 shrink-0"
                      title="Regenerate token"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase text-muted-foreground">3. Your SIM Number (shown in team call logs)</label>
                  <div className="flex items-center gap-1.5">
                    <Input
                      value={simInput}
                      onChange={(e) => setSimInput(e.target.value)}
                      placeholder="e.g. 01931111911"
                      className="h-8 text-xs bg-background"
                    />
                    <Button type="button" size="sm" disabled={saving} onClick={handleSaveSim} className="h-8 px-3 text-xs font-bold shrink-0">
                      Save
                    </Button>
                  </div>
                </div>

                {/* 4. Dual-SIM Selection */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase text-muted-foreground flex items-center gap-1">
                    <Cpu className="h-3 w-3" /> 4. Dual-SIM Selection (Calls &amp; SMS)
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { slot: 0, label: 'Auto / Default', sub: 'Phone default' },
                      {
                        slot: 1,
                        label: 'SIM 1',
                        sub: device?.simCards?.find((s: any) => s.slot === 1)?.carrier || 'Slot 1',
                      },
                      {
                        slot: 2,
                        label: 'SIM 2',
                        sub: device?.simCards?.find((s: any) => s.slot === 2)?.carrier || 'Slot 2',
                      },
                    ].map((opt) => (
                      <button
                        key={opt.slot}
                        type="button"
                        onClick={() => handleQuickSimSlot(opt.slot)}
                        className={`rounded-lg border px-2 py-1.5 text-left transition-colors cursor-pointer ${
                          preferredSimSlot === opt.slot
                            ? 'border-primary bg-primary/15 text-primary'
                            : 'border-border bg-background text-foreground hover:bg-muted/60'
                        }`}
                      >
                        <div className="text-[11px] font-bold leading-tight">{opt.label}</div>
                        <div className="text-[10px] text-muted-foreground truncate">{opt.sub}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* 5. Auto Order Status SIM SMS */}
                <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 py-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-foreground flex items-center gap-1">
                      <Sparkles className="h-3 w-3 text-primary" /> Order Status Auto SIM SMS
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      Auto-send SIM SMS when Order becomes Confirmed, Processing, Released or Delivered
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleAutoSms(!autoStatusSms)}
                    className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer ${
                      autoStatusSms ? 'bg-primary' : 'bg-muted-foreground/30'
                    }`}
                    aria-label="Toggle auto status SMS"
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform mt-0.5 ${
                        autoStatusSms ? 'translate-x-4.5' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>

                {/* 6. Auto Loud Speaker on Call */}
                <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 py-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-foreground flex items-center gap-1">
                      <Volume2 className="h-3 w-3 text-primary" /> Auto Loud Speaker on Call
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      Automatically start browser-triggered calls with phone Loud Speaker ON
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleAutoSpeaker(!autoSpeaker)}
                    className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer ${
                      autoSpeaker ? 'bg-primary' : 'bg-muted-foreground/30'
                    }`}
                    aria-label="Toggle auto loud speaker"
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform mt-0.5 ${
                        autoSpeaker ? 'translate-x-4.5' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-muted-foreground">
                  <span>
                    {device?.callDeviceName ? `Device: ${device.callDeviceName}` : 'No Android device paired yet'}
                    {device?.callDeviceLastSeenAt
                      ? ` • Last seen ${new Date(device.callDeviceLastSeenAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                      : ''}
                  </span>
                  <a
                    href="https://github.com/MdImranHossen01/Janopriyo/actions/workflows/build-call-companion-apk.yml"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-bold text-primary hover:underline"
                  >
                    <Download className="h-3 w-3" /> Download Android APK
                  </a>
                </div>
              </div>

              {/* Team Recent Call Logs */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Recent Team Calls ({recentCalls.length})
                  </p>
                  <Button type="button" variant="ghost" size="sm" onClick={() => loadDevice(true)} className="h-6 px-2 text-[11px] gap-1">
                    <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} /> Refresh
                  </Button>
                </div>
                {recentCalls.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-6">No calls logged yet.</p>
                ) : (
                  <div className="divide-y divide-border rounded-xl border border-border overflow-hidden">
                    {recentCalls.map((c) => (
                      <div key={c._id} className="p-2.5 bg-background flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-foreground">
                              {c.direction === 'inbound' ? '↙ ' : '↗ '}
                              {c.customerName || c.customerPhone}
                            </span>
                            <span className="text-[11px] text-muted-foreground font-mono">{c.customerPhone}</span>
                            <CallStatusBadge status={c.status} />
                          </div>
                          <p className="text-[10px] text-muted-foreground mt-0.5">
                            By <strong className="text-foreground">{c.adminName}</strong>
                            {c.adminPhone ? ` (${c.adminPhone})` : ''} •{' '}
                            {new Date(c.createdAt).toLocaleString([], {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                            {c.note ? ` • ${c.note}` : ''}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-[11px] font-bold text-foreground">
                            <Clock className="h-3 w-3 text-primary" /> {formatCallDuration(c.durationSeconds)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

interface LiveCallEventPayload {
  state: 'ringing' | 'answered' | 'ended';
  direction: 'inbound' | 'outbound';
  phone: string;
  callId?: string;
  adminId?: string;
  adminName?: string;
  adminEmail?: string;
  simSlot?: number;
  startedAt?: string;
  durationSeconds?: number;
  customer?: {
    name?: string;
    conversationId?: string;
    internalNotes?: string;
    totalDue?: number;
    orders?: Array<{
      _id: string;
      shortId?: string;
      status?: string;
      paymentStatus?: string;
      paymentMethod?: string;
      totalAmount?: number;
      city?: string;
      internalNote?: string;
      createdAt?: string;
    }>;
  };
}

function formatLiveTimer(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function LiveCallScreenPop() {
  const [liveCall, setLiveCall] = useState<LiveCallEventPayload | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [speakerOn, setSpeakerOn] = useState(false);
  const [controlling, setControlling] = useState<string | null>(null);

  const sendCallControl = async (action: 'answer' | 'end' | 'speaker_on' | 'speaker_off') => {
    if (controlling) return;
    setControlling(action);
    try {
      const res = await fetch('/api/calls/control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        toast.error(d.message || `Failed to ${action}`);
      } else if (action === 'end') {
        toast.info('Ending call on your phone...');
      } else if (action === 'answer') {
        toast.success('Answering call on your phone...');
      } else if (action === 'speaker_on') {
        setSpeakerOn(true);
        toast.success('Loud Speaker ON');
      } else if (action === 'speaker_off') {
        setSpeakerOn(false);
        toast.info('Loud Speaker OFF');
      }
    } catch {
      toast.error('Could not reach server');
    } finally {
      setControlling(null);
    }
  };

  useEffect(() => {
    let ws: WebSocket | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let active = true;
    let cachedKey = '';
    let cachedCluster = 'ap2';

    const connectWs = (key: string, cluster: string) => {
      if (!active || !key) return;
      if (pingTimer) clearInterval(pingTimer);
      try {
        ws = new WebSocket(
          `wss://ws-${cluster}.pusher.com/app/${encodeURIComponent(key)}?protocol=7&client=js&version=8.4.0&flash=false`
        );

        ws.onmessage = (evt) => {
          try {
            const parsed = JSON.parse(evt.data);
            if (parsed.event === 'pusher:connection_established' && ws?.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ event: 'pusher:subscribe', data: { channel: 'unified-inbox' } }));
            } else if (parsed.event === 'call-live-event' && parsed.data) {
              const payload: LiveCallEventPayload =
                typeof parsed.data === 'string' ? JSON.parse(parsed.data) : parsed.data;
              if (!payload?.phone) return;
              setLiveCall((prev) =>
                payload.state === 'ended' && prev?.customer
                  ? { ...payload, customer: prev.customer }
                  : payload
              );
              if (payload.state === 'answered' || payload.state === 'ended') {
                setElapsedSec(payload.durationSeconds || 0);
                if (payload.state === 'ended') setSpeakerOn(false);
              } else {
                setElapsedSec(0);
                setSpeakerOn(false);
              }
            } else if (parsed.event === 'payment-verified' && parsed.data) {
              const payload = typeof parsed.data === 'string' ? JSON.parse(parsed.data) : parsed.data;
              if (!payload) return;
              if (payload.verified) {
                toast.success(
                  `✅ ${payload.provider} ৳${payload.amount} Auto-Verified for Order #${payload.shortId || ''}! (TrxID: ${payload.trxId})`,
                  { duration: 7000 }
                );
              } else {
                toast.info(
                  `💰 ${payload.provider} ৳${payload.amount} received from ${payload.senderNumber || 'unknown'} (TrxID: ${payload.trxId})`,
                  { duration: 6000 }
                );
              }
            }
          } catch {
            // ignore
          }
        };

        ws.onclose = () => {
          if (pingTimer) clearInterval(pingTimer);
          if (active && cachedKey) {
            reconnectTimer = setTimeout(() => connectWs(cachedKey, cachedCluster), 5000);
          }
        };

        pingTimer = setInterval(() => {
          if (ws?.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ event: 'pusher:ping', data: {} }));
          }
        }, 60_000);
      } catch {
        // ignore
      }
    };

    const init = async () => {
      try {
        const res = await fetch('/api/calls/device');
        if (!res.ok || !active) return;
        const data = await res.json();
        cachedKey = data?.pusherKey || '';
        cachedCluster = data?.pusherCluster || 'ap2';
        if (cachedKey && active) {
          connectWs(cachedKey, cachedCluster);
        }
      } catch {
        // ignore
      }
    };

    init();
    return () => {
      active = false;
      if (pingTimer) clearInterval(pingTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) {
        try {
          ws.onclose = null;
          ws.close();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  useEffect(() => {
    if (!liveCall || liveCall.state !== 'answered') return;
    const timer = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [liveCall]);

  useEffect(() => {
    if (!liveCall || liveCall.state !== 'ended') return;
    const t = setTimeout(() => setLiveCall(null), 10_000);
    return () => clearTimeout(t);
  }, [liveCall]);

  if (!liveCall) return null;

  const cust = liveCall.customer || {};
  const orders = cust.orders || [];
  const isIncoming = liveCall.direction === 'inbound';
  const isRinging = liveCall.state === 'ringing';
  const isAnswered = liveCall.state === 'answered';

  return (
    <div className="fixed bottom-4 right-4 z-[60] w-[360px] max-w-[calc(100vw-24px)] rounded-2xl border border-primary/40 bg-card text-card-foreground shadow-2xl overflow-hidden animate-in slide-in-from-bottom-4 duration-200">
      <div
        className={`px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-border ${
          isRinging
            ? 'bg-primary text-primary-foreground'
            : isAnswered
              ? 'bg-primary/15 text-foreground'
              : 'bg-muted text-foreground'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
              isRinging ? 'bg-primary-foreground/20 animate-pulse' : 'bg-primary/20 text-primary'
            }`}
          >
            {isIncoming ? <PhoneIncoming className="h-4 w-4" /> : <PhoneOutgoing className="h-4 w-4" />}
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold leading-tight truncate">
              {isIncoming ? 'Incoming Call' : 'Outgoing Call'}
              {liveCall.simSlot ? ` • SIM ${liveCall.simSlot}` : ''}
            </p>
            <p className={`text-[10px] truncate ${isRinging ? 'text-primary-foreground/85' : 'text-muted-foreground'}`}>
              {isRinging
                ? 'Ringing...'
                : isAnswered
                  ? `On Call • ${formatLiveTimer(elapsedSec)}`
                  : `Ended • ${formatLiveTimer(elapsedSec)}`}
              {liveCall.adminName ? ` (${liveCall.adminName})` : ''}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setLiveCall(null)}
          className="p-1 rounded-lg hover:bg-black/10 cursor-pointer shrink-0"
          aria-label="Close caller popup"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="p-3.5 space-y-2.5 max-h-[60vh] overflow-y-auto text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-bold text-foreground truncate">{cust.name || liveCall.phone}</p>
            <p className="text-[11px] font-mono text-muted-foreground">{liveCall.phone}</p>
          </div>
          {isAnswered && (
            <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-primary/15 text-primary px-2.5 py-1 text-xs font-mono font-bold">
              <Clock className="h-3 w-3" /> {formatLiveTimer(elapsedSec)}
            </span>
          )}
        </div>

        {Number(cust.totalDue || 0) > 0 && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-2.5 py-2 flex items-center gap-1.5 text-destructive font-bold text-xs">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>Unpaid Orders Due: ৳{Number(cust.totalDue).toLocaleString()}</span>
          </div>
        )}

        {cust.internalNotes && (
          <div className="rounded-lg border border-primary/30 bg-primary/5 px-2.5 py-2">
            <p className="text-[10px] font-bold uppercase text-primary mb-0.5">Inbox Note</p>
            <p className="text-[11px] text-foreground whitespace-pre-wrap">{cust.internalNotes}</p>
          </div>
        )}

        {orders.length > 0 ? (
          <div className="space-y-1">
            <p className="text-[10px] font-bold uppercase text-muted-foreground">
              Customer Orders ({orders.length})
            </p>
            <div className="space-y-1">
              {orders.slice(0, 4).map((o) => (
                <div key={o._id} className="rounded-lg border border-border bg-muted/40 px-2.5 py-1.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="font-semibold text-foreground">
                      #{o.shortId} • ৳{o.totalAmount || 0}
                    </span>
                    <Badge variant="outline" className="text-[9px] h-4 px-1.5 shrink-0">
                      {o.status}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-muted-foreground mt-0.5">
                    <span>
                      {o.paymentMethod} ({o.paymentStatus}){o.city ? ` • ${o.city}` : ''}
                    </span>
                    {o.createdAt && <span>{new Date(o.createdAt).toLocaleDateString()}</span>}
                  </div>
                  {o.internalNote && (
                    <p className="text-[10px] text-foreground/80 mt-0.5 line-clamp-2">{o.internalNote}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : (
          !cust.internalNotes && (
            <p className="text-[11px] text-muted-foreground italic">
              New caller — no previous orders found for this number.
            </p>
          )
        )}

        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-border">
          <div className="flex items-center gap-1.5">
            {isRinging && isIncoming && (
              <button
                type="button"
                disabled={controlling !== null}
                onClick={() => sendCallControl('answer')}
                className="inline-flex items-center gap-1 rounded-md bg-primary text-primary-foreground hover:opacity-90 px-2.5 py-1 text-[11px] font-bold cursor-pointer disabled:opacity-50"
              >
                <PhoneCall className="h-3 w-3" /> Answer
              </button>
            )}
            {(isRinging || isAnswered) && (
              <button
                type="button"
                disabled={controlling !== null}
                onClick={() => sendCallControl('end')}
                className="inline-flex items-center gap-1 rounded-md bg-destructive text-destructive-foreground hover:opacity-90 px-2.5 py-1 text-[11px] font-bold cursor-pointer disabled:opacity-50"
              >
                <PhoneOff className="h-3 w-3" /> End Call
              </button>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <Link
              href="/admin/orders"
              className="inline-flex items-center gap-1 rounded-md border border-border bg-background hover:bg-muted px-2 py-1 text-[11px] font-semibold"
            >
              Orders <ExternalLink className="h-3 w-3" />
            </Link>
            <Link
              href="/admin/inbox"
              className="inline-flex items-center gap-1 rounded-md bg-primary text-primary-foreground hover:opacity-90 px-2 py-1 text-[11px] font-bold"
            >
              Inbox <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
