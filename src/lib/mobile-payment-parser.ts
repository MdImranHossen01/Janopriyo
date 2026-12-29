export interface ParsedMobilePayment {
  provider: 'bKash' | 'Nagad' | 'Rocket';
  amount: number;
  trxId: string;
  senderNumber: string;
}

/**
 * Parses incoming Bangladeshi mobile banking "Money Received / Payment Received" SMS
 * from bKash, Nagad, and Rocket (DBBL).
 */
export function parseMobilePaymentSms(
  rawSender: string,
  rawText: string
): ParsedMobilePayment | null {
  const senderLower = (rawSender || '').toLowerCase();
  const text = (rawText || '').replace(/\s+/g, ' ').trim();
  const textLower = text.toLowerCase();

  if (!text) return null;

  const isReceived =
    /\b(you have received|money received|received payment|payment received|cash in|received from)\b/i.test(
      text
    );
  if (!isReceived) return null;

  let provider: 'bKash' | 'Nagad' | 'Rocket' | null = null;
  if (senderLower.includes('bkash') || textLower.includes('bkash')) {
    provider = 'bKash';
  } else if (senderLower.includes('nagad') || textLower.includes('nagad')) {
    provider = 'Nagad';
  } else if (
    senderLower.includes('16216') ||
    senderLower.includes('rocket') ||
    senderLower.includes('dbbl') ||
    textLower.includes('rocket')
  ) {
    provider = 'Rocket';
  } else if (/trxid/i.test(text)) {
    provider = 'bKash';
  } else if (/txnid/i.test(text)) {
    provider = /a\/c/i.test(text) ? 'Rocket' : 'Nagad';
  }

  if (!provider) return null;

  const amountMatch = text.match(
    /(?:amount\s*:\s*)?(?:tk\.?|bdt)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i
  );
  if (!amountMatch) return null;
  const amount = Number(amountMatch[1].replace(/,/g, ''));
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const trxMatch = text.match(/(?:trx\s*id|txn\s*id|txnid|trxid)\s*[:#-]?\s*([A-Za-z0-9]{6,24})/i);
  if (!trxMatch) return null;
  const trxId = trxMatch[1].trim().toUpperCase();

  const senderMatch =
    text.match(/(?:from|sender|a\/c)\s*[:#-]?\s*(?:\+?88)?(01[3-9]\d{8,9})/i) ||
    text.match(/\b(?:\+?88)?(01[3-9]\d{8})\b/);
  const senderNumber = senderMatch ? senderMatch[1].slice(0, 11) : '';

  return {
    provider,
    amount,
    trxId,
    senderNumber,
  };
}
