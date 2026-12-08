import { NextRequest, NextResponse } from 'next/server';
import connectToDatabase from '@/lib/db';
import Order from '@/models/Order';
import { initNagadPayment } from '@/lib/nagad';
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
    const clientIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '127.0.0.1';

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

      const nagadOrderRef = `B${billId.toString().slice(-8)}${Date.now().toString().slice(-6)}`;
      const callbackURL = `${baseUrl}/api/payment/nagad/callback?id=${billId}&type=bill&redirect=${redirectVal}`;

      const result = await initNagadPayment({
        orderId: nagadOrderRef,
        amount: bill.currentBillDue,
        callbackURL,
        clientIp,
      });

      (bill as any).transactionId = result.paymentReferenceId;
      await bill.save();

      return NextResponse.json({ url: result.callBackUrl, paymentReferenceId: result.paymentReferenceId });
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

    const nagadOrderRef = `O${(order.shortId || orderId.toString().slice(-8)).replace(/[^a-zA-Z0-9]/g, '')}${Date.now().toString().slice(-6)}`;
    const callbackURL = `${baseUrl}/api/payment/nagad/callback?id=${orderId}&type=order&redirect=${redirectVal}`;

    const result = await initNagadPayment({
      orderId: nagadOrderRef,
      amount: order.totalAmount,
      callbackURL,
      clientIp,
    });

    order.transactionId = result.paymentReferenceId;
    await order.save();

    return NextResponse.json({ url: result.callBackUrl, paymentReferenceId: result.paymentReferenceId });
  } catch (error: any) {
    console.error('[Nagad Init Error]:', error);
    return NextResponse.json(
      { message: error?.message || 'Failed to initialize Nagad payment' },
      { status: 500 }
    );
  }
}
