import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import connectToDatabase from '@/lib/db';
import Order from '@/models/Order';
import { executeBkashPayment, queryBkashPayment } from '@/lib/bkash';

export async function GET(req: NextRequest) {
  const searchParams = req.nextUrl.searchParams;
  const paymentID = searchParams.get('paymentID') || '';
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

    if (status === 'cancel') {
      return NextResponse.redirect(cancelUrl, 303);
    }
    if (status !== 'success' || !paymentID) {
      return NextResponse.redirect(failUrl, 303);
    }

    let execData = await executeBkashPayment(paymentID);
    if (!execData || (execData.transactionStatus !== 'Completed' && execData.statusCode !== '0000')) {
      // Fallback status query if execute timed out or was already executed
      const queryData = await queryBkashPayment(paymentID);
      if (queryData?.transactionStatus === 'Completed') {
        execData = queryData;
      }
    }

    if (execData?.transactionStatus !== 'Completed') {
      console.error('[bKash Execute Failed]:', execData);
      return NextResponse.redirect(failUrl, 303);
    }

    const trxID = execData.trxID || paymentID;
    const paidAmount = parseFloat(execData.amount || '0');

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
            await logLedgerTransaction('CASH', 'debit', paidAmount, `bKash Payment for Bill ${bill.invoiceNo}`, bill.invoiceNo, new Date());
            await logLedgerTransaction('AR', 'credit', paidAmount, `bKash Payment credit for Bill ${bill.invoiceNo}`, bill.invoiceNo, new Date());
          } catch (ledgerErr) {
            console.error('[bKash Bill Ledger Error]:', ledgerErr);
          }
        }
      }
      return NextResponse.redirect(`${origin}/bills/${bill.invoiceNo}?payment=success`, 303);
    }

    // Order payment completion (atomic idempotent update)
    const order = await Order.findOneAndUpdate(
      { _id: targetId, isSalesCounted: { $ne: true } },
      {
        $set: {
          paymentStatus: 'Paid',
          paymentMethod: 'bKash',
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
        console.error('[bKash totalSales Error]:', salesErr);
      }

      try {
        const { logOrderPaymentToLedger } = await import('@/lib/ledgerHelper');
        await logOrderPaymentToLedger(order);
      } catch (ledgerErr) {
        console.error('[bKash Ledger Error]:', ledgerErr);
      }
    }

    if (redirectParam === 'public') {
      return NextResponse.redirect(`${origin}/orders/${targetId}?payment=success`, 303);
    }
    return NextResponse.redirect(`${origin}/checkout?order=success&id=${targetId}`, 303);
  } catch (error) {
    console.error('[bKash Callback Error]:', error);
    return NextResponse.redirect(failUrl, 303);
  }
}
