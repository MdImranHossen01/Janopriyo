import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import connectToDatabase from '@/lib/db';
import GlobalSettings from '@/models/GlobalSettings';
import Order from '@/models/Order';
import ResellerOrder from '@/models/ResellerOrder';

function timingSafeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Real-Time Steadfast Courier Webhook Endpoint
 * Configure in Steadfast Merchant Dashboard -> API -> Webhook:
 *   URL: https://<your-domain>/api/webhooks/steadfast
 *   Auth Token (Bearer): copied from Admin -> Steadfast Hub
 */
export async function POST(req: NextRequest) {
  try {
    await connectToDatabase();

    const settings = await GlobalSettings.findOne().select('courierConfig').lean() as any;
    const expectedToken = String(settings?.courierConfig?.steadfastWebhookToken || '').trim();

    if (expectedToken) {
      const authHeader = req.headers.get('authorization') || req.headers.get('Authorization') || '';
      const providedToken = authHeader.replace(/^Bearer\s+/i, '').trim();
      if (!providedToken || !timingSafeEquals(providedToken, expectedToken)) {
        return NextResponse.json(
          { status: 'error', message: 'Invalid or missing Bearer token.' },
          { status: 401 }
        );
      }
    }

    const payload = await req.json().catch(() => null);
    if (!payload || typeof payload !== 'object') {
      return NextResponse.json(
        { status: 'error', message: 'Invalid JSON payload.' },
        { status: 400 }
      );
    }

    const consignmentId = payload.consignment_id != null ? String(payload.consignment_id).trim() : '';
    const invoice = payload.invoice != null ? String(payload.invoice).trim() : '';
    const rawStatus = String(payload.status || payload.delivery_status || '').trim();
    const trackingMessage = String(payload.tracking_message || '').trim();

    if (!consignmentId && !invoice) {
      return NextResponse.json(
        { status: 'success', message: 'Webhook acknowledged (no consignment_id or invoice).' },
        { status: 200 }
      );
    }

    const matchConditions: any[] = [];
    if (consignmentId) {
      matchConditions.push({ 'shippingDetails.consignmentId': consignmentId });
    }
    if (invoice) {
      matchConditions.push({ shortId: invoice });
    }

    const order = await Order.findOne({
      $or: matchConditions,
      deletedAt: null,
    });

    if (!order) {
      return NextResponse.json(
        { status: 'success', message: 'Webhook received (no matching local order found).' },
        { status: 200 }
      );
    }

    const normalized = rawStatus.toLowerCase();
    const existingShipping = order.shippingDetails || ({} as any);
    const existingUpdates: any[] = Array.isArray(existingShipping.trackingUpdates)
      ? [...existingShipping.trackingUpdates]
      : [];
    const noteText = trackingMessage || (rawStatus ? `Status updated: ${rawStatus}` : '');
    if (noteText) {
      const lastEntry = existingUpdates[existingUpdates.length - 1];
      if (!lastEntry || lastEntry.message !== noteText || lastEntry.status !== rawStatus) {
        existingUpdates.push({
          message: noteText.slice(0, 240),
          status: rawStatus || undefined,
          timestamp: new Date(),
        });
      }
    }
    order.shippingDetails = {
      ...existingShipping,
      courierName: existingShipping.courierName || 'Steadfast',
      ...(consignmentId ? { consignmentId } : {}),
      ...(rawStatus ? { courierStatus: rawStatus } : {}),
      trackingUpdates: existingUpdates.slice(-20),
    };

    if (normalized === 'delivered' || normalized === 'partial_delivered' || normalized === 'partial delivered') {
      order.status = 'Delivered';
      if (order.paymentMethod === 'COD' && order.paymentStatus !== 'Paid') {
        order.paymentStatus = 'Paid';
      }
    } else if (
      normalized.includes('cancel') ||
      normalized.includes('return')
    ) {
      if (order.status !== 'Delivered') {
        order.status = 'Cancelled';
      }
    } else if (normalized === 'hold') {
      if (order.status !== 'Delivered' && order.status !== 'Cancelled') {
        order.status = 'Hold';
      }
    }

    if (trackingMessage) {
      const existingNote = order.systemNote || '';
      const snippet = `[Steadfast] ${trackingMessage}`.slice(0, 180);
      if (!existingNote.includes(snippet)) {
        order.systemNote = existingNote ? `${existingNote}\n${snippet}` : snippet;
      }
    }

    await order.save();

    // Sync status & shippingDetails to ResellerOrder if applicable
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
      { status: 'success', message: 'Webhook received successfully.' },
      { status: 200 }
    );
  } catch (error: any) {
    console.error('[Steadfast Webhook Error]:', error);
    return NextResponse.json(
      { status: 'error', message: error.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}
