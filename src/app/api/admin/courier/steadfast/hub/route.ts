import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { auth } from '@/auth';
import connectToDatabase from '@/lib/db';
import GlobalSettings from '@/models/GlobalSettings';
import Order from '@/models/Order';
import {
  getSteadfastAccounts,
  resolveSteadfastAccount,
  getWarehousesForManager,
} from '@/lib/steadfastAccounts';
import {
  getSteadfastBalance,
  getSteadfastPayments,
  getSteadfastReturnRequests,
  createSteadfastReturnRequest,
} from '@/lib/steadfast';

export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    const role = (session?.user as any)?.role;
    if (
      !session?.user ||
      !['admin', 'super_admin', 'manager', 'moderator', 'warehouse_manager'].includes(role)
    ) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    await connectToDatabase();
    const settingsDoc = await GlobalSettings.findOne().sort({ updatedAt: -1 });
    const courierConfig = settingsDoc?.courierConfig;
    const isWarehouseManager = role === 'warehouse_manager';
    const allSteadfastAccounts = getSteadfastAccounts(courierConfig);
    const accounts = isWarehouseManager
      ? getWarehousesForManager(courierConfig, session.user.id).filter(
          (w) => Boolean(w.apiKey && w.secretKey)
        )
      : allSteadfastAccounts;

    const searchParams = req.nextUrl.searchParams;
    const type = searchParams.get('type') || 'overview';
    const accountId = searchParams.get('accountId') || '';

    const origin =
      process.env.NEXT_PUBLIC_SITE_URL ||
      (process.env.NEXT_PUBLIC_ROOT_DOMAIN ? `https://www.${process.env.NEXT_PUBLIC_ROOT_DOMAIN}` : req.nextUrl.origin);
    const webhookUrl = `${origin.replace(/\/+$/, '')}/api/webhooks/steadfast`;

    if (accounts.length === 0) {
      return NextResponse.json({
        accounts: [],
        balances: [],
        payments: [],
        returns: [],
        webhook: {
          url: webhookUrl,
          hasToken: Boolean(courierConfig?.steadfastWebhookToken),
          token: ['admin', 'super_admin'].includes(role) ? (courierConfig?.steadfastWebhookToken || '') : '',
        },
        message: 'No Steadfast accounts configured in Settings > Courier.',
      });
    }

    if (type === 'overview') {
      const balances = await Promise.all(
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
      );

      return NextResponse.json({
        accounts: accounts.map((a) => ({
          id: a.id,
          name: a.name,
          isDefault: Boolean(a.isDefault),
          managerName: a.managerName || '',
        })),
        balances,
        webhook: {
          url: webhookUrl,
          hasToken: Boolean(courierConfig?.steadfastWebhookToken),
          token: ['admin', 'super_admin'].includes(role) ? (courierConfig?.steadfastWebhookToken || '') : '',
        },
      });
    }

    const targetAccount = isWarehouseManager
      ? (accountId ? accounts.find((a) => a.id === accountId) : accounts[0]) || null
      : resolveSteadfastAccount(courierConfig, accountId);

    if (!targetAccount) {
      return NextResponse.json(
        {
          message: isWarehouseManager
            ? 'Forbidden: You can only view your assigned Steadfast warehouse.'
            : 'Selected Steadfast account not found.',
        },
        { status: isWarehouseManager ? 403 : 404 }
      );
    }

    if (type === 'payments') {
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
      !['admin', 'super_admin', 'manager', 'moderator', 'warehouse_manager'].includes(role)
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
      const newToken = `sfwh_${crypto.randomBytes(24).toString('hex')}`;
      settingsDoc.courierConfig = {
        ...(settingsDoc.courierConfig || {}),
        steadfastWebhookToken: newToken,
      };
      settingsDoc.markModified('courierConfig');
      await settingsDoc.save({ validateBeforeSave: false });

      return NextResponse.json({
        success: true,
        token: newToken,
        message: 'New Steadfast Webhook Bearer Token generated and saved.',
      });
    }

    if (action === 'create_return') {
      const { accountId, consignment_id, invoice, tracking_code, reason, orderId } = body;

      let targetAccountId = accountId ? String(accountId).trim() : '';

      // If orderId provided, enforce warehouse_manager isolation & auto-detect accountId
      if (orderId) {
        const order = await Order.findById(orderId).select('warehouseId shippingDetails shortId').lean() as any;
        if (!order) {
          return NextResponse.json({ message: 'Order not found.' }, { status: 404 });
        }
        const orderWhId = order.shippingDetails?.courierAccountId || order.warehouseId || '';
        if (role === 'warehouse_manager') {
          const myWhs = getWarehousesForManager(settingsDoc.courierConfig, session.user.id);
          const myIds = new Set(myWhs.map((w) => w.id));
          if (!orderWhId || !myIds.has(orderWhId)) {
            return NextResponse.json({ message: 'Forbidden: Order belongs to another warehouse.' }, { status: 403 });
          }
          targetAccountId = orderWhId;
        } else if (!targetAccountId) {
          targetAccountId = orderWhId;
        }
      } else if (role === 'warehouse_manager') {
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
