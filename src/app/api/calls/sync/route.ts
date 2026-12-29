/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from 'next/server';
import connectToDatabase from '@/lib/db';
import User from '@/models/User';
import CallLog from '@/models/CallLog';
import ChatConversation from '@/models/ChatConversation';
import Order from '@/models/Order';
import GlobalSettings from '@/models/GlobalSettings';
import { normalizeBdPhone, triggerPusherEvent } from '@/lib/messaging';

const STAFF_ROLES = ['super_admin', 'admin', 'manager', 'moderator', 'store_manager'] as const;

/**
 * Android Companion App posts call completion details from Android CallLog.
 * Authenticated via header `x-device-token`.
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
    const callId = typeof body.callId === 'string' ? body.callId.trim() : '';
    const rawPhone = String(body.customerPhone || body.phone || '').trim();
    const normalizedPhone = normalizeBdPhone(rawPhone) || rawPhone.replace(/\D/g, '');
    const durationSeconds = Math.max(0, Math.round(Number(body.durationSeconds || 0)));
    const direction = body.direction === 'inbound' ? 'inbound' : 'outbound';
    const allowedStatuses = ['answered', 'missed', 'rejected', 'no_answer', 'failed', 'ringing', 'initiated'];
    let status = allowedStatuses.includes(body.status) ? body.status : durationSeconds > 0 ? 'answered' : 'no_answer';
    if (durationSeconds > 0 && (status === 'initiated' || status === 'ringing' || status === 'no_answer')) {
      status = 'answered';
    }

    const simNumber = typeof body.simNumber === 'string' ? body.simNumber.trim() : '';
    const endedAt = body.endedAt ? new Date(body.endedAt) : new Date();
    const startedAt = body.startedAt
      ? new Date(body.startedAt)
      : new Date(endedAt.getTime() - durationSeconds * 1000);

    let callLog: any = null;
    if (callId) {
      callLog = await CallLog.findOneAndUpdate(
        { _id: callId, adminId: user._id },
        {
          $set: {
            status,
            durationSeconds,
            dispatchedToDevice: true,
            startedAt,
            endedAt,
            ...(simNumber ? { adminPhone: simNumber } : {}),
            ...(typeof body.note === 'string' && body.note.trim() ? { note: body.note.trim() } : {}),
          },
        },
        { new: true }
      );
    }

    if (!callLog && normalizedPhone) {
      const last10 = normalizedPhone.slice(-10);
      const recentCutoff = new Date(Date.now() - 15 * 60_000);
      callLog = await CallLog.findOneAndUpdate(
        {
          adminId: user._id,
          customerPhone: { $regex: `${last10}$` },
          status: { $in: ['initiated', 'ringing'] },
          createdAt: { $gte: recentCutoff },
        },
        {
          $set: {
            status,
            durationSeconds,
            dispatchedToDevice: true,
            startedAt,
            endedAt,
            ...(simNumber ? { adminPhone: simNumber } : {}),
          },
        },
        { sort: { createdAt: -1 }, new: true }
      );
    }

    // Create a fresh CallLog entry for incoming calls or direct phone calls
    if (!callLog && normalizedPhone) {
      const last10 = normalizedPhone.replace(/\D/g, '').slice(-10);
      let matchedName = typeof body.customerName === 'string' ? body.customerName.trim() : '';
      let matchedConvId: any = undefined;
      let matchedOrderId: any = undefined;

      if (last10.length >= 9) {
        const [matchedOrder, matchedConv] = await Promise.all([
          Order.findOne({ 'shippingAddress.phone': { $regex: `${last10}$` } })
            .sort({ createdAt: -1 })
            .select('_id shippingAddress.fullName')
            .lean() as Promise<any>,
          ChatConversation.findOne({ resellerId: null, customerPhone: { $regex: `${last10}$` } })
            .sort({ lastMessageAt: -1 })
            .select('_id customerName')
            .lean() as Promise<any>,
        ]);
        if (matchedOrder) {
          matchedOrderId = matchedOrder._id;
          if (!matchedName && matchedOrder.shippingAddress?.fullName) {
            matchedName = matchedOrder.shippingAddress.fullName;
          }
        }
        if (matchedConv) {
          matchedConvId = matchedConv._id;
          if (!matchedName && matchedConv.customerName) {
            matchedName = matchedConv.customerName;
          }
        }
      }

      callLog = await CallLog.create({
        adminId: user._id,
        adminName: user.name || 'Admin',
        adminEmail: user.email,
        adminPhone: simNumber || user.callDevicePhone || user.phone || '',
        customerPhone: normalizedPhone,
        customerName: matchedName,
        conversationId: matchedConvId,
        orderId: matchedOrderId,
        direction,
        status,
        durationSeconds,
        dispatchedToDevice: true,
        startedAt,
        endedAt,
      });
    }

    user.callDeviceLastSeenAt = new Date();
    if (simNumber) user.callDevicePhone = simNumber;
    await user.save();

    // Mark matching recent Orders as contacted when call was answered
    if (callLog && status === 'answered' && callLog.customerPhone) {
      const last10 = callLog.customerPhone.replace(/\D/g, '').slice(-10);
      if (last10.length >= 9) {
        await Order.updateMany(
          { 'shippingAddress.phone': { $regex: `${last10}$` } },
          { $set: { lastContactedAt: endedAt, contactedToday: true } }
        ).catch(() => {});
      }
    }

    const settings: any = await GlobalSettings.findOne().sort({ updatedAt: -1 }).lean();
    if (callLog) {
      await triggerPusherEvent(settings?.messagingConfig, 'unified-inbox', 'call-updated', {
        call: callLog.toObject(),
      }).catch(() => {});
    }

    return NextResponse.json({ success: true, call: callLog });
  } catch (err: any) {
    return NextResponse.json({ message: err?.message || 'Failed to sync call log' }, { status: 500 });
  }
}
