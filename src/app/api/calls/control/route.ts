/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import connectToDatabase from '@/lib/db';
import User from '@/models/User';
import GlobalSettings from '@/models/GlobalSettings';
import { triggerPusherEvent } from '@/lib/messaging';

const STAFF_ROLES = ['super_admin', 'admin', 'manager', 'moderator', 'store_manager'] as const;

/**
 * Remote call control from laptop Live Call Popup (Answer / End Call).
 */
export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    const role = (session?.user as any)?.role;
    if (!session?.user?.email || !STAFF_ROLES.includes(role)) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const allowed = ['answer', 'end', 'speaker_on', 'speaker_off'] as const;
    const action = allowed.includes(body.action) ? body.action : 'end';

    await connectToDatabase();
    const user: any = await User.findOne({ email: session.user.email }).lean();
    if (!user?.callDeviceToken) {
      return NextResponse.json({ message: 'No Android phone paired' }, { status: 400 });
    }

    const settings: any = await GlobalSettings.findOne().sort({ updatedAt: -1 }).lean();
    const channelName = `admin-call-${user.callDeviceToken}`;

    await triggerPusherEvent(settings?.messagingConfig, channelName, 'call-control', {
      action,
      ts: Date.now(),
    }).catch(() => {});

    return NextResponse.json({ success: true, action });
  } catch (err: any) {
    return NextResponse.json({ message: err?.message || 'Failed to send call control' }, { status: 500 });
  }
}
