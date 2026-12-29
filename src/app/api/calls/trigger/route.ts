/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import connectToDatabase from '@/lib/db';
import User from '@/models/User';
import CallLog from '@/models/CallLog';
import GlobalSettings from '@/models/GlobalSettings';
import { normalizeBdPhone, triggerPusherEvent } from '@/lib/messaging';

const STAFF_ROLES = ['super_admin', 'admin', 'manager', 'moderator', 'store_manager'];

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    const role = (session?.user as any)?.role;
    if (!session?.user?.email || !STAFF_ROLES.includes(role)) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const rawPhone = String(body.phone || body.customerPhone || '').trim();
    const digits = rawPhone.replace(/\D/g, '');
    if (digits.length < 7) {
      return NextResponse.json({ message: 'Valid customer phone number is required' }, { status: 400 });
    }

    const normalizedPhone = normalizeBdPhone(rawPhone) || digits;

    await connectToDatabase();
    const user: any = await User.findOne({ email: session.user.email });
    if (!user) {
      return NextResponse.json({ message: 'Staff user not found' }, { status: 404 });
    }

    if (!user.callDeviceToken) {
      user.callDeviceToken = `jn_call_${crypto.randomBytes(18).toString('hex')}`;
      await user.save();
    }

    const callLog = await CallLog.create({
      adminId: user._id,
      adminName: user.name || session.user.name || 'Admin',
      adminEmail: user.email,
      adminPhone: user.callDevicePhone || user.phone || '',
      customerPhone: normalizedPhone,
      customerName: typeof body.customerName === 'string' ? body.customerName.trim() : '',
      conversationId: body.conversationId || undefined,
      orderId: body.orderId || undefined,
      direction: 'outbound',
      status: 'initiated',
      durationSeconds: 0,
      startedAt: new Date(),
    });

    const settings: any = await GlobalSettings.findOne().sort({ updatedAt: -1 }).lean();
    const channelName = `admin-call-${user.callDeviceToken}`;
    const simSlot =
      typeof body.simSlot === 'number' && [0, 1, 2].includes(body.simSlot)
        ? body.simSlot
        : Number(user.callDevicePreferredSim || 0);

    await triggerPusherEvent(settings?.messagingConfig, channelName, 'dial-call', {
      callId: String(callLog._id),
      phone: normalizedPhone,
      customerName: callLog.customerName || normalizedPhone,
      simSlot,
      speakerOn: Boolean(user.callDeviceAutoSpeaker),
      createdAt: callLog.createdAt,
    }).catch(() => {});

    const lastSeenMs = user.callDeviceLastSeenAt ? new Date(user.callDeviceLastSeenAt).getTime() : 0;
    const deviceOnline = lastSeenMs > 0 && Date.now() - lastSeenMs < 360_000;

    return NextResponse.json({
      success: true,
      call: callLog,
      deviceOnline,
    });
  } catch (err: any) {
    return NextResponse.json({ message: err?.message || 'Failed to trigger call' }, { status: 500 });
  }
}
