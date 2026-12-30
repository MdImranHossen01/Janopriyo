import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import dbConnect from '@/lib/db';
import ActivityLog from '@/models/ActivityLog';
import { MOTHER_STAFF_ROLES } from '@/lib/activityLogger';
import { hasAdminApiAccess } from '@/lib/admin-permissions';

export async function GET(request: NextRequest) {
  const session = await auth();
  const role = (session?.user as any)?.role;
  const canViewLogs =
    role === 'super_admin' ||
    ((role === 'manager' || role === 'moderator') &&
      hasAdminApiAccess(session, ['/admin/activity-logs']));
  if (!session?.user || !canViewLogs) {
    return NextResponse.json({ error: 'Forbidden: Super Admin access required' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const search = (searchParams.get('search') || searchParams.get('userEmail') || '').trim();
  const roleFilter = (searchParams.get('role') || '').trim();
  const resourceFilter = (searchParams.get('resource') || '').trim();
  const actionFilter = (searchParams.get('action') || '').trim();
  const from = (searchParams.get('from') || '').trim();
  const to = (searchParams.get('to') || '').trim();

  let page = parseInt(searchParams.get('page') || '1', 10);
  if (isNaN(page) || page < 1) page = 1;

  let limit = parseInt(searchParams.get('limit') || '25', 10);
  if (isNaN(limit) || limit < 1) limit = 25;
  else limit = Math.min(100, limit);

  const skip = (page - 1) * limit;

  await dbConnect();

  // Only show Mother Shop staff activities
  const staffRoles = [...MOTHER_STAFF_ROLES, 'warehouse_manager'];
  const query: Record<string, any> = {
    role: { $in: staffRoles },
  };

  if (roleFilter && roleFilter !== 'all') {
    query.role =
      roleFilter === 'store_manager'
        ? { $in: ['store_manager', 'warehouse_manager'] }
        : roleFilter;
  }

  if (resourceFilter && resourceFilter !== 'all') {
    query.resource = resourceFilter;
  }

  if (actionFilter && actionFilter !== 'all') {
    if (actionFilter === 'AUTH') {
      query.action = { $in: ['LOGIN', 'LOGOUT'] };
    } else if (actionFilter === 'CREATE') {
      query.action = { $regex: /^CREATE_/i };
    } else if (actionFilter === 'UPDATE') {
      query.action = { $regex: /^(UPDATE_|BULK_|APPROVE_|SUSPEND_|RELEASE_|ROTATE_)/i };
    } else if (actionFilter === 'DELETE') {
      query.action = { $regex: /^(DELETE_|CANCEL_)/i };
    } else if (actionFilter === 'COURIER') {
      query.action = { $regex: /(COURIER|WEBHOOK)/i };
    } else {
      const escapedAction = actionFilter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.action = { $regex: escapedAction, $options: 'i' };
    }
  }

  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = { $regex: escaped, $options: 'i' };
    query.$or = [
      { userName: regex },
      { userEmail: regex },
      { summary: regex },
      { resourceId: regex },
      { resource: regex },
      { action: regex },
      { ip: regex },
    ];
  }

  if (from || to) {
    const dateRange: Record<string, Date> = {};
    if (from) {
      const fromDate = new Date(`${from}T00:00:00.000+06:00`);
      if (!isNaN(fromDate.getTime())) dateRange.$gte = fromDate;
    }
    if (to) {
      const toDate = new Date(`${to}T23:59:59.999+06:00`);
      if (!isNaN(toDate.getTime())) dateRange.$lte = toDate;
    }
    if (Object.keys(dateRange).length > 0) {
      query.createdAt = dateRange;
    }
  }

  // Start of today in Asia/Dhaka (UTC+6)
  const nowDhaka = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const todayStr = nowDhaka.toISOString().slice(0, 10);
  const startOfToday = new Date(`${todayStr}T00:00:00.000+06:00`);

  const baseStaffFilter = { role: { $in: staffRoles } };

  const [logs, total, todayCount, authCount, deleteCount, resources] = await Promise.all([
    ActivityLog.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    ActivityLog.countDocuments(query),
    ActivityLog.countDocuments({ ...baseStaffFilter, createdAt: { $gte: startOfToday } }),
    ActivityLog.countDocuments({ ...query, action: { $in: ['LOGIN', 'LOGOUT'] } }),
    ActivityLog.countDocuments({ ...query, action: { $regex: /^(DELETE_|CANCEL_)/i } }),
    ActivityLog.distinct('resource', baseStaffFilter),
  ]);

  return NextResponse.json({
    logs,
    stats: {
      total,
      todayCount,
      authCount,
      deleteCount,
      resources: (resources as string[]).filter(Boolean).sort(),
    },
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
}
