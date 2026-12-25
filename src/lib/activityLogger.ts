import dbConnect from '@/lib/db';
import ActivityLog from '@/models/ActivityLog';
import { headers } from 'next/headers';

export const MOTHER_STAFF_ROLES = [
  'super_admin',
  'admin',
  'manager',
  'moderator',
  'store_manager',
] as const;

export function isMotherStaffRole(role?: string | null): boolean {
  if (!role) return false;
  return (
    (MOTHER_STAFF_ROLES as readonly string[]).includes(role) ||
    role === 'warehouse_manager'
  );
}

export function parseUserAgentShort(ua?: string): string {
  if (!ua) return 'Unknown Device';
  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  let os = 'Unknown OS';
  if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return `${browser} • ${os}`;
}

export interface ActivityChange {
  field: string;
  label: string;
  from: unknown;
  to: unknown;
}

function getNestedValue(obj: any, path: string): unknown {
  if (!obj || typeof obj !== 'object') return undefined;
  return path.split('.').reduce((acc, part) => (acc != null ? acc[part] : undefined), obj);
}

function normalizeDiffVal(val: unknown): string {
  if (val === undefined || val === null || val === '') return '';
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (typeof val === 'number') return String(val);
  if (typeof val === 'string') return val.trim();
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

function formatReadableVal(val: unknown): string {
  if (val === undefined || val === null || val === '') return 'Empty';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (typeof val === 'string') return val.length > 60 ? `${val.slice(0, 57)}...` : val;
  if (typeof val === 'number') return String(val);
  try {
    const s = JSON.stringify(val);
    return s.length > 60 ? `${s.slice(0, 57)}...` : s;
  } catch {
    return String(val);
  }
}

/**
 * Compares before & after objects across specified fields and returns only changed fields.
 * Zero extra DB overhead: uses objects already loaded in the route handler.
 */
export function buildFieldDiffs(
  beforeObj: Record<string, any> | null | undefined,
  afterObj: Record<string, any> | null | undefined,
  fields: Array<{ field: string; label: string }>
): ActivityChange[] {
  const changes: ActivityChange[] = [];
  for (const { field, label } of fields) {
    const fromVal = getNestedValue(beforeObj, field);
    const toVal = getNestedValue(afterObj, field);
    if (normalizeDiffVal(fromVal) !== normalizeDiffVal(toVal)) {
      changes.push({
        field,
        label,
        from: fromVal ?? null,
        to: toVal ?? null,
      });
    }
  }
  return changes;
}

/**
 * Builds a concise human-readable summary from structured field diffs.
 * Example: "Order #2094ACAE: Order Status (Pending → Paid), Payment Status (Pending → Paid)"
 */
export function formatDiffSummary(
  prefix: string,
  changes: ActivityChange[],
  fallback?: string
): string {
  if (!changes || changes.length === 0) {
    return fallback || prefix;
  }
  const top = changes
    .slice(0, 3)
    .map((c) => `${c.label}: ${formatReadableVal(c.from)} → ${formatReadableVal(c.to)}`)
    .join(' | ');
  const extra = changes.length > 3 ? ` (+${changes.length - 3} more)` : '';
  return `${prefix} — ${top}${extra}`;
}

export interface LogActionParams {
  userId?: string;
  userName?: string;
  userEmail?: string;
  role?: string;
  action: string;
  resource: string;
  resourceId?: string;
  summary?: string;
  method?: string;
  changes?: ActivityChange[];
  details?: Record<string, unknown>;
  success?: boolean;
  errorMessage?: string;
}

/**
 * Logs an action to the ActivityLog collection.
 * Safe and non-throwing: never breaks the main request flow.
 */
export async function logActivity(params: LogActionParams): Promise<void> {
  try {
    await dbConnect();

    let ip: string | undefined;
    let userAgent: string | undefined;

    try {
      const headersList = await headers();
      const rawIp = headersList.get('x-forwarded-for') ?? headersList.get('x-real-ip') ?? undefined;
      ip = rawIp ? rawIp.split(',')[0].trim() : undefined;
      userAgent = headersList.get('user-agent') ?? undefined;
    } catch {
      // headers() may not be available in all contexts
    }

    const normalizedRole =
      params.role === 'warehouse_manager' ? 'store_manager' : params.role;

    await ActivityLog.create({
      userId: params.userId,
      userName: params.userName,
      userEmail: params.userEmail,
      role: normalizedRole,
      action: params.action,
      resource: params.resource,
      resourceId: params.resourceId,
      summary: params.summary,
      method: params.method,
      changes: params.changes && params.changes.length > 0 ? params.changes : undefined,
      details: params.details,
      ip,
      userAgent,
      device: parseUserAgentShort(userAgent),
      success: params.success ?? true,
      errorMessage: params.errorMessage,
    });
  } catch (err) {
    console.error('[ActivityLogger] Failed to write activity log:', err);
  }
}

/**
 * Logs a Mother Shop staff action only if the session user has a staff role
 * (super_admin, admin, manager, moderator, store_manager).
 */
export async function logStaffActivity(
  session: any,
  params: Omit<LogActionParams, 'userId' | 'userName' | 'userEmail' | 'role'>
): Promise<void> {
  const user = session?.user;
  const role = user?.role as string | undefined;
  if (!user || !isMotherStaffRole(role)) return;

  await logActivity({
    ...params,
    userId: user.id || user._id,
    userName: user.name || undefined,
    userEmail: user.email || undefined,
    role,
  });
}

// Predefined action constants for consistency
export const ACTIONS = {
  // Auth
  LOGIN: 'LOGIN',
  LOGOUT: 'LOGOUT',
  // Product
  CREATE_PRODUCT: 'CREATE_PRODUCT',
  UPDATE_PRODUCT: 'UPDATE_PRODUCT',
  DELETE_PRODUCT: 'DELETE_PRODUCT',
  BULK_PRODUCT: 'BULK_PRODUCT',
  SYNC_PRODUCT: 'SYNC_PRODUCT',
  // Catalog (Category / Brand / Combo)
  CREATE_CATEGORY: 'CREATE_CATEGORY',
  UPDATE_CATEGORY: 'UPDATE_CATEGORY',
  DELETE_CATEGORY: 'DELETE_CATEGORY',
  CREATE_BRAND: 'CREATE_BRAND',
  UPDATE_BRAND: 'UPDATE_BRAND',
  DELETE_BRAND: 'DELETE_BRAND',
  CREATE_COMBO: 'CREATE_COMBO',
  UPDATE_COMBO: 'UPDATE_COMBO',
  DELETE_COMBO: 'DELETE_COMBO',
  // Order
  CREATE_ORDER: 'CREATE_ORDER',
  UPDATE_ORDER: 'UPDATE_ORDER',
  UPDATE_ORDER_STATUS: 'UPDATE_ORDER_STATUS',
  BULK_ORDER: 'BULK_ORDER',
  CANCEL_ORDER: 'CANCEL_ORDER',
  DELETE_ORDER: 'DELETE_ORDER',
  // Courier
  BOOK_COURIER: 'BOOK_COURIER',
  COURIER_RETURN: 'COURIER_RETURN',
  ROTATE_WEBHOOK: 'ROTATE_WEBHOOK',
  // Reseller & Payout
  CREATE_RESELLER: 'CREATE_RESELLER',
  APPROVE_RESELLER: 'APPROVE_RESELLER',
  SUSPEND_RESELLER: 'SUSPEND_RESELLER',
  UPDATE_RESELLER: 'UPDATE_RESELLER',
  DELETE_RESELLER: 'DELETE_RESELLER',
  RELEASE_PAYOUT: 'RELEASE_PAYOUT',
  REQUEST_PAYOUT: 'REQUEST_PAYOUT',
  // User
  CREATE_USER: 'CREATE_USER',
  UPDATE_USER_ROLE: 'UPDATE_USER_ROLE',
  DELETE_USER: 'DELETE_USER',
  // Settings & Marketing
  UPDATE_SETTINGS: 'UPDATE_SETTINGS',
  UPDATE_SYSTEM_DESIGN: 'UPDATE_SYSTEM_DESIGN',
  CREATE_COUPON: 'CREATE_COUPON',
  UPDATE_COUPON: 'UPDATE_COUPON',
  DELETE_COUPON: 'DELETE_COUPON',
  // CMS / Blogs / Landing Pages
  CREATE_CONTENT: 'CREATE_CONTENT',
  UPDATE_CONTENT: 'UPDATE_CONTENT',
  DELETE_CONTENT: 'DELETE_CONTENT',
  // Accounting & Suppliers
  CREATE_FINANCE: 'CREATE_FINANCE',
  UPDATE_FINANCE: 'UPDATE_FINANCE',
  DELETE_FINANCE: 'DELETE_FINANCE',
  CREATE_SUPPLIER: 'CREATE_SUPPLIER',
  UPDATE_SUPPLIER: 'UPDATE_SUPPLIER',
  DELETE_SUPPLIER: 'DELETE_SUPPLIER',
} as const;
