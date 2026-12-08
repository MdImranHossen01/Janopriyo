import { NextRequest, NextResponse } from 'next/server';
import connectToDatabase from '@/lib/db';
import Order from '@/models/Order';
import { createBkashPayment } from '@/lib/bkash';
import { auth } from '@/auth';

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    const { orderId, billId, redirect } = await req.json();
    const redirectVal = redirect === 'public' || redirect === 'checkout' ? redirect : 'checkout';

    if (!orderId && !billId) {
      return NextResponse.json({ message: 'Order ID or Bill ID is required' }, { status: 400 });
    }

    await connectToDatabase();
    const baseUrl = (process.env.NEXT_PUBLIC_API_URL || req.nextUrl.origin).replace(/\/+$/, '');

    if (billId) {
      const Bill = (await import('@/models/Bill')).default;
      const bill = await Bill.findById(billId);
      if (!bill) {
        return NextResponse.json({ message: 'Bill not found' }, { status: 404 });
      }
      if (bill.status === 'Paid') {
        return NextResponse.json({ message: 'Bill is already paid' }, { status: 400 });
      }
      if (!bill.currentBillDue || bill.currentBillDue <= 0) {
        return NextResponse.json({ message: 'Bill has no outstanding due amount' }, { status: 400 });
      }

      const invoiceRef = `BILL-${billId.toString().slice(-8)}-${Date.now().toString().slice(-6)}`;
      const callbackURL = `${baseUrl}/api/payment/bkash/callback?id=${billId}&type=bill&redirect=${redirectVal}`;

      const result = await createBkashPayment({
        amount: bill.currentBillDue,
        merchantInvoiceNumber: invoiceRef,
        callbackURL,
        payerReference: bill.clientPhone || 'customer',
      });

      (bill as any).transactionId = result.paymentID;
      await bill.save();

      return NextResponse.json({ url: result.bkashURL, paymentID: result.paymentID });
    }

    const order = await Order.findOne({ _id: orderId });
    if (!order) {
      return NextResponse.json({ message: 'Order not found' }, { status: 404 });
    }
    if (order.paymentStatus === 'Paid') {
      return NextResponse.json({ message: 'Order is already paid' }, { status: 400 });
    }
    if (order.user) {
      if (!session || !session.user || (session.user as any).id !== order.user.toString()) {
        return NextResponse.json({ message: 'Unauthorized: You do not own this order' }, { status: 401 });
      }
    }

    const invoiceRef = `ORD-${order.shortId || orderId.toString().slice(-8)}-${Date.now().toString().slice(-6)}`;
    const callbackURL = `${baseUrl}/api/payment/bkash/callback?id=${orderId}&type=order&redirect=${redirectVal}`;

    const result = await createBkashPayment({
      amount: order.totalAmount,
      merchantInvoiceNumber: invoiceRef,
      callbackURL,
      payerReference: order.shippingAddress?.phone || 'customer',
    });

    order.transactionId = result.paymentID;
    await order.save();

    return NextResponse.json({ url: result.bkashURL, paymentID: result.paymentID });
  } catch (error: any) {
    console.error('[bKash Init Error]:', error);
    return NextResponse.json(
      { message: error?.message || 'Failed to initialize bKash payment' },
      { status: 500 }
    );
  }
}
