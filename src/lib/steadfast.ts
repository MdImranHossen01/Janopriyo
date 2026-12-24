export interface SteadfastOrderPayload {
  invoice: string;
  recipient_name: string;
  recipient_phone: string;
  recipient_address: string;
  cod_amount: number;
  note?: string;
}

export interface SteadfastConfig {
  apiKey: string;
  secretKey: string;
}

const BASE_URL = 'https://portal.packzy.com/api/v1';

/**
 * Creates an order in Steadfast Courier system
 */
export async function createSteadfastOrder(payload: SteadfastOrderPayload, config: SteadfastConfig) {
  if (!config.apiKey || !config.secretKey) {
    throw new Error('Steadfast API Key or Secret Key is missing in settings.');
  }

  // Extract first valid phone token (supports comma-separated numbers & @username handles)
  const firstPhoneToken =
    String(payload.recipient_phone || '')
      .split(',')
      .map((s) => s.trim())
      .find((s) => s && !s.startsWith('@') && s.replace(/\D/g, '').length >= 10) ||
    payload.recipient_phone;
  let cleanPhone = String(firstPhoneToken || '').replace(/\D/g, '');
  if (cleanPhone.startsWith('880') && cleanPhone.length === 13) {
    cleanPhone = '0' + cleanPhone.slice(3);
  }
  if (cleanPhone.length !== 11) {
    throw new Error('Steadfast requires exactly 11 digits for recipient phone number.');
  }

  try {
    const response = await fetch(`${BASE_URL}/create_order`, {
      method: 'POST',
      headers: {
        'Api-Key': config.apiKey,
        'Secret-Key': config.secretKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...payload,
        recipient_phone: cleanPhone
      }),
    });

    const data = await response.json();

    if (response.status !== 200 || data.status !== 200) {
      throw new Error(data.message || `Steadfast API Error (Status: ${data.status || response.status})`);
    }

    return {
      success: true,
      consignment_id: data.consignment?.consignment_id || data.consignment_id,
      tracking_code: data.consignment?.tracking_code || data.tracking_code,
      status: data.consignment?.status || 'Created',
      raw: data
    };
  } catch (error: any) {
    console.error('Steadfast API Execution Error:', error);
    throw new Error(error.message || 'Failed to communicate with Steadfast Courier API');
  }
}

/**
 * Checks the status of a Steadfast delivery
 */
export async function getSteadfastStatus(consignmentId: string, config: SteadfastConfig) {
  try {
    const response = await fetch(`${BASE_URL}/status_by_cid/${consignmentId}`, {
      method: 'GET',
      headers: {
        'Api-Key': config.apiKey,
        'Secret-Key': config.secretKey,
        'Content-Type': 'application/json',
      },
    });

    const text = await response.text();
    let data: any = {};
    try {
      data = JSON.parse(text);
    } catch {
      return {
        status: response.status,
        message: text?.trim() || `Steadfast HTTP ${response.status}`,
      };
    }

    return data;
  } catch (err: any) {
    return {
      status: 500,
      message: err.message || 'Steadfast request failed',
    };
  }
}

async function steadfastRequest(
  path: string,
  config: SteadfastConfig,
  options: { method?: 'GET' | 'POST'; body?: Record<string, any> } = {}
) {
  if (!config.apiKey || !config.secretKey) {
    throw new Error('Steadfast API Key or Secret Key is missing.');
  }
  const response = await fetch(`${BASE_URL}${path}`, {
    method: options.method || 'GET',
    headers: {
      'Api-Key': config.apiKey,
      'Secret-Key': config.secretKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    signal: AbortSignal.timeout(10000),
  });

  const text = await response.text();
  let data: any = {};
  try {
    data = JSON.parse(text);
  } catch {
    data = { status: response.status, message: text?.trim() || `Steadfast HTTP ${response.status}` };
  }

  return { ok: response.ok, httpStatus: response.status, data };
}

/**
 * Fetches current merchant balance from Steadfast
 */
export async function getSteadfastBalance(config: SteadfastConfig) {
  try {
    const { ok, httpStatus, data } = await steadfastRequest('/get_balance', config);
    if (!ok || (data.status && data.status !== 200)) {
      return {
        success: false,
        balance: null as number | null,
        message: data.message || `Steadfast HTTP ${httpStatus}`,
      };
    }
    const balance = Number(data.current_balance ?? data.balance ?? 0);
    return {
      success: true,
      balance: Number.isFinite(balance) ? balance : 0,
      raw: data,
    };
  } catch (err: any) {
    return {
      success: false,
      balance: null as number | null,
      message: err.message || 'Failed to fetch Steadfast balance',
    };
  }
}

/**
 * Fetches Steadfast payment / COD disbursement statements
 */
export async function getSteadfastPayments(config: SteadfastConfig) {
  try {
    const { ok, httpStatus, data } = await steadfastRequest('/payments', config);
    if (!ok || (data.status && data.status !== 200)) {
      return {
        success: false,
        payments: [] as any[],
        message: data.message || `Steadfast HTTP ${httpStatus}`,
      };
    }
    const list = Array.isArray(data)
      ? data
      : Array.isArray(data.data)
      ? data.data
      : Array.isArray(data.payments)
      ? data.payments
      : [];
    return { success: true, payments: list, raw: data };
  } catch (err: any) {
    return {
      success: false,
      payments: [] as any[],
      message: err.message || 'Failed to fetch Steadfast payments',
    };
  }
}

/**
 * Fetches Steadfast return requests list
 */
export async function getSteadfastReturnRequests(config: SteadfastConfig) {
  try {
    const { ok, httpStatus, data } = await steadfastRequest('/get_return_requests', config);
    if (!ok || (data.status && data.status !== 200)) {
      return {
        success: false,
        returns: [] as any[],
        message: data.message || `Steadfast HTTP ${httpStatus}`,
      };
    }
    const list = Array.isArray(data)
      ? data
      : Array.isArray(data.data)
      ? data.data
      : Array.isArray(data.return_requests)
      ? data.return_requests
      : [];
    return { success: true, returns: list, raw: data };
  } catch (err: any) {
    return {
      success: false,
      returns: [] as any[],
      message: err.message || 'Failed to fetch Steadfast return requests',
    };
  }
}

/**
 * Creates a return request in Steadfast Courier
 */
export async function createSteadfastReturnRequest(
  payload: {
    consignment_id?: string | number;
    invoice?: string;
    tracking_code?: string;
    reason?: string;
  },
  config: SteadfastConfig
) {
  try {
    const body: Record<string, any> = {};
    if (payload.consignment_id) body.consignment_id = payload.consignment_id;
    else if (payload.invoice) body.invoice = payload.invoice;
    else if (payload.tracking_code) body.tracking_code = payload.tracking_code;
    else {
      return { success: false, message: 'Consignment ID, Invoice, or Tracking Code is required.' };
    }
    if (payload.reason?.trim()) {
      body.reason = payload.reason.trim();
    }

    const { ok, httpStatus, data } = await steadfastRequest('/create_return_request', config, {
      method: 'POST',
      body,
    });

    if (!ok || (data.status && data.status !== 200 && data.status !== 201)) {
      return {
        success: false,
        message: data.message || `Steadfast HTTP ${httpStatus}`,
        raw: data,
      };
    }

    return {
      success: true,
      message: data.message || 'Return request created successfully.',
      data: data.data || data,
    };
  } catch (err: any) {
    return {
      success: false,
      message: err.message || 'Failed to create Steadfast return request',
    };
  }
}
