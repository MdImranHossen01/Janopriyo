import crypto from 'crypto';
import connectToDatabase from '@/lib/db';
import GlobalSettings from '@/models/GlobalSettings';

export interface NagadConfig {
  active: boolean;
  merchantId: string;
  merchantNumber: string;
  publicKey: string;
  privateKey: string;
  isSandbox: boolean;
}

export async function getNagadConfig(): Promise<NagadConfig> {
  await connectToDatabase();
  const settings = await GlobalSettings.findOne().sort({ updatedAt: -1 });
  const cfg = (settings as any)?.paymentConfig?.nagad || {};

  const merchantId = cfg.merchantId || process.env.NAGAD_MERCHANT_ID || '';
  const merchantNumber = cfg.merchantNumber || process.env.NAGAD_MERCHANT_NUMBER || '';
  const publicKey = cfg.publicKey || process.env.NAGAD_PUBLIC_KEY || '';
  const privateKey = cfg.privateKey || process.env.NAGAD_PRIVATE_KEY || '';
  const isSandbox = cfg.isSandbox !== undefined ? Boolean(cfg.isSandbox) : process.env.NAGAD_IS_SANDBOX !== 'false';
  const active = Boolean(cfg.active);

  return { active, merchantId, merchantNumber, publicKey, privateKey, isSandbox };
}

function getBaseUrl(isSandbox: boolean): string {
  return isSandbox
    ? 'https://sandbox.mynagad.com:10080/remote-payment-gateway-1.0/api/dfs'
    : 'https://api.mynagad.com/api/dfs';
}

function formatPemKey(rawKey: string, type: 'PUBLIC' | 'PRIVATE'): string {
  const trimmed = rawKey.trim();
  if (trimmed.includes('-----BEGIN')) return trimmed;
  const cleaned = trimmed.replace(/\s+/g, '');
  const lines = cleaned.match(/.{1,64}/g)?.join('\n') || cleaned;
  return `-----BEGIN ${type} KEY-----\n${lines}\n-----END ${type} KEY-----`;
}

function encryptWithPublicKey(data: string, publicKeyRaw: string): string {
  const pem = formatPemKey(publicKeyRaw, 'PUBLIC');
  const encrypted = crypto.publicEncrypt(
    {
      key: pem,
      padding: crypto.constants.RSA_PKCS1_PADDING,
    },
    Buffer.from(data, 'utf8')
  );
  return encrypted.toString('base64');
}

function decryptWithPrivateKey(encryptedBase64: string, privateKeyRaw: string): string {
  const pem = formatPemKey(privateKeyRaw, 'PRIVATE');
  const decrypted = crypto.privateDecrypt(
    {
      key: pem,
      padding: crypto.constants.RSA_PKCS1_PADDING,
    },
    Buffer.from(encryptedBase64, 'base64')
  );
  return decrypted.toString('utf8');
}

function signWithPrivateKey(data: string, privateKeyRaw: string): string {
  const pem = formatPemKey(privateKeyRaw, 'PRIVATE');
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(data, 'utf8');
  signer.end();
  return signer.sign(pem, 'base64');
}

function getBangladeshDateTime(): string {
  // Format: YYYYMMDDHHmmss in Asia/Dhaka (UTC+6)
  const now = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    now.getUTCFullYear().toString() +
    pad(now.getUTCMonth() + 1) +
    pad(now.getUTCDate()) +
    pad(now.getUTCHours()) +
    pad(now.getUTCMinutes()) +
    pad(now.getUTCSeconds())
  );
}

export async function initNagadPayment(params: {
  orderId: string;
  amount: number;
  callbackURL: string;
  clientIp?: string;
}) {
  const cfg = await getNagadConfig();
  if (!cfg.merchantId || !cfg.publicKey || !cfg.privateKey) {
    throw new Error('Nagad Merchant API credentials are not configured in settings.');
  }

  const baseUrl = getBaseUrl(cfg.isSandbox);
  // Nagad requires alphanumeric orderId <= 20 chars
  const nagadOrderId = params.orderId.replace(/[^a-zA-Z0-9]/g, '').slice(-20);
  const dateTime = getBangladeshDateTime();
  const challenge = crypto.randomBytes(20).toString('hex');
  const clientIp = params.clientIp || '127.0.0.1';

  const sensitiveDataObj = {
    merchantId: cfg.merchantId,
    datetime: dateTime,
    orderId: nagadOrderId,
    challenge,
  };
  const sensitiveDataStr = JSON.stringify(sensitiveDataObj);

  const initRes = await fetch(
    `${baseUrl}/check-out/initialize/${encodeURIComponent(cfg.merchantId)}/${encodeURIComponent(nagadOrderId)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-KM-Api-Version': 'v-0.2.0',
        'X-KM-IP-V4': clientIp,
        'X-KM-Client-Type': 'PC_WEB',
      },
      body: JSON.stringify({
        accountNumber: cfg.merchantNumber || undefined,
        dateTime,
        sensitiveData: encryptWithPublicKey(sensitiveDataStr, cfg.publicKey),
        signature: signWithPrivateKey(sensitiveDataStr, cfg.privateKey),
      }),
    }
  );

  const initData = await initRes.json();
  if (!initRes.ok || !initData?.sensitiveData) {
    throw new Error(initData?.message || initData?.reason || 'Nagad checkout initialization failed.');
  }

  const decryptedInit = JSON.parse(decryptWithPrivateKey(initData.sensitiveData, cfg.privateKey));
  const { paymentReferenceId, challenge: serverChallenge } = decryptedInit;

  if (!paymentReferenceId || !serverChallenge) {
    throw new Error('Invalid Nagad initialization response (missing paymentReferenceId).');
  }

  const completeSensitiveObj = {
    merchantId: cfg.merchantId,
    orderId: nagadOrderId,
    currencyCode: '050',
    amount: Number(params.amount).toFixed(2),
    challenge: serverChallenge,
  };
  const completeSensitiveStr = JSON.stringify(completeSensitiveObj);

  const completeRes = await fetch(`${baseUrl}/check-out/complete/${encodeURIComponent(paymentReferenceId)}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-KM-Api-Version': 'v-0.2.0',
      'X-KM-IP-V4': clientIp,
      'X-KM-Client-Type': 'PC_WEB',
    },
    body: JSON.stringify({
      sensitiveData: encryptWithPublicKey(completeSensitiveStr, cfg.publicKey),
      signature: signWithPrivateKey(completeSensitiveStr, cfg.privateKey),
      merchantCallbackURL: params.callbackURL,
    }),
  });

  const completeData = await completeRes.json();
  if (!completeRes.ok || !completeData?.callBackUrl) {
    throw new Error(completeData?.message || completeData?.reason || 'Nagad checkout completion failed.');
  }

  return {
    paymentReferenceId,
    callBackUrl: completeData.callBackUrl as string,
    nagadOrderId,
  };
}

export async function verifyNagadPayment(paymentRefId: string) {
  const cfg = await getNagadConfig();
  const baseUrl = getBaseUrl(cfg.isSandbox);

  const res = await fetch(`${baseUrl}/verify/payment/${encodeURIComponent(paymentRefId)}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      'X-KM-Api-Version': 'v-0.2.0',
    },
  });

  return res.json();
}
