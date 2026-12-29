/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from 'next/server';
import connectToDatabase from '@/lib/db';
import User from '@/models/User';
import Order from '@/models/Order';
import ChatConversation from '@/models/ChatConversation';
import GlobalSettings from '@/models/GlobalSettings';
import { normalizeBdPhone, triggerPusherEvent } from '@/lib/messaging';

const STAFF_ROLES = ['super_admin', 'admin', 'manager', 'moderator', 'store_manager'] as const;

/**
 * Android Companion App posts real-time call states (ringing / answered / ended)
 * for BOTH incoming & outgoing calls so the admin dashboard shows a Live Caller ID Screen Pop.
 */
export async function POST(req: NextRequest) {
  try {
    const token = req.headers.get('x-device-token')?.trim() || '';
    if (!token) {
      return NextResponse.json({ message: 'Missing device token' }, { status: 401 });
    }

    await connectToDatabase();
    const user: any = await User.findOne({ callDeviceToken: token, role: { $in: STAFF_ROLES } });
    if (!user) {
      return NextResponse.json({ message: 'Invalid device token' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const state = ['ringing', 'answered', 'ended'].includes(body.state) ? body.state : 'ringing';
    const direction = body.direction === 'outbound' ? 'outbound' : 'inbound';
    const rawPhone = String(body.phone || body.customerPhone || '').trim();
    const normalizedPhone = normalizeBdPhone(rawPhone) || rawPhone.replace(/\D/g, '');

    user.callDeviceLastSeenAt = new Date();
    await user.save();

    const last10 = normalizedPhone.replace(/\D/g, '').slice(-10);
    let customerName = typeof body.customerName === 'string' ? body.customerName.trim() : '';
    let conversationId = '';
    let internalNotes = '';
    let orders: any[] = [];
    let totalDue = 0;

    if (state !== 'ended' && last10.length >= 9) {
      const phoneRegex = new RegExp(`${last10}$`);
      const [foundOrders, foundConvs] = await Promise.all([
        Order.find({ 'shippingAddress.phone': phoneRegex })
          .sort({ createdAt: -1 })
          .limit(5)
          .select('_id shortId status paymentStatus paymentMethod totalAmount shippingAddress.fullName shippingAddress.city internalNote createdAt')
          .lean() as Promise<any[]>,
        ChatConversation.find({ resellerId: null, customerPhone: phoneRegex })
          .sort({ lastMessageAt: -1 })
          .limit(3)
          .select('_id channel customerName notes unreadCount lastMessageAt')
          .lean() as Promise<any[]>,
      ]);

      orders = foundOrders.map((o) => ({
        _id: String(o._id),
        shortId: o.shortId || String(o._id).slice(-6),
        status: o.status,
        paymentStatus: o.paymentStatus,
        paymentMethod: o.paymentMethod,
        totalAmount: Number(o.totalAmount || 0),
        city: o.shippingAddress?.city || '',
        internalNote: o.internalNote || '',
        createdAt: o.createdAt,
      }));

      totalDue = orders
        .filter((o) => o.paymentStatus === 'Pending' && o.status !== 'Cancelled' && o.status !== 'Delivered')
        .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);

      if (foundConvs.length > 0) {
        conversationId = String(foundConvs[0]._id);
        const noteParts = foundConvs.map((c) => (c.notes || '').trim()).filter(Boolean);
        internalNotes = noteParts[0] || '';
        if (!customerName && foundConvs[0].customerName) {
          customerName = foundConvs[0].customerName;
        }
      }

      if (!customerName && foundOrders.length > 0 && foundOrders[0].shippingAddress?.fullName) {
        customerName = foundOrders[0].shippingAddress.fullName;
      }
    }

    const payload = {
      state,
      direction,
      phone: normalizedPhone || rawPhone || 'Unknown',
      callId: typeof body.callId === 'string' ? body.callId : '',
      adminId: String(user._id),
      adminName: user.name || 'Admin',
      adminEmail: user.email,
      simSlot: typeof body.simSlot === 'number' ? body.simSlot : Number(user.callDevicePreferredSim || 0),
      startedAt: body.startedAt || new Date().toISOString(),
      durationSeconds: Math.max(0, Math.round(Number(body.durationSeconds || 0))),
      customer: {
        name: customerName || normalizedPhone || 'Unknown Caller',
        conversationId,
        internalNotes,
        totalDue,
        orders,
      },
    };

    const settings: any = await GlobalSettings.findOne().sort({ updatedAt: -1 }).lean();
    await triggerPusherEvent(settings?.messagingConfig, 'unified-inbox', 'call-live-event', payload).catch(
      () => {}
    );

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json({ message: err?.message || 'Failed to publish live call event' }, { status: 500 });
  }
}
