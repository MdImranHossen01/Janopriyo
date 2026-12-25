import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import connectToDatabase from '@/lib/db';
import GlobalSettings from '@/models/GlobalSettings';
import Order from '@/models/Order';
import ResellerOrder from '@/models/ResellerOrder';

const PATHAO_INTEGRATION_SECRET = 'f3992ecc-59da-4cbe-a049-a13da2018d51';

function timingSafeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Real-Time Pathao Courier Webhook Endpoint
 * Configure in Pathao Merchant Panel -> Developer API -> Webhook Integration:
 *   Callback URL: https://<your-domain>/api/webhooks/pathao
 *   Secret: copied from Admin -> Courier Hub -> Pathao -> Webhook Sync
 */
export async function POST(req: NextRequest) {
  try {
    const payload = await req.json().catch(() => null);
    if (!payload || typeof payload !== 'object') {
      return NextResponse.json({ status: 'error', message: 'Invalid JSON payload.' }, { status: 400 });
    }

    // Pathao webhook integration verification handshake (respond immediately without DB overhead)
    // Pathao requires HTTP 202 + exact header X-Pathao-Merchant-Webhook-Integration-Secret: f3992ecc-59da-4cbe-a049-a13da2018d51
    const eventName = String(payload.event || '').toLowerCase().trim();
    if (eventName === 'webhook_integration') {
      return NextResponse.json(
        { status: 'success', message: 'Pathao webhook verified.' },
        {
          status: 202,
          headers: {
            'X-Pathao-Merchant-Webhook-Integration-Secret': PATHAO_INTEGRATION_SECRET,
          },
        }
      );
    }

    await connectToDatabase();

    const settings = await GlobalSettings.findOne().select('courierConfig').lean() as any;
    const expectedSecret = String(settings?.courierConfig?.pathaoWebhookSecret || '').trim();

    const incomingSig =
      req.headers.get('x-pathao-signature') ||
      req.headers.get('X-PATHAO-Signature') ||
      '';

    // Authenticate normal webhook events if secret is configured
    if (expectedSecret) {
      if (!incomingSig || !timingSafeEquals(incomingSig.trim(), expectedSecret)) {
        return NextResponse.json(
          { status: 'error', message: 'Invalid or missing X-PATHAO-Signature.' },
          { status: 401 }
        );
      }
    }

    const consignmentId = payload.consignment_id != null ? String(payload.consignment_id).trim() : '';
    const merchantOrderId = payload.merchant_order_id != null ? String(payload.merchant_order_id).trim() : '';
    const rawStatus = String(payload.order_status || payload.status || eventName || '').trim();

    if (!consignmentId && !merchantOrderId) {
      return NextResponse.json(
        { status: 'success', message: 'Webhook acknowledged.' },
        {
          status: 202,
          headers: {
            'X-Pathao-Merchant-Webhook-Integration-Secret': PATHAO_INTEGRATION_SECRET,
          },
        }
      );
    }

    const matchConditions: any[] = [];
    if (consignmentId) {
      matchConditions.push({ 'shippingDetails.consignmentId': consignmentId });
      matchConditions.push({ 'shippingDetails.trackingId': consignmentId });
    }
    if (merchantOrderId) {
      matchConditions.push({ shortId: merchantOrderId });
    }

    const order = await Order.findOne({ $or: matchConditions, deletedAt: null });
    if (!order) {
      return NextResponse.json(
        { status: 'success', message: 'Webhook received (no matching local order found).' },
        {
          status: 202,
          headers: {
            'X-Pathao-Merchant-Webhook-Integration-Secret': PATHAO_INTEGRATION_SECRET,
          },
        }
      );
    }

    const normalized = rawStatus.toLowerCase().replace(/[-_]/g, ' ').trim();
    const existingShipping = order.shippingDetails || ({} as any);
    const existingUpdates: any[] = Array.isArray(existingShipping.trackingUpdates)
      ? [...existingShipping.trackingUpdates]
      : [];
    const pathaoMsg = String(payload.reason || payload.message || rawStatus || '').trim();
    if (pathaoMsg) {
      const lastEntry = existingUpdates[existingUpdates.length - 1];
      if (!lastEntry || lastEntry.message !== pathaoMsg) {
        existingUpdates.push({
          message: pathaoMsg.slice(0, 240),
          status: rawStatus || undefined,
          timestamp: new Date(),
        });
      }
    }
    order.shippingDetails = {
      ...existingShipping,
      courierName: existingShipping.courierName || 'Pathao',
      ...(consignmentId ? { consignmentId } : {}),
      ...(rawStatus ? { courierStatus: rawStatus } : {}),
      trackingUpdates: existingUpdates.slice(-20),
    };

    if (
      normalized === 'delivered' ||
      normalized === 'order.delivered' ||
      normalized.includes('partial deliver')
    ) {
      order.status = 'Delivered';
      if (order.paymentMethod === 'COD' && order.paymentStatus !== 'Paid') {
        order.paymentStatus = 'Paid';
      }
    } else if (
      normalized.includes('cancel') ||
      normalized.includes('return') ||
      normalized.includes('failed')
    ) {
      if (order.status !== 'Delivered') {
        order.status = 'Cancelled';
      }
    } else if (normalized.includes('hold')) {
      if (order.status !== 'Delivered' && order.status !== 'Cancelled') {
        order.status = 'Hold';
      }
    }

    await order.save();

    await ResellerOrder.updateMany(
      { motherOrderId: order._id },
      {
        $set: {
          shippingDetails: order.shippingDetails,
          status: order.status,
          paymentStatus: order.paymentStatus,
        },
      }
    );

    return NextResponse.json(
      { status: 'success', message: 'Pathao webhook received successfully.' },
      {
        status: 202,
        headers: {
          'X-Pathao-Merchant-Webhook-Integration-Secret': PATHAO_INTEGRATION_SECRET,
        },
      }
    );
  } catch (error: any) {
    console.error('[Pathao Webhook Error]:', error);
    return NextResponse.json(
      { status: 'error', message: error.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}
