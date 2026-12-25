import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { auth } from '@/auth';
import connectToDatabase from '@/lib/db';
import { logStaffActivity, ACTIONS } from '@/lib/activityLogger';
import GlobalSettings from '@/models/GlobalSettings';
import Order from '@/models/Order';
import {
  getSteadfastAccounts,
  getWarehouses,
  resolveSteadfastAccount,
  getWarehousesForManager,
  hasAnyRedxConfig,
} from '@/lib/steadfastAccounts';
import {
  getSteadfastBalance,
  getSteadfastPayments,
  getSteadfastReturnRequests,
  createSteadfastReturnRequest,
} from '@/lib/steadfast';

type CourierProviderKey = 'steadfast' | 'pathao' | 'redx';

async function computeSteadfastParcelStats(params: {
  provider: CourierProviderKey;
  accounts: { id: string; name: string; isDefault?: boolean }[];
  isWarehouseManager: boolean;
  from?: string;
  to?: string;
}) {
  const { provider, accounts, isWarehouseManager, from, to } = params;
  const defaultAccountId = (accounts.find((a) => a.isDefault) || accounts[0])?.id || 'default';
  const accountIds = accounts.map((a) => a.id);

  const courierRegex =
    provider === 'pathao'
      ? /^pathao/i
      : provider === 'redx'
      ? /^redx/i
      : /^steadfast/i;

  const match: any = {
    deletedAt: null,
    'shippingDetails.consignmentId': { $exists: true, $nin: [null, ''] },
    'shippingDetails.courierName': { $regex: courierRegex },
  };

  if (from || to) {
    match.createdAt = {};
    if (from) {
      const start = new Date(from);
      if (!isNaN(start.getTime())) {
        start.setHours(0, 0, 0, 0);
        match.createdAt.$gte = start;
      }
    }
    if (to) {
      const end = new Date(to);
      if (!isNaN(end.getTime())) {
        end.setHours(23, 59, 59, 999);
        match.createdAt.$lte = end;
      }
    }
    if (Object.keys(match.createdAt).length === 0) {
      delete match.createdAt;
    }
  }

  if (isWarehouseManager) {
    match.$or = [
      { 'shippingDetails.courierAccountId': { $in: accountIds } },
      { warehouseId: { $in: accountIds } },
    ];
  }

  const orders = await Order.find(match)
    .select(
      '_id shortId status paymentStatus totalAmount createdAt warehouseId shippingAddress.fullName shippingAddress.phone shippingDetails'
    )
    .sort({ createdAt: -1 })
    .limit(5000)
    .lean();

  const buckets = new Map<
    string,
    {
      id: string;
      name: string;
      total: number;
      totalCod: number;
      inTransitCod: number;
      deliveredCod: number;
      cancelledCod: number;
      inReview: number;
      pending: number;
      delivered: number;
      hold: number;
      cancelled: number;
      other: number;
      delayedCount: number;
      successRate: number | null;
    }
  >();

  for (const acc of accounts) {
    buckets.set(acc.id, {
      id: acc.id,
      name: acc.name,
      total: 0,
      totalCod: 0,
      inTransitCod: 0,
      deliveredCod: 0,
      cancelledCod: 0,
      inReview: 0,
      pending: 0,
      delivered: 0,
      hold: 0,
      cancelled: 0,
      other: 0,
      delayedCount: 0,
      successRate: null,
    });
  }

  const totals = {
    total: 0,
    totalCod: 0,
    inTransitCod: 0,
    deliveredCod: 0,
    cancelledCod: 0,
    inReview: 0,
    pending: 0,
    delivered: 0,
    hold: 0,
    cancelled: 0,
    other: 0,
    delayedCount: 0,
    successRate: null as number | null,
  };

  const delayedParcels: {
    orderId: string;
    shortId: string;
    warehouseId: string;
    warehouseName: string;
    customerName: string;
    phone: string;
    consignmentId: string;
    trackingUrl?: string;
    courierStatus: string;
    codAmount: number;
    daysOld: number;
  }[] = [];

  const nowMs = Date.now();
  const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

  for (const ord of orders as any[]) {
    const rawWhId = String(ord.shippingDetails?.courierAccountId || ord.warehouseId || '').trim();
    const whId = buckets.has(rawWhId) ? rawWhId : defaultAccountId;
    const bucket = buckets.get(whId);
    if (!bucket) continue;

    const orderAmount = Number(ord.totalAmount) || 0;
    const cod = ord.paymentStatus === 'Paid' ? 0 : orderAmount;
    const cs = String(ord.shippingDetails?.courierStatus || '').toLowerCase().trim();
    const orderStatus = String(ord.status || '').toLowerCase().trim();

    bucket.total += 1;
    bucket.totalCod += cod;
    totals.total += 1;
    totals.totalCod += cod;

    if (cs.includes('deliver') || orderStatus === 'delivered') {
      bucket.delivered += 1;
      bucket.deliveredCod += orderAmount;
      totals.delivered += 1;
      totals.deliveredCod += orderAmount;
    } else if (cs.includes('cancel') || cs.includes('return') || orderStatus === 'cancelled') {
      bucket.cancelled += 1;
      bucket.cancelledCod += orderAmount;
      totals.cancelled += 1;
      totals.cancelledCod += orderAmount;
    } else {
      // Active / In-Transit parcel
      bucket.inTransitCod += cod;
      totals.inTransitCod += cod;

      if (cs === 'in_review' || cs === 'in review') {
        bucket.inReview += 1;
        totals.inReview += 1;
      } else if (cs === 'hold' || orderStatus === 'hold') {
        bucket.hold += 1;
        totals.hold += 1;
      } else if (!cs || cs === 'pending' || cs === 'created' || cs === 'approval_pending' || cs === 'unknown') {
        bucket.pending += 1;
        totals.pending += 1;
      } else {
        bucket.other += 1;
        totals.other += 1;
      }

      // Check if stuck > 3 days
      const createdMs = ord.createdAt ? new Date(ord.createdAt).getTime() : 0;
      if (createdMs > 0 && nowMs - createdMs > THREE_DAYS_MS) {
        bucket.delayedCount += 1;
        totals.delayedCount += 1;
        if (delayedParcels.length < 20) {
          delayedParcels.push({
            orderId: String(ord._id),
            shortId: ord.shortId || String(ord._id).slice(-8).toUpperCase(),
            warehouseId: whId,
            warehouseName: bucket.name,
            customerName: ord.shippingAddress?.fullName || 'Customer',
            phone: ord.shippingAddress?.phone || '',
            consignmentId: String(ord.shippingDetails?.consignmentId || ''),
            trackingUrl:
              ord.shippingDetails?.trackingUrl ||
              (provider === 'steadfast' && ord.shippingDetails?.trackingId
                ? `https://steadfast.com.bd/t/${ord.shippingDetails.trackingId}`
                : provider === 'redx' && ord.shippingDetails?.trackingId
                ? `https://redx.com.bd/track-parcel/?trackingId=${ord.shippingDetails.trackingId}`
                : undefined),
            courierStatus: ord.shippingDetails?.courierStatus || ord.status || 'pending',
            codAmount: cod,
            daysOld: Math.floor((nowMs - createdMs) / (24 * 60 * 60 * 1000)),
          });
        }
      }
    }
  }

  for (const b of buckets.values()) {
    const finalized = b.delivered + b.cancelled;
    b.successRate = finalized > 0 ? Math.round((b.delivered / finalized) * 1000) / 10 : null;
  }
  const totalFinalized = totals.delivered + totals.cancelled;
  totals.successRate = totalFinalized > 0 ? Math.round((totals.delivered / totalFinalized) * 1000) / 10 : null;

  return {
    totals,
    byWarehouse: Array.from(buckets.values()),
    delayedParcels,
  };
}

export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    const role = (session?.user as any)?.role;
    if (
      !session?.user ||
      !['admin', 'super_admin', 'manager', 'moderator', 'store_manager'].includes(role)
    ) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    await connectToDatabase();
    const settingsDoc = await GlobalSettings.findOne().sort({ updatedAt: -1 });
    const courierConfig = settingsDoc?.courierConfig;
    const isWarehouseManager = role === 'store_manager';

    const searchParams = req.nextUrl.searchParams;
    const rawProvider = (searchParams.get('provider') || 'steadfast').toLowerCase();
    const provider: CourierProviderKey =
      rawProvider === 'pathao' || rawProvider === 'redx' ? rawProvider : 'steadfast';
    const type = searchParams.get('type') || 'overview';
    const accountId = searchParams.get('accountId') || '';
    const fromDate = searchParams.get('from') || '';
    const toDate = searchParams.get('to') || '';

    const allSteadfastAccounts = getSteadfastAccounts(courierConfig);
    const allWarehouses = getWarehouses(courierConfig);
    const configuredProviders = {
      steadfast: allSteadfastAccounts.length > 0,
      pathao: Boolean(courierConfig?.pathao?.apiToken),
      redx: hasAnyRedxConfig(courierConfig),
    };

    const accounts =
      provider === 'steadfast'
        ? isWarehouseManager
          ? getWarehousesForManager(courierConfig, session.user.id).filter(
              (w) => Boolean(w.apiKey && w.secretKey)
            )
          : allSteadfastAccounts
        : isWarehouseManager
        ? getWarehousesForManager(courierConfig, session.user.id)
        : allWarehouses.length > 0
        ? allWarehouses
        : [
            {
              id: 'default',
              name: provider === 'pathao' ? 'Default Pathao Store' : 'Default RedX Store',
              apiKey: '',
              secretKey: '',
              isDefault: true,
              managerUserId: '',
              managerName: '',
              pathaoStoreId: courierConfig?.pathao?.storeId || '',
              redxPickupStoreId: '',
            },
          ];

    const origin =
      process.env.NEXT_PUBLIC_SITE_URL ||
      (process.env.NEXT_PUBLIC_ROOT_DOMAIN ? `https://www.${process.env.NEXT_PUBLIC_ROOT_DOMAIN}` : req.nextUrl.origin);
    const cleanOrigin = origin.replace(/\/+$/, '');
    const isAdminOrSuper = ['admin', 'super_admin'].includes(role);
    const webhookTokenForProvider =
      provider === 'pathao'
        ? courierConfig?.pathaoWebhookSecret || ''
        : provider === 'redx'
        ? courierConfig?.redxWebhookToken || ''
        : courierConfig?.steadfastWebhookToken || '';
    const webhookBaseUrl = `${cleanOrigin}/api/webhooks/${provider}`;
    const webhookUrl =
      provider === 'redx' && webhookTokenForProvider
        ? `${webhookBaseUrl}?token=${webhookTokenForProvider}`
        : webhookBaseUrl;

    if (accounts.length === 0 || (provider === 'pathao' && !configuredProviders.pathao) || (provider === 'redx' && !configuredProviders.redx)) {
      return NextResponse.json({
        provider,
        configuredProviders,
        accounts: [],
        balances: [],
        payments: [],
        returns: [],
        shipments: [],
        webhook: {
          url: webhookUrl,
          hasToken: Boolean(webhookTokenForProvider),
          token: isAdminOrSuper ? webhookTokenForProvider : '',
        },
        message: `No ${provider.toUpperCase()} credentials configured in Settings > Courier.`,
      });
    }

    if (type === 'overview') {
      const [balances, stats] = await Promise.all([
        provider === 'steadfast'
          ? Promise.all(
              accounts.map(async (acc) => {
                const res = await getSteadfastBalance({ apiKey: acc.apiKey, secretKey: acc.secretKey });
                return {
                  id: acc.id,
                  name: acc.name,
                  isDefault: Boolean(acc.isDefault),
                  managerName: acc.managerName || '',
                  success: res.success,
                  balance: res.balance,
                  message: res.message || '',
                };
              })
            )
          : Promise.resolve([]),
        computeSteadfastParcelStats({
          provider,
          accounts,
          isWarehouseManager,
          from: fromDate || undefined,
          to: toDate || undefined,
        }),
      ]);

      return NextResponse.json({
        provider,
        configuredProviders,
        accounts: accounts.map((a) => ({
          id: a.id,
          name: a.name,
          isDefault: Boolean(a.isDefault),
          managerName: a.managerName || '',
          pathaoStoreId: a.pathaoStoreId || '',
          redxPickupStoreId: a.redxPickupStoreId || '',
        })),
        balances,
        stats,
        webhook: {
          url: webhookUrl,
          hasToken: Boolean(webhookTokenForProvider),
          token: isAdminOrSuper ? webhookTokenForProvider : '',
        },
      });
    }

    if (type === 'stats') {
      const stats = await computeSteadfastParcelStats({
        provider,
        accounts,
        isWarehouseManager,
        from: fromDate || undefined,
        to: toDate || undefined,
      });
      return NextResponse.json({ provider, stats });
    }

    const targetAccount = isWarehouseManager
      ? (accountId ? accounts.find((a) => a.id === accountId) : accounts[0]) || null
      : (accountId ? accounts.find((a) => a.id === accountId) : accounts.find((a) => a.isDefault) || accounts[0]) || null;

    if (!targetAccount) {
      return NextResponse.json(
        {
          message: isWarehouseManager
            ? 'Forbidden: You can only view your assigned warehouse.'
            : 'Selected warehouse account not found.',
        },
        { status: isWarehouseManager ? 403 : 404 }
      );
    }

    if (type === 'payments') {
      if (provider !== 'steadfast') {
        return NextResponse.json({ accountId: targetAccount.id, accountName: targetAccount.name, success: true, payments: [] });
      }
      const res = await getSteadfastPayments({
        apiKey: targetAccount.apiKey,
        secretKey: targetAccount.secretKey,
      });
      return NextResponse.json({
        accountId: targetAccount.id,
        accountName: targetAccount.name,
        success: res.success,
        payments: res.payments,
        message: res.message || '',
      });
    }

    if (type === 'returns') {
      if (provider !== 'steadfast') {
        return NextResponse.json({ accountId: targetAccount.id, accountName: targetAccount.name, success: true, returns: [] });
      }
      const res = await getSteadfastReturnRequests({
        apiKey: targetAccount.apiKey,
        secretKey: targetAccount.secretKey,
      });
      return NextResponse.json({
        accountId: targetAccount.id,
        accountName: targetAccount.name,
        success: res.success,
        returns: res.returns,
        message: res.message || '',
      });
    }

    if (type === 'shipments') {
      const defaultAccId = (accounts.find((a) => a.isDefault) || accounts[0])?.id || 'default';
      const isTargetDefault = targetAccount.id === defaultAccId;
      const courierRegex =
        provider === 'pathao' ? /^pathao/i : provider === 'redx' ? /^redx/i : /^steadfast/i;
      const shipMatch: any = {
        deletedAt: null,
        'shippingDetails.consignmentId': { $exists: true, $nin: [null, ''] },
        'shippingDetails.courierName': { $regex: courierRegex },
      };

      if (isTargetDefault) {
        shipMatch.$or = [
          { 'shippingDetails.courierAccountId': targetAccount.id },
          { warehouseId: targetAccount.id },
          {
            $and: [
              { $or: [{ 'shippingDetails.courierAccountId': '' }, { 'shippingDetails.courierAccountId': { $exists: false } }, { 'shippingDetails.courierAccountId': null }] },
              { $or: [{ warehouseId: '' }, { warehouseId: { $exists: false } }, { warehouseId: null }] },
            ],
          },
        ];
      } else {
        shipMatch.$or = [
          { 'shippingDetails.courierAccountId': targetAccount.id },
          { warehouseId: targetAccount.id },
        ];
      }

      if (fromDate || toDate) {
        shipMatch.createdAt = {};
        if (fromDate) {
          const s = new Date(fromDate);
          if (!isNaN(s.getTime())) {
            s.setHours(0, 0, 0, 0);
            shipMatch.createdAt.$gte = s;
          }
        }
        if (toDate) {
          const e = new Date(toDate);
          if (!isNaN(e.getTime())) {
            e.setHours(23, 59, 59, 999);
            shipMatch.createdAt.$lte = e;
          }
        }
        if (Object.keys(shipMatch.createdAt).length === 0) delete shipMatch.createdAt;
      }

      const recentOrders = await Order.find(shipMatch)
        .select('_id shortId status paymentStatus totalAmount createdAt systemNote shippingAddress.fullName shippingAddress.phone shippingDetails')
        .sort({ createdAt: -1 })
        .limit(50)
        .lean();

      const shipments = (recentOrders as any[]).map((o) => {
        const updates = Array.isArray(o.shippingDetails?.trackingUpdates)
          ? o.shippingDetails.trackingUpdates
          : [];
        const latestUpdate = updates.length > 0 ? updates[updates.length - 1] : null;
        const legacyLines = String(o.systemNote || '')
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => /^\[(Steadfast|Pathao|RedX)\]/i.test(l));
        const latestTrackingNote =
          latestUpdate?.message ||
          (legacyLines.length > 0 ? legacyLines[legacyLines.length - 1] : '');

        return {
          orderId: String(o._id),
          shortId: o.shortId || String(o._id).slice(-8).toUpperCase(),
          customerName: o.shippingAddress?.fullName || 'Customer',
          phone: o.shippingAddress?.phone || '',
          consignmentId: String(o.shippingDetails?.consignmentId || ''),
          trackingId: String(o.shippingDetails?.trackingId || ''),
          trackingUrl:
            o.shippingDetails?.trackingUrl ||
            (provider === 'steadfast' && o.shippingDetails?.trackingId
              ? `https://steadfast.com.bd/t/${o.shippingDetails.trackingId}`
              : provider === 'redx' && o.shippingDetails?.trackingId
              ? `https://redx.com.bd/track-parcel/?trackingId=${o.shippingDetails.trackingId}`
              : ''),
          courierStatus: o.shippingDetails?.courierStatus || o.status || 'pending',
          orderStatus: o.status,
          deliveryNote: o.shippingDetails?.deliveryNote || '',
          latestTrackingNote,
          trackingUpdates: updates.slice(-5),
          codAmount: o.paymentStatus === 'Paid' ? 0 : Number(o.totalAmount) || 0,
          totalAmount: Number(o.totalAmount) || 0,
          createdAt: o.createdAt,
        };
      });

      return NextResponse.json({
        accountId: targetAccount.id,
        accountName: targetAccount.name,
        success: true,
        shipments,
      });
    }

    return NextResponse.json({ message: 'Invalid type parameter' }, { status: 400 });
  } catch (error: any) {
    console.error('[Steadfast Hub GET Error]:', error);
    return NextResponse.json({ message: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    const role = (session?.user as any)?.role;
    if (
      !session?.user ||
      !['admin', 'super_admin', 'manager', 'moderator', 'store_manager'].includes(role)
    ) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body.action || '');

    await connectToDatabase();
    const settingsDoc = await GlobalSettings.findOne().sort({ updatedAt: -1 });
    if (!settingsDoc) {
      return NextResponse.json({ message: 'Global settings not found.' }, { status: 404 });
    }

    if (action === 'generate_webhook_token') {
      if (!['admin', 'super_admin'].includes(role)) {
        return NextResponse.json({ message: 'Forbidden: Only Admin or Super Admin can rotate webhook token.' }, { status: 403 });
      }
      const rawProv = String(body.provider || 'steadfast').toLowerCase();
      const targetProvider: CourierProviderKey =
        rawProv === 'pathao' || rawProv === 'redx' ? rawProv : 'steadfast';
      const prefix = targetProvider === 'pathao' ? 'PtWh#' : targetProvider === 'redx' ? 'rxwh_' : 'sfwh_';
      const newToken =
        targetProvider === 'pathao'
          ? `${prefix}${crypto.randomBytes(16).toString('hex')}A9!`
          : `${prefix}${crypto.randomBytes(24).toString('hex')}`;
      const fieldKey =
        targetProvider === 'pathao'
          ? 'pathaoWebhookSecret'
          : targetProvider === 'redx'
          ? 'redxWebhookToken'
          : 'steadfastWebhookToken';
      settingsDoc.courierConfig = {
        ...(settingsDoc.courierConfig || {}),
        [fieldKey]: newToken,
      };
      settingsDoc.markModified('courierConfig');
      await settingsDoc.save({ validateBeforeSave: false });

      const origin =
        process.env.NEXT_PUBLIC_SITE_URL ||
        (process.env.NEXT_PUBLIC_ROOT_DOMAIN ? `https://www.${process.env.NEXT_PUBLIC_ROOT_DOMAIN}` : req.nextUrl.origin);
      const cleanOrigin = origin.replace(/\/+$/, '');
      const updatedUrl =
        targetProvider === 'redx'
          ? `${cleanOrigin}/api/webhooks/redx?token=${newToken}`
          : `${cleanOrigin}/api/webhooks/${targetProvider}`;

      await logStaffActivity(session, {
        action: ACTIONS.ROTATE_WEBHOOK,
        resource: 'Courier',
        method: 'POST',
        summary: `Generated new ${targetProvider.toUpperCase()} Webhook Secret`,
        details: { provider: targetProvider },
      });

      return NextResponse.json({
        success: true,
        provider: targetProvider,
        token: newToken,
        url: updatedUrl,
        message: `New ${targetProvider.toUpperCase()} Webhook token generated and saved.`,
      });
    }

    if (action === 'create_return') {
      const { accountId, consignment_id, invoice, tracking_code, reason, orderId } = body;

      let targetAccountId = accountId ? String(accountId).trim() : '';

      // If orderId provided, enforce store_manager isolation & auto-detect accountId
      if (orderId) {
        const order = await Order.findById(orderId).select('warehouseId shippingDetails shortId').lean() as any;
        if (!order) {
          return NextResponse.json({ message: 'Order not found.' }, { status: 404 });
        }
        const orderWhId = order.shippingDetails?.courierAccountId || order.warehouseId || '';
        if (role === 'store_manager') {
          const myWhs = getWarehousesForManager(settingsDoc.courierConfig, session.user.id);
          const myIds = new Set(myWhs.map((w) => w.id));
          if (!orderWhId || !myIds.has(orderWhId)) {
            return NextResponse.json({ message: 'Forbidden: Order belongs to another warehouse.' }, { status: 403 });
          }
          targetAccountId = orderWhId;
        } else if (!targetAccountId) {
          targetAccountId = orderWhId;
        }
      } else if (role === 'store_manager') {
        const myWhs = getWarehousesForManager(settingsDoc.courierConfig, session.user.id);
        const myIds = new Set(myWhs.map((w) => w.id));
        if (!targetAccountId || !myIds.has(targetAccountId)) {
          return NextResponse.json({ message: 'Forbidden: Select one of your assigned warehouses.' }, { status: 403 });
        }
      }

      const resolvedAccount = resolveSteadfastAccount(settingsDoc.courierConfig, targetAccountId);
      if (!resolvedAccount?.apiKey || !resolvedAccount?.secretKey) {
        return NextResponse.json({ message: 'Steadfast API credentials are not configured for this warehouse.' }, { status: 400 });
      }

      const result = await createSteadfastReturnRequest(
        {
          consignment_id: consignment_id ? String(consignment_id).trim() : undefined,
          invoice: invoice ? String(invoice).trim() : undefined,
          tracking_code: tracking_code ? String(tracking_code).trim() : undefined,
          reason: reason ? String(reason).trim() : undefined,
        },
        { apiKey: resolvedAccount.apiKey, secretKey: resolvedAccount.secretKey }
      );

      if (!result.success) {
        return NextResponse.json({ message: result.message || 'Return request failed.' }, { status: 400 });
      }

      // Optionally note the return request on the local order
      if (orderId) {
        await Order.updateOne(
          { _id: orderId },
          {
            $set: {
              'shippingDetails.courierStatus': 'return_requested',
            },
          }
        );
      }

      return NextResponse.json({
        success: true,
        message: result.message || 'Steadfast return request submitted.',
        data: result.data,
      });
    }

    return NextResponse.json({ message: 'Invalid action' }, { status: 400 });
  } catch (error: any) {
    console.error('[Steadfast Hub POST Error]:', error);
    return NextResponse.json({ message: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
