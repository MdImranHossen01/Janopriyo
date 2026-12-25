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
