import connectToDatabase from '@/lib/db';
import GlobalSettings from '@/models/GlobalSettings';

export interface BkashConfig {
  active: boolean;
  appKey: string;
  appSecret: string;
  username: string;
  password: string;
  isSandbox: boolean;
}

export async function getBkashConfig(): Promise<BkashConfig> {
  await connectToDatabase();
  const settings = await GlobalSettings.findOne().sort({ updatedAt: -1 });
  const cfg = (settings as any)?.paymentConfig?.bkash || {};

  const appKey = cfg.appKey || process.env.BKASH_APP_KEY || '';
  const appSecret = cfg.appSecret || process.env.BKASH_APP_SECRET || '';
  const username = cfg.username || process.env.BKASH_USERNAME || '';
  const password = cfg.password || process.env.BKASH_PASSWORD || '';
  const isSandbox = cfg.isSandbox !== undefined ? Boolean(cfg.isSandbox) : process.env.BKASH_IS_SANDBOX !== 'false';
  const active = Boolean(cfg.active);

  return { active, appKey, appSecret, username, password, isSandbox };
}

function getBaseUrl(isSandbox: boolean): string {
  return isSandbox
    ? 'https://tokenized.sandbox.bka.sh/v1.2.0-beta'
    : 'https://tokenized.pay.bka.sh/v1.2.0-beta';
}

export async function grantBkashToken(config?: BkashConfig): Promise<{ id_token: string; config: BkashConfig }> {
  const cfg = config || (await getBkashConfig());
  if (!cfg.appKey || !cfg.appSecret || !cfg.username || !cfg.password) {
    throw new Error('bKash Merchant API credentials are not configured in settings.');
  }

  const baseUrl = getBaseUrl(cfg.isSandbox);
  const res = await fetch(`${baseUrl}/tokenized/checkout/token/grant`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      username: cfg.username,
      password: cfg.password,
    },
    body: JSON.stringify({
      app_key: cfg.appKey,
      app_secret: cfg.appSecret,
    }),
  });

  const data = await res.json();
  if (!res.ok || !data?.id_token) {
    throw new Error(data?.statusMessage || data?.msg || 'Failed to obtain bKash auth token.');
  }

  return { id_token: data.id_token, config: cfg };
}

export async function createBkashPayment(params: {
  amount: number;
  merchantInvoiceNumber: string;
  callbackURL: string;
  payerReference?: string;
}) {
  const { id_token, config } = await grantBkashToken();
  const baseUrl = getBaseUrl(config.isSandbox);

  const res = await fetch(`${baseUrl}/tokenized/checkout/create`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: id_token,
      'X-APP-Key': config.appKey,
    },
    body: JSON.stringify({
      mode: '0011',
      payerReference: (params.payerReference || 'customer').replace(/[^0-9a-zA-Z]/g, '').slice(0, 20) || 'customer',
      callbackURL: params.callbackURL,
      amount: Number(params.amount).toFixed(2),
      currency: 'BDT',
      intent: 'sale',
      merchantInvoiceNumber: params.merchantInvoiceNumber.slice(0, 48),
    }),
  });

  const data = await res.json();
  if (!res.ok || !data?.bkashURL || !data?.paymentID) {
    throw new Error(data?.statusMessage || data?.errorMessage || 'Failed to create bKash payment session.');
  }

  return data as {
    paymentID: string;
    bkashURL: string;
    statusCode?: string;
    statusMessage?: string;
  };
}

export async function executeBkashPayment(paymentID: string) {
  const { id_token, config } = await grantBkashToken();
  const baseUrl = getBaseUrl(config.isSandbox);

  const res = await fetch(`${baseUrl}/tokenized/checkout/execute`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: id_token,
      'X-APP-Key': config.appKey,
    },
    body: JSON.stringify({ paymentID }),
  });

  const data = await res.json();
  return data;
}

export async function queryBkashPayment(paymentID: string) {
  const { id_token, config } = await grantBkashToken();
  const baseUrl = getBaseUrl(config.isSandbox);

  const res = await fetch(`${baseUrl}/tokenized/checkout/payment/status`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: id_token,
      'X-APP-Key': config.appKey,
    },
    body: JSON.stringify({ paymentID }),
  });

  return res.json();
}
