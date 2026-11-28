import connectToDatabase from '@/lib/db';
import GlobalSettings from '@/models/GlobalSettings';
import Reseller from '@/models/Reseller';
import User from '@/models/User';

async function hashData(data: string): Promise<string> {
  if (!data) return '';
  const encoder = new TextEncoder();
  const dataBuffer = encoder.encode(data.trim().toLowerCase());
  const hashBuffer = await crypto.subtle.digest('SHA-256', dataBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Validates Meta's _fbc format: fb.<subdomainIndex>.<creationTime>.<fbclid>
 * Rejects modified/lowercased/truncated fbclid values so Meta Diagnostics does not flag them.
 */
export function sanitizeFbc(rawFbc?: string | null): string | undefined {
  if (!rawFbc || typeof rawFbc !== 'string') return undefined;
  const trimmed = rawFbc.trim();
  const match = /^fb\.\d+\.\d+\.([A-Za-z0-9_-]{10,})$/.exec(trimmed);
  if (!match) return undefined;

  const fbclid = match[1];
  if (/[a-z]/.test(fbclid) && !/[A-Z]/.test(fbclid)) {
    return undefined;
  }
  return trimmed;
}

export function buildValidFbcFromUrl(urlStr?: string | null): string | undefined {
  if (!urlStr || typeof urlStr !== 'string') return undefined;
  try {
    const fbclid = new URL(urlStr).searchParams.get('fbclid');
    if (!fbclid) return undefined;
    return sanitizeFbc(`fb.1.${Date.now()}.${fbclid}`);
  } catch {
    return undefined;
  }
}

export interface FacebookCapiResult {
  sent: boolean;
  skipped?: boolean;
  eventId?: string;
  reason?: string;
  error?: string;
}

interface InternalPurchasePayload {
  pixelId: string;
  accessToken: string;
  testEventCode?: string;
  eventId: string;
  eventSourceUrl: string;
  tracking?: {
    fbp?: string;
    fbc?: string;
    clientIp?: string;
    clientUserAgent?: string;
  };
  customer: {
    email?: string;
    phone?: string;
    fullName?: string;
    city?: string;
    state?: string;
    zipCode?: string;
  };
  totalAmount: number;
  items: { id: string; quantity: number; price: number }[];
}

async function dispatchPurchaseCapi(input: InternalPurchasePayload): Promise<FacebookCapiResult> {
  try {
    const { pixelId, accessToken, testEventCode, eventId, eventSourceUrl, tracking = {}, customer, totalAmount, items } = input;

    const rawEmail =
      customer.email &&
      !customer.email.endsWith('@store.com') &&
      !customer.email.endsWith('@guest.com')
        ? customer.email.trim()
        : '';

    const rawPhone = customer.phone ? String(customer.phone) : '';
    const phoneParts = rawPhone
      ? rawPhone
          .split(/[,/\n;]+/)
          .map((p) => p.replace(/\D/g, ''))
          .filter(Boolean)
          .map((p) => (p.startsWith('88') ? p : `88${p}`))
      : [];

    const fullName = customer.fullName ? String(customer.fullName).trim() : '';
    const nameParts = fullName ? fullName.split(/\s+/) : [];
    const firstName = nameParts[0] || '';
    const lastName = nameParts.length > 1 ? nameParts.slice(1).join(' ') : '';

    const [
      hashedEmail,
      hashedPhones,
      hashedFirstName,
      hashedLastName,
      hashedCity,
      hashedState,
      hashedZip,
      hashedCountry,
    ] = await Promise.all([
      rawEmail ? hashData(rawEmail) : Promise.resolve(undefined),
      Promise.all(phoneParts.map((p) => hashData(p))),
      firstName ? hashData(firstName) : Promise.resolve(undefined),
      lastName ? hashData(lastName) : Promise.resolve(undefined),
      customer.city ? hashData(String(customer.city)) : Promise.resolve(undefined),
      customer.state ? hashData(String(customer.state)) : Promise.resolve(undefined),
      customer.zipCode && customer.zipCode !== '0000'
        ? hashData(String(customer.zipCode))
        : Promise.resolve(undefined),
      hashData('bd'),
    ]);

    const validFbc = sanitizeFbc(tracking.fbc);

    const fbUserData: Record<string, any> = {
      ...(tracking.clientIp && { client_ip_address: tracking.clientIp }),
      ...(tracking.clientUserAgent && { client_user_agent: tracking.clientUserAgent }),
      ...(tracking.fbp && { fbp: tracking.fbp }),
      ...(validFbc && { fbc: validFbc }),
      ...(hashedEmail && { em: [hashedEmail] }),
      ...(hashedPhones.length > 0 && { ph: hashedPhones }),
      ...(hashedFirstName && { fn: [hashedFirstName] }),
      ...(hashedLastName && { ln: [hashedLastName] }),
      ...(hashedCity && { ct: [hashedCity] }),
      ...(hashedState && { st: [hashedState] }),
      ...(hashedZip && { zp: [hashedZip] }),
      ...(hashedCountry && { country: [hashedCountry] }),
    };

    const contentIds = items.map((i) => i.id).filter(Boolean);
    const contents = items.map((i) => ({
      id: i.id,
      quantity: Number(i.quantity) || 1,
      item_price: Number(i.price) || 0,
    }));

    const payload: Record<string, any> = {
      data: [
        {
          event_name: 'Purchase',
          event_time: Math.floor(Date.now() / 1000),
          event_id: eventId,
          event_source_url: eventSourceUrl,
          action_source: 'website',
          user_data: fbUserData,
          custom_data: {
            value: Number(totalAmount) || 0,
            currency: 'BDT',
            content_type: 'product',
            content_ids: contentIds,
            num_items: items.reduce((sum, i) => sum + (Number(i.quantity) || 1), 0),
            contents,
          },
        },
      ],
    };

    if (testEventCode?.trim()) {
      payload.test_event_code = testEventCode.trim();
    }

    const fbResponse = await fetch(
      `https://graph.facebook.com/v19.0/${pixelId}/events?access_token=${accessToken}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );

    const result = await fbResponse.json();

    if (!fbResponse.ok) {
      console.error('[FB CAPI Order Purchase] Error:', result);
      return {
        sent: false,
        error: result?.error?.message || 'Facebook CAPI request failed',
      };
    }

    return { sent: true, eventId };
  } catch (error) {
    console.error('[FB CAPI Order Purchase] Unexpected error:', error);
    return {
      sent: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

async function resolveUserEmailFallback(existingEmail: string, userRef: any): Promise<string> {
  if (existingEmail) return existingEmail;
  if (!userRef) return '';
  if (typeof userRef === 'object' && userRef.email) {
    return String(userRef.email).trim();
  }
  try {
    const userDoc = await User.findById(userRef).select('email').lean() as any;
    return userDoc?.email ? String(userDoc.email).trim() : '';
  } catch {
    return '';
  }
}

/**
 * Sends a server-side Meta CAPI Purchase event for a Mother Order document.
 * Strictly tenant-isolated: if the order originated on a reseller storefront,
 * it uses that reseller's own Pixel & CAPI credentials; otherwise Mother Shop's.
 */
export async function sendOrderPurchaseCapiEvent(order: any): Promise<FacebookCapiResult> {
  try {
    await connectToDatabase();

    const isResellerStorefront =
      order?.orderSource === 'reseller_storefront' || Boolean(order?.storefrontResellerId);

    let pixelId = '';
    let accessToken = '';
    let testEventCode = '';
    let fallbackSiteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.janopriyo.com';

    if (isResellerStorefront) {
      const targetResellerId =
        (order.storefrontResellerId as any)?._id ||
        order.storefrontResellerId ||
        (order.resellerId as any)?._id ||
        order.resellerId;

      if (!targetResellerId) {
        return { sent: false, skipped: true, reason: 'Storefront reseller not found' };
      }

      const reseller = await Reseller.findById(targetResellerId)
        .select('seoConfig subdomain customDomain')
        .lean() as any;

      pixelId = reseller?.seoConfig?.metaPixelId?.trim() || '';
      accessToken = reseller?.seoConfig?.facebookAccessToken?.trim() || '';
      testEventCode = reseller?.seoConfig?.facebookTestEventCode?.trim() || '';

      if (reseller?.customDomain) {
        fallbackSiteUrl = `https://${reseller.customDomain}`;
      } else if (reseller?.subdomain) {
        const rootDomain = process.env.NEXT_PUBLIC_ROOT_DOMAIN || 'janopriyo.com';
        fallbackSiteUrl = `https://${reseller.subdomain}.${rootDomain}`;
      }

      if (!pixelId || !accessToken) {
        return { sent: false, skipped: true, reason: 'Reseller Facebook CAPI not configured' };
      }
    } else {
      const settings = await GlobalSettings.findOne().sort({ updatedAt: -1 }).lean() as any;
      pixelId = settings?.metaPixelId?.trim() || '';
      accessToken = settings?.facebookAccessToken?.trim() || '';
      testEventCode = settings?.facebookTestEventCode?.trim() || '';

      if (!pixelId || !accessToken) {
        return { sent: false, skipped: true, reason: 'Facebook CAPI not configured' };
      }
    }

    const shipping = order?.shippingAddress || {};
    const tracking = order?.metaTracking || {};
    const email = await resolveUserEmailFallback(
      shipping.email ? String(shipping.email).trim() : '',
      order?.user
    );

    const items = (Array.isArray(order?.items) ? order.items : []).map((i: any) => ({
      id: (i.product?._id || i.product || '').toString(),
      quantity: Number(i.quantity) || 1,
      price: Number(i.price) || 0,
    }));

    return dispatchPurchaseCapi({
      pixelId,
      accessToken,
      testEventCode,
      eventId: `purchase_${order._id.toString()}`,
      eventSourceUrl: tracking.eventSourceUrl || fallbackSiteUrl,
      tracking,
      customer: {
        email,
        phone: shipping.phone,
        fullName: shipping.fullName,
        city: shipping.city,
        state: shipping.state,
        zipCode: shipping.zipCode,
      },
      totalAmount: Number(order.totalAmount) || 0,
      items,
    });
  } catch (error) {
    console.error('[FB CAPI Order Purchase] Unexpected error:', error);
    return {
      sent: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Sends a server-side Meta CAPI Purchase event directly for a ResellerOrder
 * (using that reseller's own Pixel & CAPI credentials).
 */
export async function sendResellerOrderPurchaseCapiEvent(
  resellerOrder: any
): Promise<FacebookCapiResult> {
  try {
    await connectToDatabase();

    const targetResellerId =
      (resellerOrder?.resellerId as any)?._id || resellerOrder?.resellerId;
    if (!targetResellerId) {
      return { sent: false, skipped: true, reason: 'Reseller not found' };
    }

    const reseller = await Reseller.findById(targetResellerId)
      .select('seoConfig subdomain customDomain')
      .lean() as any;

    const pixelId = reseller?.seoConfig?.metaPixelId?.trim() || '';
    const accessToken = reseller?.seoConfig?.facebookAccessToken?.trim() || '';
    const testEventCode = reseller?.seoConfig?.facebookTestEventCode?.trim() || '';

    if (!pixelId || !accessToken) {
      return { sent: false, skipped: true, reason: 'Reseller Facebook CAPI not configured' };
    }

    let fallbackSiteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.janopriyo.com';
    if (reseller?.customDomain) {
      fallbackSiteUrl = `https://${reseller.customDomain}`;
    } else if (reseller?.subdomain) {
      const rootDomain = process.env.NEXT_PUBLIC_ROOT_DOMAIN || 'janopriyo.com';
      fallbackSiteUrl = `https://${reseller.subdomain}.${rootDomain}`;
    }

    const cust = resellerOrder?.customer || {};
    const addr = cust.address || {};
    const tracking = resellerOrder?.metaTracking || {};
    const email = await resolveUserEmailFallback(
      cust.email ? String(cust.email).trim() : '',
      resellerOrder?.user
    );

    const items = (Array.isArray(resellerOrder?.items) ? resellerOrder.items : []).map(
      (i: any) => ({
        id: (i.resellerProductId?._id || i.resellerProductId || i.productId?._id || i.productId || '').toString(),
        quantity: Number(i.quantity) || 1,
        price: Number(i.retailPrice) || 0,
      })
    );

    const stableId = (
      (resellerOrder.motherOrderId as any)?._id ||
      resellerOrder.motherOrderId ||
      resellerOrder._id
    ).toString();

    return dispatchPurchaseCapi({
      pixelId,
      accessToken,
      testEventCode,
      eventId: `purchase_${stableId}`,
      eventSourceUrl: tracking.eventSourceUrl || fallbackSiteUrl,
      tracking,
      customer: {
        email,
        phone: cust.phone,
        fullName: cust.name,
        city: addr.city,
        state: addr.division || addr.city,
        zipCode: addr.zipCode,
      },
      totalAmount: Number(resellerOrder.totalAmount) || 0,
      items,
    });
  } catch (error) {
    console.error('[FB CAPI Reseller Order Purchase] Unexpected error:', error);
    return {
      sent: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}
