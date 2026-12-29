/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from 'next/server';
import connectToDatabase from '@/lib/db';
import User from '@/models/User';
import SmsLog from '@/models/SmsLog';
import ChatMessage from '@/models/ChatMessage';
import GlobalSettings from '@/models/GlobalSettings';
import { triggerPusherEvent } from '@/lib/messaging';

const STAFF_ROLES = ['super_admin', 'admin', 'manager', 'moderator', 'store_manager'] as const;

/**
 * Android Companion App reports sent/failed status after dispatching a SIM SMS.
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
    const smsId = String(body.smsId || '').trim();
    const status = body.status === 'failed' ? 'failed' : 'sent';
    const error = typeof body.error === 'string' ? body.error.trim() : undefined;

    if (!smsId) {
      return NextResponse.json({ message: 'smsId is required' }, { status: 400 });
    }

    const smsLog: any = await SmsLog.findOneAndUpdate(
      { _id: smsId, adminId: user._id },
      {
        $set: {
          status,
          dispatchedToDevice: true,
          sentAt: new Date(),
          ...(error ? { error } : {}),
        },
      },
      { new: true }
    );

    if (smsLog?.chatMessageId) {
      const deliveryStatus = status === 'sent' ? 'delivered' : 'failed';
      await ChatMessage.findByIdAndUpdate(smsLog.chatMessageId, {
        $set: { deliveryStatus },
      }).catch(() => {});

      const settings: any = await GlobalSettings.findOne().sort({ updatedAt: -1 }).lean();
      if (smsLog.conversationId) {
        await triggerPusherEvent(settings?.messagingConfig, 'unified-inbox', 'message-status', {
          conversationId: String(smsLog.conversationId),
          messageId: String(smsLog.chatMessageId),
          deliveryStatus,
        }).catch(() => {});
      }
    }

    user.callDeviceLastSeenAt = new Date();
    await user.save();

    return NextResponse.json({ success: true, sms: smsLog });
  } catch (err: any) {
    return NextResponse.json({ message: err?.message || 'Failed to sync SMS status' }, { status: 500 });
  }
}
