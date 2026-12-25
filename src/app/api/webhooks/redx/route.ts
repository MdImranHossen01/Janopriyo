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
 * Real-Time RedX Courier Webhook Endpoint
 * Configure in RedX Merchant Panel -> Developer API -> Webhook:
 *   Callback URL: https://<your-domain>/api/webhooks/redx?token=<YOUR_TOKEN>
 */
export async function POST(req: NextRequest) {
  try {
    await connectToDatabase();

    const settings = await GlobalSettings.findOne().select('courierConfig').lean() as any;
    const expectedToken = String(settings?.courierConfig?.redxWebhookToken || '').trim();

    if (expectedToken) {
      const queryToken = req.nextUrl.searchParams.get('token') || '';
      const authHeader = req.headers.get('authorization') || req.headers.get('Authorization') || '';
      const bearerToken = authHeader.replace(/^Bearer\s+/i, '').trim();
      const providedToken = (queryToken || bearerToken).trim();
      if (!providedToken || !timingSafeEquals(providedToken, expectedToken)) {
        return NextResponse.json(
          { status: 'error', message: 'Invalid or missing webhook token.' },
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

    const trackingNumber = payload.tracking_number != null ? String(payload.tracking_number).trim() : '';
    const invoiceNumber = payload.invoice_number != null ? String(payload.invoice_number).trim() : '';
    const rawStatus = String(payload.status || '').trim();
    const messageEn = String(payload.message_en || '').trim();

    if (!trackingNumber && !invoiceNumber) {
      return NextResponse.json(
        { status: 'success', message: 'Webhook acknowledged.' },
        { status: 200 }
      );
    }

    const matchConditions: any[] = [];
    if (trackingNumber) {
      matchConditions.push({ 'shippingDetails.trackingId': trackingNumber });
      matchConditions.push({ 'shippingDetails.consignmentId': trackingNumber });
    }
    if (invoiceNumber) {
      matchConditions.push({ shortId: invoiceNumber });
    }

    const order = await Order.findOne({ $or: matchConditions, deletedAt: null });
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
    const redxMsg = messageEn || (rawStatus ? `Status updated: ${rawStatus}` : '');
    if (redxMsg) {
      const lastEntry = existingUpdates[existingUpdates.length - 1];
      if (!lastEntry || lastEntry.message !== redxMsg) {
        existingUpdates.push({
          message: redxMsg.slice(0, 240),
          status: rawStatus || undefined,
          timestamp: new Date(),
        });
      }
    }
    order.shippingDetails = {
      ...existingShipping,
      courierName: existingShipping.courierName || 'RedX',
      ...(trackingNumber ? { trackingId: trackingNumber, consignmentId: existingShipping.consignmentId || trackingNumber } : {}),
      ...(rawStatus ? { courierStatus: rawStatus } : {}),
      trackingUpdates: existingUpdates.slice(-20),
    };

    if (normalized === 'delivered' || normalized === 'paid') {
      order.status = 'Delivered';
      if (order.paymentMethod === 'COD' && order.paymentStatus !== 'Paid') {
        order.paymentStatus = 'Paid';
      }
    } else if (
      normalized === 'returned' ||
      normalized === 'agent-returning' ||
      normalized.includes('cancel') ||
      normalized.includes('return')
    ) {
      if (order.status !== 'Delivered') {
        order.status = 'Cancelled';
      }
    } else if (normalized === 'agent-hold' || normalized.includes('hold')) {
      if (order.status !== 'Delivered' && order.status !== 'Cancelled') {
        order.status = 'Hold';
      }
    }

    if (messageEn) {
      const existingNote = order.systemNote || '';
      const snippet = `[RedX] ${messageEn}`.slice(0, 180);
      if (!existingNote.includes(snippet)) {
        order.systemNote = existingNote ? `${existingNote}\n${snippet}` : snippet;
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
      { status: 'success', message: 'RedX webhook received successfully.' },
      { status: 200 }
    );
  } catch (error: any) {
    console.error('[RedX Webhook Error]:', error);
    return NextResponse.json(
      { status: 'error', message: error.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}
