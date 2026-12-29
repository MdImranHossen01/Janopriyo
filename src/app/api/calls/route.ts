/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import connectToDatabase from '@/lib/db';
import CallLog from '@/models/CallLog';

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
    const limit = Math.min(100, Math.max(1, Number(req.nextUrl.searchParams.get('limit') || 30)));

    const query: Record<string, any> = {};
    if (phone) {
      const last10 = phone.replace(/\D/g, '').slice(-10);
      if (last10.length >= 7) {
        query.customerPhone = { $regex: `${last10}$` };
      }
    }

    const calls = await CallLog.find(query).sort({ createdAt: -1 }).limit(limit).lean();
    return NextResponse.json({ calls });
  } catch (err: any) {
    return NextResponse.json({ message: err?.message || 'Failed to load calls' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await auth();
    const role = (session?.user as any)?.role;
    if (!session?.user?.email || !STAFF_ROLES.includes(role)) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const id = String(body.id || '').trim();
    if (!id) {
      return NextResponse.json({ message: 'Call ID is required' }, { status: 400 });
    }

    await connectToDatabase();
    const updated = await CallLog.findByIdAndUpdate(
      id,
      { $set: { note: typeof body.note === 'string' ? body.note.trim() : '' } },
      { new: true }
    ).lean();

    if (!updated) {
      return NextResponse.json({ message: 'Call log not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, call: updated });
  } catch (err: any) {
    return NextResponse.json({ message: err?.message || 'Failed to update call note' }, { status: 500 });
  }
}
