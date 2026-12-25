import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { logStaffActivity, ACTIONS } from '@/lib/activityLogger';
import connectToDatabase from '@/lib/db';
import Order from '@/models/Order';
import GlobalSettings from '@/models/GlobalSettings';
import { createSteadfastOrder } from '@/lib/steadfast';
import { resolveSteadfastAccount, getWarehousesForManager } from '@/lib/steadfastAccounts';

/**
 * Admin API to send orders to Steadfast Courier
 */
export async function POST(req: NextRequest) {
  try {
    const session = await auth();

    // Authorization Check
    const currentRole = (session?.user as any)?.role;
    if (!session || !session.user || !(['admin', 'super_admin', 'manager', 'moderator', 'store_manager'].includes(currentRole))) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { orderIds, courierAccountId } = body;

    if (!orderIds || !Array.isArray(orderIds) || orderIds.length === 0) {
      return NextResponse.json({ message: 'Valid Order IDs are required' }, { status: 400 });
    }

    await connectToDatabase();

    // Fetch Global Settings for Courier Config
    const settingsDoc = await GlobalSettings.findOne();
    if (!settingsDoc) {
      return NextResponse.json({ message: 'Global settings not found.' }, { status: 404 });
    }
    const settings = settingsDoc.toObject({ getters: true });

    const isWarehouseManager = currentRole === 'store_manager';
    const managerWarehouses = isWarehouseManager
      ? getWarehousesForManager(settings.courierConfig, session.user.id)
      : [];
    const managerWarehouseIds = new Set(managerWarehouses.map((w) => w.id));

    if (isWarehouseManager && managerWarehouses.length === 0) {
      return NextResponse.json({
        message: 'No Steadfast warehouse is assigned to your Store Manager account.'
      }, { status: 403 });
    }

    const defaultAccount = resolveSteadfastAccount(
      settings.courierConfig,
      isWarehouseManager
        ? (courierAccountId && managerWarehouseIds.has(courierAccountId) ? courierAccountId : managerWarehouses[0].id)
        : courierAccountId
    );

    if (!defaultAccount?.apiKey || !defaultAccount?.secretKey) {
      return NextResponse.json({
        message: 'Steadfast API credentials are not configured in your settings.'
      }, { status: 400 });
    }

    const results = [];

    // Process each order
    for (const orderId of orderIds) {
      try {
        const order = await Order.findOne({ _id: orderId });

        if (!order) {
          results.push({ id: orderId, success: false, message: 'Order record not found' });
          continue;
        }

        if (isWarehouseManager) {
          const orderWhId = order.warehouseId || order.shippingDetails?.courierAccountId;
          if (!orderWhId || !managerWarehouseIds.has(orderWhId)) {
            results.push({ id: orderId, success: false, message: 'Access denied: Order belongs to another warehouse.' });
            continue;
          }
        }

        if (order.shippingDetails?.consignmentId) {
          results.push({ id: orderId, success: false, message: 'This order has already been sent to Steadfast.' });
          continue;
        }

        const perOrderAccountId = courierAccountId
          ? (isWarehouseManager && !managerWarehouseIds.has(courierAccountId) ? order.warehouseId : courierAccountId)
          : order.warehouseId;
        const resolvedAccount =
          resolveSteadfastAccount(settings.courierConfig, perOrderAccountId) || defaultAccount;
        const courierConfig = {
          apiKey: resolvedAccount.apiKey,
          secretKey: resolvedAccount.secretKey,
        };

        const itemsNote = order.items.map((i: any) => {
          const variantDesc = [i.color, i.size].filter(Boolean).join('/');
          return `${i.name}${variantDesc ? `(${variantDesc})` : ''}`;
        }).join(', ');

        // Check if order has a specific supplier/reseller pickup address
        let pickupNote = '';
        if (order.pickupLocation?.address || order.pickupLocation?.phone) {
          pickupNote = ` | 🚚 Pickup: ${order.pickupLocation.hubName || ''} ${order.pickupLocation.address || ''}, Ph: ${order.pickupLocation.phone || ''}`;
        } else if (order.resellerId) {
          const ResellerModel = (await import('@/models/Reseller')).default;
          const r = await ResellerModel.findById(order.resellerId).select('pickupAddress storeName contact').lean();
          if (r?.pickupAddress?.address) {
            pickupNote = ` | 🚚 Pickup: ${r.pickupAddress.hubName || r.storeName} (${r.pickupAddress.address}, Ph: ${r.pickupAddress.phone || r.contact?.phone || ''})`;
          }
        }

        // Map order data to Steadfast payload
        const fullNote = `Order #${order.shortId || order._id.toString().slice(-8).toUpperCase()} - ${itemsNote.slice(0, 70)}${pickupNote}`;
        const payload = {
          invoice: order.shortId || order._id.toString().slice(-8).toUpperCase(),
          recipient_name: order.shippingAddress.fullName,
          recipient_phone: order.shippingAddress.phone,
          recipient_address: `${order.shippingAddress.street}, ${order.shippingAddress.city}, ${order.shippingAddress.state}`,
          cod_amount: order.paymentStatus === 'Paid' ? 0 : order.totalAmount,
          note: fullNote.slice(0, 160)
        };

        // Call Steadfast API
        const response = await createSteadfastOrder(payload, courierConfig);

        // Update Order document with courier info
        order.shippingDetails = {
          courierName: 'Steadfast',
          courierAccountId: resolvedAccount.id,
          courierAccountName: resolvedAccount.name,
          consignmentId: response.consignment_id?.toString(),
          trackingId: response.tracking_code?.toString(),
          trackingUrl: response.tracking_code ? `https://steadfast.com.bd/t/${response.tracking_code}` : undefined,
          courierStatus: response.status,
          deliveryNote: payload.note
        };

        // Progress status if it was just 'Confirmed' or 'Paid'
        if (order.status === 'Confirmed' || order.status === 'Paid' || order.status === 'Order Placed') {
          order.status = 'Ready for Delivery';
        }

        await order.save();

        results.push({
          id: orderId,
          success: true,
          consignment_id: response.consignment_id,
          tracking_code: response.tracking_code
        });
      } catch (err: any) {
        console.error(`Steadfast Processing Error for order ${orderId}:`, err.message);
        results.push({ id: orderId, success: false, message: err.message });
      }
    }

    const successCount = results.filter(r => r.success).length;
    const failCount = results.length - successCount;

    if (successCount > 0) {
      await logStaffActivity(session, {
        action: ACTIONS.BOOK_COURIER,
        resource: 'Courier',
        method: 'POST',
        summary: `Bulk booked ${successCount} order(s) with Steadfast`,
        details: { courier: 'Steadfast', successCount, failCount, orderIds },
      });
    }

    return NextResponse.json({
      message: `Processed ${results.length} orders. Success: ${successCount}, Failed: ${failCount}`,
      results
    });

  } catch (error: any) {
    console.error('CRITICAL: Steadfast Route Error:', error);
    return NextResponse.json({ message: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
