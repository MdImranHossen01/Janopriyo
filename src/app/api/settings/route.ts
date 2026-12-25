import { NextRequest, NextResponse } from 'next/server';
import { revalidateTag, revalidatePath } from 'next/cache';
import connectToDatabase from '@/lib/db';
import GlobalSettings from '@/models/GlobalSettings';
import { auth } from '@/auth';
import { encrypt } from '@/lib/encryption';
import { purgeCloudflareCache } from '@/lib/cloudflareCache';
import { sanitizePublicSettings } from '@/lib/data-fetching';
import { clearGoogleAuthCache } from '@/lib/googleAuthConfig';
import { logStaffActivity, buildFieldDiffs, formatDiffSummary, ACTIONS } from '@/lib/activityLogger';

// Helper to return settings without masking sensitive data or fallback to environment variables
const getMaskedSettings = (raw: any, masked: any) => ({
  ...masked,
  facebookAccessToken: masked.facebookAccessToken || null,
  tiktokAccessToken: masked.tiktokAccessToken || null,
  courierConfig: masked.courierConfig ? {
    ...masked.courierConfig,
    steadfast: masked.courierConfig.steadfast || null,
    steadfastAccounts: Array.isArray(masked.courierConfig.steadfastAccounts)
      ? masked.courierConfig.steadfastAccounts
      : [],
    pathao: masked.courierConfig.pathao || null,
    redx: masked.courierConfig.redx || null,
    bdCourier: masked.courierConfig.bdCourier || null,
  } : masked.courierConfig,
  paymentConfig: masked.paymentConfig ? {
    ...masked.paymentConfig,
    sslcommerz: masked.paymentConfig.sslcommerz || null,
    bkash: masked.paymentConfig.bkash || null,
    nagad: masked.paymentConfig.nagad || null,
    stripe: masked.paymentConfig.stripe ? {
      publishableKey: masked.paymentConfig.stripe.publishableKey || '',
      secretKey: masked.paymentConfig.stripe.secretKey ? '********************' : '',
      webhookSecret: masked.paymentConfig.stripe.webhookSecret ? '********************' : '',
    } : null,
  } : masked.paymentConfig,
  manualPaymentConfig: {
    ...masked.manualPaymentConfig,
    bkash: {
      number: masked.manualPaymentConfig?.bkash?.number?.trim() || '01919011101',
      qrCode: masked.manualPaymentConfig?.bkash?.qrCode || '',
      active: masked.manualPaymentConfig?.bkash?.active ?? false,
    },
    nagad: {
      number: masked.manualPaymentConfig?.nagad?.number?.trim() || '01919011101',
      qrCode: masked.manualPaymentConfig?.nagad?.qrCode || '',
      active: masked.manualPaymentConfig?.nagad?.active ?? false,
    },
    rocket: {
      number: masked.manualPaymentConfig?.rocket?.number?.trim() || '01919011101',
      qrCode: masked.manualPaymentConfig?.rocket?.qrCode || '',
      active: masked.manualPaymentConfig?.rocket?.active ?? false,
    },
    banglaQr: {
      qrCode: masked.manualPaymentConfig?.banglaQr?.qrCode || '',
      active: masked.manualPaymentConfig?.banglaQr?.active ?? false,
    },
    instructions: masked.manualPaymentConfig?.instructions || '',
  },
  aiConfig: masked.aiConfig ? {
    ...masked.aiConfig,
    geminiApiKey: masked.aiConfig.geminiApiKey || null,
    openRouterApiKey: masked.aiConfig.openRouterApiKey || null,
  } : masked.aiConfig,
  messagingConfig: masked.messagingConfig ? {
    ...masked.messagingConfig,
    pusherSecret: masked.messagingConfig.pusherSecret ? '********************' : '',
    metaPageAccessToken: masked.messagingConfig.metaPageAccessToken ? '********************' : '',
    whatsappAccessToken: masked.messagingConfig.whatsappAccessToken ? '********************' : '',
  } : masked.messagingConfig,
  googleAuthEnabled: Boolean(
    raw?.googleAuthConfig?.clientId?.trim() &&
    raw?.googleAuthConfig?.clientSecret?.trim()
  ),
  googleAuthConfig: {
    clientId: raw?.googleAuthConfig?.clientId || '',
    clientSecret: raw?.googleAuthConfig?.clientSecret || '',
  },
});

// GET global settings
export async function GET() {
  try {
    await connectToDatabase();
    const settings = await GlobalSettings.findOne().sort({ updatedAt: -1 });
    if (!settings) {
      return NextResponse.json({
        brandName: process.env.NEXT_PUBLIC_STORE_NAME || "Store",
        contact: {
          email: (process.env.NEXT_PUBLIC_ROOT_DOMAIN ? `support@${process.env.NEXT_PUBLIC_ROOT_DOMAIN}` : ""),
          phone: "+8801234567890",
          address: "Dhaka, Bangladesh"
        },
        socialLinks: {
          facebook: '',
          twitter: '',
          instagram: '',
          youtube: '',
          linkedin: '',
          tiktok: '',
          whatsapp: ''
        },
        marqueeText: `Welcome to ${process.env.NEXT_PUBLIC_STORE_NAME || "our store"}!`,
        metaTitle: process.env.NEXT_PUBLIC_STORE_NAME || "Store",
        metaDescription: "The most popular online shop in Bangladesh.",
        logoUrl: "/logo.webp",
        freeDeliveryThreshold: 0,
        deliveryChargeInsideDhaka: 60,
        deliveryChargeOutsideDhaka: 120,
        uiTemplates: {
          theme: 'green',
          logoFont: 'orbitron',
          bodyFont: 'inter',
        }
      });
    }

    if (settings.contact?.email && settings.contact.email.includes(' ')) {
      settings.contact.email = settings.contact.email.replace(/\s+/g, '').toLowerCase();
      await settings.save({ validateBeforeSave: false });
    }

    const rawSettings = settings.toObject({ getters: false });
    const maskedSettings = settings.toObject({ getters: true });
    const fullSettings = getMaskedSettings(rawSettings, maskedSettings);

    const session = await auth();
    const role = (session?.user as any)?.role;
    const isSuperAdmin = role === 'super_admin';

    if (!isSuperAdmin) {
      const publicData: any = sanitizePublicSettings(fullSettings);
      if (['admin', 'manager', 'moderator', 'store_manager'].includes(role)) {
        const { getWarehouses, getWarehousesForManager } = await import('@/lib/steadfastAccounts');
        const visibleAccounts =
          role === 'store_manager'
            ? getWarehousesForManager(rawSettings?.courierConfig, session?.user?.id)
            : getWarehouses(rawSettings?.courierConfig);
        const hasAnySteadfast = visibleAccounts.some((a) => Boolean(a.apiKey && a.secretKey));
        publicData.courierConfig = {
          activeProvider: rawSettings?.courierConfig?.activeProvider || 'none',
          steadfast: hasAnySteadfast ? { apiKey: 'configured', secretKey: 'configured' } : null,
          steadfastAccounts: visibleAccounts.map((a) => ({
            id: a.id,
            name: a.name,
            apiKey: a.apiKey ? 'configured' : '',
            secretKey: a.secretKey ? 'configured' : '',
            isDefault: a.isDefault,
            managerUserId: a.managerUserId,
            managerName: a.managerName,
            pathaoStoreId: a.pathaoStoreId || '',
            redxPickupStoreId: a.redxPickupStoreId || '',
            redxApiKey: a.redxApiKey ? 'configured' : '',
          })),
          pathao: rawSettings?.courierConfig?.pathao?.apiToken
            ? {
                apiToken: 'configured',
                storeId: rawSettings?.courierConfig?.pathao?.storeId || '',
              }
            : null,
          redx: (rawSettings?.courierConfig?.redx?.apiKey || visibleAccounts.some((a) => Boolean(a.redxApiKey)))
            ? { apiKey: 'configured' }
            : null,
        };
      }
      return NextResponse.json(publicData);
    }

    return NextResponse.json(fullSettings);
  } catch (error) {
    console.error('Error fetching settings:', error);
    return NextResponse.json({ message: 'Internal Server Error' }, { status: 500 });
  }
}

// POST create or update global settings (Super Admin only)
export async function POST(req: NextRequest) {
  try {
    const session = await auth();

    if (!session || !session.user || (session.user as any)?.role !== 'super_admin') {
      return NextResponse.json({ message: 'Unauthorized: Super Admin access required' }, { status: 403 });
    }

    let body;
    try {
      body = await req.json();
    } catch (parseError) {
      return NextResponse.json({ message: 'Invalid JSON request body' }, { status: 400 });
    }

    // Whitelist allowed fields for standard admins
    const allowedFields = [
      'brandName', 'contact', 'socialLinks',
      'marqueeText', 'metaTitle', 'metaDescription',
      'platformCommissionRate',
      'subscriptionConfig',
      'freeDeliveryThreshold',
      'deliveryChargeInsideDhaka',
      'deliveryChargeOutsideDhaka',
      'theme',
      'logoUrl',
      'footerNavigation',
      'testimonials',
      'paymentConfig',
      'manualPaymentConfig',
      'courierConfig',
      'facebookDomainVerification',
      'metaPixelId',
      'facebookAccessToken',
      'facebookTestEventCode',
      'tiktokPixelId',
      'tiktokAccessToken',
      'tiktokDomainVerification',
      'tiktokTestEventCode',
      'googleTagManagerId'
    ];

    // Restricted fields - ONLY for super_admin
    const superAdminFields = [
      'uiTemplates',
      'storeId',
      'googleAnalyticsId',
      'googleAnalyticsPropertyId',
      'googleSearchConsoleId',
      'aiConfig',
      'searchConsoleMeta',
      'saasSubscription',
      'superAdminNote',
      'vercelUsageConfig',
      'messagingConfig',
      'googleAuthConfig'
    ];

    const isSuperAdmin = (session.user as any).role === 'super_admin';
    const allowedBody: any = {};

    Object.keys(body).forEach((key) => {
      if (allowedFields.includes(key)) {
        allowedBody[key] = body[key];
      }
      if (superAdminFields.includes(key) && isSuperAdmin) {
        allowedBody[key] = body[key];
      }
    });

    // Sync default steadfastAccount into legacy courierConfig.steadfast for backwards compatibility
    if (allowedBody.courierConfig && Array.isArray(allowedBody.courierConfig.steadfastAccounts)) {
      const cleanedAccounts = allowedBody.courierConfig.steadfastAccounts
        .filter(
          (a: any) =>
            a &&
            (a.name?.trim() ||
              a.apiKey?.trim() ||
              a.secretKey?.trim() ||
              a.pathaoStoreId?.trim() ||
              a.redxPickupStoreId?.trim() ||
              a.redxApiKey?.trim())
        )
        .map((a: any, idx: number) => ({
          id: String(a.id || `sf-${Date.now()}-${idx + 1}`).trim(),
          name: String(a.name || `Warehouse ${idx + 1}`).trim(),
          apiKey: String(a.apiKey || '').trim(),
          secretKey: String(a.secretKey || '').trim(),
          isDefault: Boolean(a.isDefault),
          managerUserId: a.managerUserId ? String(a.managerUserId).trim() : '',
          managerName: a.managerName ? String(a.managerName).trim() : '',
          pathaoStoreId: a.pathaoStoreId ? String(a.pathaoStoreId).trim() : '',
          redxPickupStoreId: a.redxPickupStoreId ? String(a.redxPickupStoreId).trim() : '',
          redxApiKey: a.redxApiKey ? String(a.redxApiKey).trim() : '',
        }));
      if (cleanedAccounts.length > 0 && !cleanedAccounts.some((a: any) => a.isDefault)) {
        cleanedAccounts[0].isDefault = true;
      }
      allowedBody.courierConfig = {
        ...allowedBody.courierConfig,
        steadfastAccounts: cleanedAccounts,
      };
      const defaultSteadfastAcc =
        cleanedAccounts.find((a: any) => a.isDefault && a.apiKey && a.secretKey) ||
        cleanedAccounts.find((a: any) => a.apiKey && a.secretKey);
      if (defaultSteadfastAcc) {
        allowedBody.courierConfig.steadfast = {
          apiKey: defaultSteadfastAcc.apiKey,
          secretKey: defaultSteadfastAcc.secretKey,
        };
      }
    }

    // Encrypt sensitive messaging tokens before saving
    if (allowedBody.messagingConfig && typeof allowedBody.messagingConfig === 'object') {
      const mc = { ...allowedBody.messagingConfig };
      for (const secretField of ['pusherSecret', 'metaPageAccessToken', 'whatsappAccessToken']) {
        if (mc[secretField] && mc[secretField] !== '********************') {
          mc[secretField] = encrypt(String(mc[secretField]).trim());
        }
      }
      allowedBody.messagingConfig = mc;
    }

    if (Object.keys(allowedBody).length === 0) {
      return NextResponse.json({ message: 'No valid fields provided for update' }, { status: 400 });
    }

    await connectToDatabase();

    // Check if settings already exist
    let settings = await GlobalSettings.findOne().sort({ updatedAt: -1 });
    const beforeSettingsSnapshot = settings ? settings.toObject({ getters: false }) : {};
    if (settings) {
      // Helper to recursively remove masked values ('********************')
      const removeMasked = (obj: any): any => {
        if (!obj || typeof obj !== 'object') return obj;
        if (Array.isArray(obj)) return obj.map(removeMasked);

        const cleaned: any = {};
        Object.keys(obj).forEach(k => {
          if (obj[k] === '********************') return;
          if (typeof obj[k] === 'object' && obj[k] !== null) {
            cleaned[k] = removeMasked(obj[k]);
          } else {
            cleaned[k] = obj[k];
          }
        });
        return cleaned;
      };

      // Recursive Deep Merge helper
      const deepMerge = (target: any, source: any) => {
        Object.keys(source).forEach(key => {
          if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
            if (!target[key]) target[key] = {};
            deepMerge(target[key], source[key]);
          } else {
            target[key] = source[key];
          }
        });
        return target;
      };

      // Update existing settings document manually to trigger setters/encryption
      Object.keys(allowedBody).forEach((key) => {
        let newValue = allowedBody[key];

        // Clean masked values from newValue
        newValue = removeMasked(newValue);

        if (newValue !== undefined) {
          if (newValue && typeof newValue === 'object' && !Array.isArray(newValue)) {
            // Use Deep Merge for objects (contact, socialLinks, courierConfig, etc.)
            const currentValue = (settings as any)[key] || {};
            (settings as any)[key] = deepMerge({ ...currentValue }, newValue);
            (settings as any).markModified(key); // Explicitly mark as modified for Mongoose
          } else {
            // Standard overwrite for primitives
            (settings as any)[key] = newValue;
          }
        }
      });
      await settings.save({ validateBeforeSave: false });
    } else {
      // Create new settings record
      settings = await GlobalSettings.create({ ...allowedBody });
    }

    // Sync User.isWarehouseManager boolean without changing any user's existing role
    if (allowedBody.courierConfig && Array.isArray(allowedBody.courierConfig.steadfastAccounts)) {
      try {
        const mongoose = (await import('mongoose')).default;
        const User = (await import('@/models/User')).default;
        const assignedIds: string[] = Array.from(
          new Set<string>(
            allowedBody.courierConfig.steadfastAccounts
              .map((a: any) => String(a?.managerUserId || '').trim())
              .filter((id: string) => mongoose.Types.ObjectId.isValid(id))
          )
        );
        if (assignedIds.length > 0) {
          await User.updateMany(
            { _id: { $in: assignedIds } },
            { $set: { isWarehouseManager: true } }
          );
        }
        const clearFilter: Record<string, any> = {
          role: { $ne: 'store_manager' },
          isWarehouseManager: true,
        };
        if (assignedIds.length > 0) {
          clearFilter._id = { $nin: assignedIds };
        }
        await User.updateMany(clearFilter, { $set: { isWarehouseManager: false } });
      } catch (whSyncErr) {
        console.error('[Settings] Failed to sync User.isWarehouseManager:', whSyncErr);
      }
    }

    revalidateTag('settings', 'max');
    clearGoogleAuthCache();
    revalidateTag('products', 'max');
    revalidateTag('categories', 'max');
    revalidateTag('faqs', 'max');
    revalidatePath('/', 'layout');
    revalidatePath('/shop', 'page');
    revalidatePath('/blog', 'page');
    await purgeCloudflareCache().catch(() => {});

    // Mask sensitive response data for the return
    const updatedRaw = settings.toObject({ getters: false });
    const updatedMasked = settings.toObject({ getters: true });

    const changedKeys = Object.keys(allowedBody);
    const settingsChanges = buildFieldDiffs(beforeSettingsSnapshot, updatedRaw, [
      { field: 'brandName', label: 'Brand Name' },
      { field: 'deliveryChargeInsideDhaka', label: 'Inside Dhaka Delivery (৳)' },
      { field: 'deliveryChargeOutsideDhaka', label: 'Outside Dhaka Delivery (৳)' },
      { field: 'freeDeliveryThreshold', label: 'Free Delivery Threshold (৳)' },
      { field: 'platformCommissionRate', label: 'Commission Rate (%)' },
      { field: 'uiTemplates.theme', label: 'Theme' },
      { field: 'uiTemplates.navbar', label: 'Navbar Template' },
      { field: 'uiTemplates.footer', label: 'Footer Template' },
      { field: 'uiTemplates.productCard', label: 'Product Card Template' },
      { field: 'uiTemplates.logoShape', label: 'Logo Shape' },
      { field: 'courierConfig.activeProvider', label: 'Active Courier' },
      { field: 'paymentConfig.activeMethod', label: 'Active Payment' },
    ]);

    await logStaffActivity(session, {
      action: changedKeys.includes('uiTemplates') ? ACTIONS.UPDATE_SYSTEM_DESIGN : ACTIONS.UPDATE_SETTINGS,
      resource: 'Settings',
      method: 'POST',
      summary: formatDiffSummary(
        'Updated Settings',
        settingsChanges,
        `Updated settings (${changedKeys.slice(0, 5).join(', ')}${changedKeys.length > 5 ? ` +${changedKeys.length - 5} more` : ''})`
      ),
      changes: settingsChanges,
      details: { changedKeys },
    });

    return NextResponse.json(getMaskedSettings(updatedRaw, updatedMasked), { status: 200 });
  } catch (error: any) {
    console.error('CRITICAL: Error updating settings:', error);
    if (error.name === 'ValidationError') {
      console.error('Mongoose Validation Details:', JSON.stringify(error.errors, null, 2));
      const fieldErrors = Object.keys(error.errors || {}).join(', ');
      return NextResponse.json({
        message: `Validation Error: Missing or invalid fields (${fieldErrors}). Please ensure General Settings are filled.`,
        details: error.errors
      }, { status: 400 });
    }
    return NextResponse.json({ message: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

