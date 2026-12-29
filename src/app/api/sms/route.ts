/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import connectToDatabase from '@/lib/db';
import User from '@/models/User';
import SmsLog from '@/models/SmsLog';
import ChatConversation from '@/models/ChatConversation';
import ChatMessage from '@/models/ChatMessage';
import GlobalSettings from '@/models/GlobalSettings';
import { normalizeBdPhone, triggerPusherEvent } from '@/lib/messaging';

const STAFF_ROLES = ['super_admin', 'admin', 'manager', 'moderator', 'store_manager'];

export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    const role = (session?.user as any)?.role;
    if (!session?.user?.email || !STAFF_ROLES.includes(role)) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    await connectToDatabase();
    const phone = req.nextUrl.searchParams.get('phone')?.trim() || '';
    const limit = Math.min(50, Math.max(1, Number(req.nextUrl.searchParams.get('limit') || 15)));

    const query: Record<string, any> = {};
    if (phone) {
      const last10 = phone.replace(/\D/g, '').slice(-10);
      if (last10.length >= 7) {
        query.customerPhone = { $regex: `${last10}$` };
      }
    }

    const logs = await SmsLog.find(query).sort({ createdAt: -1 }).limit(limit).lean();
    return NextResponse.json({ logs });
  } catch (err: any) {
    return NextResponse.json({ message: err?.message || 'Failed to load SMS logs' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    const role = (session?.user as any)?.role;
    if (!session?.user?.email || !STAFF_ROLES.includes(role)) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const rawPhone = String(body.phone || body.customerPhone || '').trim();
    const message = String(body.message || '').trim();
    const digits = rawPhone.replace(/\D/g, '');
    if (digits.length < 3) {
      return NextResponse.json({ message: 'Valid recipient phone number is required' }, { status: 400 });
    }
    if (!message) {
      return NextResponse.json({ message: 'SMS message cannot be empty' }, { status: 400 });
    }

    const normalizedPhone = normalizeBdPhone(rawPhone) || rawPhone;

    await connectToDatabase();
    const user: any = await User.findOne({ email: session.user.email });
    if (!user) {
      return NextResponse.json({ message: 'Staff user not found' }, { status: 404 });
    }

    if (!user.callDeviceToken) {
      user.callDeviceToken = `jn_call_${crypto.randomBytes(18).toString('hex')}`;
      await user.save();
    }

    let conv: any = await ChatConversation.findOne({ channel: 'sms', externalId: normalizedPhone });
    if (!conv) {
      conv = await ChatConversation.create({
        channel: 'sms',
        externalId: normalizedPhone,
        customerName:
          typeof body.customerName === 'string' && body.customerName.trim()
            ? body.customerName.trim()
            : normalizedPhone,
        customerPhone: normalizedPhone,
        lastMessageText: message,
        lastMessageSender: 'admin',
        lastMessageAt: new Date(),
        unreadCount: 0,
        aiPaused: true,
        resellerId: null,
      });
    } else {
      conv.lastMessageText = message;
      conv.lastMessageSender = 'admin';
      conv.lastMessageAt = new Date();
      conv.unreadCount = 0;
      conv.isArchived = false;
      await conv.save();
    }

    const chatMsg = await ChatMessage.create({
      conversationId: conv._id,
      sender: 'admin',
      senderName: user.name || session.user.name || 'Admin',
      text: message,
      deliveryStatus: 'sent',
    });

    const smsLog = await SmsLog.create({
      adminId: user._id,
      adminName: user.name || session.user.name || 'Admin',
      adminEmail: user.email,
      adminPhone: user.callDevicePhone || user.phone || '',
      customerPhone: normalizedPhone,
      customerName: conv.customerName,
      message,
      conversationId: conv._id,
      chatMessageId: chatMsg._id,
      orderId: body.orderId || undefined,
      status: 'queued',
    });

    const settings: any = await GlobalSettings.findOne().sort({ updatedAt: -1 }).lean();
    const channelName = `admin-call-${user.callDeviceToken}`;
    const simSlot =
      typeof body.simSlot === 'number' && [0, 1, 2].includes(body.simSlot)
        ? body.simSlot
        : Number(user.callDevicePreferredSim || 0);

    await triggerPusherEvent(settings?.messagingConfig, channelName, 'send-sms', {
      smsId: String(smsLog._id),
      phone: normalizedPhone,
      message,
      customerName: conv.customerName,
      simSlot,
    }).catch(() => {});

    await triggerPusherEvent(settings?.messagingConfig, 'unified-inbox', 'new-message', {
      conversationId: String(conv._id),
      conversation: conv.toObject(),
      message: chatMsg.toObject(),
    }).catch(() => {});

    const lastSeenMs = user.callDeviceLastSeenAt ? new Date(user.callDeviceLastSeenAt).getTime() : 0;
    const deviceOnline = lastSeenMs > 0 && Date.now() - lastSeenMs < 360_000;

    return NextResponse.json({
      success: true,
      sms: smsLog,
      conversation: conv,
      message: chatMsg,
      deviceOnline,
    });
  } catch (err: any) {
    return NextResponse.json({ message: err?.message || 'Failed to queue SMS' }, { status: 500 });
  }
}
