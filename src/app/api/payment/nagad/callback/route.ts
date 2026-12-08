import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import connectToDatabase from '@/lib/db';
import Order from '@/models/Order';
import { verifyNagadPayment } from '@/lib/nagad';

export async function GET(req: NextRequest) {
  const searchParams = req.nextUrl.searchParams;
  const paymentRefId = searchParams.get('payment_ref_id') || '';
  const status = (searchParams.get('status') || '').toLowerCase();
  const targetId = searchParams.get('id') || '';
  const type = searchParams.get('type') || 'order';
  const redirectParam = searchParams.get('redirect') || 'checkout';
  const origin = req.nextUrl.origin;

  const failUrl =
    redirectParam === 'public'
      ? `${origin}/orders/${targetId}?payment=failed`
      : `${origin}/checkout?order=failed&id=${targetId}`;

  const cancelUrl =
    redirectParam === 'public'
      ? `${origin}/orders/${targetId}?payment=cancelled`
      : `${origin}/checkout?order=cancelled&id=${targetId}`;

  try {
    if (!targetId || !mongoose.isValidObjectId(targetId)) {
      return NextResponse.redirect(failUrl, 303);
    }

    if (status === 'aborted' || status === 'cancelled') {
      return NextResponse.redirect(cancelUrl, 303);
    }
    if (!paymentRefId) {
      return NextResponse.redirect(failUrl, 303);
    }

    const verifyData = await verifyNagadPayment(paymentRefId);
    const isSuccess =
      verifyData?.status === 'Success' ||
      verifyData?.statusCode === '000';

    if (!isSuccess) {
      console.error('[Nagad Verify Failed]:', verifyData);
      return NextResponse.redirect(failUrl, 303);
    }

    const trxID = verifyData.issuerPaymentRefNo || paymentRefId;
    const paidAmount = parseFloat(verifyData.amount || '0');

    await connectToDatabase();

    if (type === 'bill') {
      const Bill = (await import('@/models/Bill')).default;
      const bill = await Bill.findById(targetId);
      if (!bill) return NextResponse.redirect(failUrl, 303);

      if (bill.status !== 'Paid') {
        const isAmountValid = !isNaN(paidAmount) && Math.abs(paidAmount - bill.currentBillDue) < 0.5;
        if (!isAmountValid) {
          return NextResponse.redirect(`${origin}/bills/${bill.invoiceNo}?payment=failed`, 303);
        }
        bill.status = 'Paid';
        bill.currentBillDue = 0;
        bill.cashIn = (bill.cashIn || 0) + paidAmount;
        (bill as any).transactionId = trxID;
        bill.expectedReceivableDate = undefined;
        await bill.save();

        if (paidAmount > 0 && bill.documentType === 'bill') {
          try {
            const { logLedgerTransaction } = await import('@/lib/ledgerHelper');
            await logLedgerTransaction('CASH', 'debit', paidAmount, `Nagad Payment for Bill ${bill.invoiceNo}`, bill.invoiceNo, new Date());
            await logLedgerTransaction('AR', 'credit', paidAmount, `Nagad Payment credit for Bill ${bill.invoiceNo}`, bill.invoiceNo, new Date());
          } catch (ledgerErr) {
            console.error('[Nagad Bill Ledger Error]:', ledgerErr);
          }
        }
      }
      return NextResponse.redirect(`${origin}/bills/${bill.invoiceNo}?payment=success`, 303);
    }

    const order = await Order.findOneAndUpdate(
      { _id: targetId, isSalesCounted: { $ne: true } },
      {
        $set: {
          paymentStatus: 'Paid',
          paymentMethod: 'Nagad',
          status: 'Confirmed',
          transactionId: trxID,
          paidAmount: paidAmount > 0 ? paidAmount : undefined,
          isSalesCounted: true,
        },
      },
      { new: true }
    );

    if (order) {
      try {
        const Product = (await import('@/models/Product')).default;
        for (const item of order.items) {
          await Product.updateOne({ _id: item.product }, { $inc: { totalSales: item.quantity } });
        }
      } catch (salesErr) {
        console.error('[Nagad totalSales Error]:', salesErr);
      }

      try {
        const { logOrderPaymentToLedger } = await import('@/lib/ledgerHelper');
        await logOrderPaymentToLedger(order);
      } catch (ledgerErr) {
        console.error('[Nagad Ledger Error]:', ledgerErr);
      }
    }

    if (redirectParam === 'public') {
      return NextResponse.redirect(`${origin}/orders/${targetId}?payment=success`, 303);
    }
    return NextResponse.redirect(`${origin}/checkout?order=success&id=${targetId}`, 303);
  } catch (error) {
    console.error('[Nagad Callback Error]:', error);
    return NextResponse.redirect(failUrl, 303);
  }
}
