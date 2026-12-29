/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from 'next/server';
import connectToDatabase from '@/lib/db';
import User from '@/models/User';
import CallLog from '@/models/CallLog';
import SmsLog from '@/models/SmsLog';
import GlobalSettings from '@/models/GlobalSettings';

const STAFF_ROLES = ['super_admin', 'admin', 'manager', 'moderator', 'store_manager'] as const;

/**
 * Android Companion App heartbeat + pending outbound dial & SMS fetch.
 * Authenticated via header `x-device-token` (or query `?token=`).
 */
export async function GET(req: NextRequest) {
  try {
    const token =
      req.headers.get('x-device-token')?.trim() ||
      req.nextUrl.searchParams.get('token')?.trim() ||
      '';
    if (!token) {
      return NextResponse.json({ message: 'Missing device token' }, { status: 401 });
    }

    await connectToDatabase();
    const deviceName = req.headers.get('x-device-name')?.trim();
    const devicePhone = req.headers.get('x-device-phone')?.trim();
    const rawSims = req.headers.get('x-device-sims')?.trim();

    const update: Record<string, any> = { callDeviceLastSeenAt: new Date() };
    if (deviceName) update.callDeviceName = deviceName;
    if (devicePhone) update.callDevicePhone = devicePhone;
    if (rawSims) {
      try {
        const parsed = JSON.parse(rawSims);
        if (Array.isArray(parsed)) {
          update.callDeviceSims = parsed
            .filter((s: any) => s && typeof s.slot === 'number')
            .slice(0, 4)
            .map((s: any) => ({
              slot: Number(s.slot),
              carrier: String(s.carrier || '').slice(0, 40),
              number: String(s.number || '').slice(0, 30),
              subscriptionId: typeof s.subscriptionId === 'number' ? s.subscriptionId : undefined,
            }));
        }
      } catch {
        // ignore malformed sims header
      }
    }

    const user: any = await User.findOneAndUpdate(
      { callDeviceToken: token, role: { $in: STAFF_ROLES } },
      { $set: update },
      { new: true }
    );
    if (!user) {
      return NextResponse.json({ message: 'Invalid device token' }, { status: 401 });
    }

    const cutoff = new Date(Date.now() - 60_000);
    const pendingCall: any = await CallLog.findOneAndUpdate(
      {
        adminId: user._id,
        status: 'initiated',
        dispatchedToDevice: { $ne: true },
        createdAt: { $gte: cutoff },
      },
      { $set: { dispatchedToDevice: true, status: 'ringing' } },
      { sort: { createdAt: -1 }, new: true }
    ).lean();

    const smsCutoff = new Date(Date.now() - 120_000);
    const pendingSms: any = await SmsLog.findOneAndUpdate(
      {
        adminId: user._id,
        status: 'queued',
        dispatchedToDevice: { $ne: true },
        createdAt: { $gte: smsCutoff },
      },
      { $set: { dispatchedToDevice: true } },
      { sort: { createdAt: 1 }, new: true }
    ).lean();

    const includeConfig = req.nextUrl.searchParams.get('config') === '1';
    let pusher: any = undefined;
    if (includeConfig) {
      const settings: any = await GlobalSettings.findOne().sort({ updatedAt: -1 }).lean();
      pusher = {
        key: settings?.messagingConfig?.pusherKey || '',
        cluster: settings?.messagingConfig?.pusherCluster || 'ap2',
        channel: `admin-call-${token}`,
      };
    }

    const preferredSimSlot = Number(user.callDevicePreferredSim || 0);

    return NextResponse.json({
      ok: true,
      adminName: user.name,
      adminEmail: user.email,
      preferredSimSlot,
      ...(pusher ? { pusher } : {}),
      pendingCall: pendingCall
        ? {
            callId: String(pendingCall._id),
            phone: pendingCall.customerPhone,
            customerName: pendingCall.customerName || pendingCall.customerPhone,
            simSlot: preferredSimSlot,
            speakerOn: Boolean(user.callDeviceAutoSpeaker),
            createdAt: pendingCall.createdAt,
          }
        : null,
      pendingSms: pendingSms
        ? {
            smsId: String(pendingSms._id),
            phone: pendingSms.customerPhone,
            message: pendingSms.message,
            customerName: pendingSms.customerName || pendingSms.customerPhone,
            simSlot: preferredSimSlot,
          }
        : null,
    });
  } catch (err: any) {
    return NextResponse.json({ message: err?.message || 'Heartbeat failed' }, { status: 500 });
  }
}
