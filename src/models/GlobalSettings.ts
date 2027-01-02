import mongoose, { Document, Model, Schema } from 'mongoose';

export interface IGlobalSettings extends Document {
  brandName: string;
  contact?: {
    email?: string;
    phone?: string;
    address?: string;
  };
  logoUrl?: string;
  socialLinks?: {
    facebook?: string;
    twitter?: string;
    instagram?: string;
    youtube?: string;
    linkedin?: string;
    tiktok?: string;
    whatsapp?: string;
  };
  marqueeText?: string;
  platformCommissionRate?: number;
  freeDeliveryThreshold?: number;
  deliveryChargeInsideDhaka?: number;
  deliveryChargeOutsideDhaka?: number;
  metaTitle?: string;
  metaDescription?: string;
  googleTagManagerId?: string;
  searchConsoleMeta?: string;
  facebookDomainVerification?: string;
  metaPixelId?: string;
  facebookAccessToken?: string;
  facebookTestEventCode?: string;
  tiktokPixelId?: string;
  tiktokAccessToken?: string;
  tiktokDomainVerification?: string;
  tiktokTestEventCode?: string;
  courierConfig?: {
    activeProvider?: 'steadfast' | 'pathao' | 'redx' | 'none';
    steadfast?: {
      apiKey?: string;
      secretKey?: string;
    };
    steadfastAccounts?: {
      id: string;
      name: string;
      apiKey: string;
      secretKey: string;
      isDefault?: boolean;
      managerUserId?: string;
      managerName?: string;
      pathaoStoreId?: string;
      redxPickupStoreId?: string;
      redxApiKey?: string;
    }[];
    pathao?: {
      apiToken?: string;
      storeId?: string;
      isSandbox?: boolean;
    };
    redx?: {
      apiKey?: string;
      isSandbox?: boolean;
    };
    steadfastWebhookToken?: string;
    pathaoWebhookSecret?: string;
    redxWebhookToken?: string;
    bdCourier?: {
      apiKey?: string;
    };
  };
  subscriptionConfig?: {
    activationThreshold?: number;
    rewardPercentage?: number;
  };
  paymentConfig?: {
    activeMethod?: 'sslcommerz' | 'stripe' | 'none';
    activeMethods?: string[];
    cashOnDelivery?: boolean;
    sslcommerz?: {
      storeId?: string;
      storePassword?: string;
      isSandbox?: boolean;
      active?: boolean;
    };
    stripe?: {
      secretKey?: string;
      publishableKey?: string;
      webhookSecret?: string;
      active?: boolean;
    };
    bkash?: {
      active?: boolean;
      appKey?: string;
      appSecret?: string;
      username?: string;
      password?: string;
      isSandbox?: boolean;
    };
    nagad?: {
      active?: boolean;
      merchantId?: string;
      merchantNumber?: string;
      publicKey?: string;
      privateKey?: string;
      isSandbox?: boolean;
    };
  };
  manualPaymentConfig?: {
    bkash?: { number: string; qrCode?: string; active: boolean };
    nagad?: { number: string; qrCode?: string; active: boolean };
    rocket?: { number: string; qrCode?: string; active: boolean };
    banglaQr?: { qrCode?: string; active: boolean };
    instructions?: string;
  };
  googleAnalyticsId?: string; // GA4 Measurement ID (G-XXXXXX)
  googleAnalyticsPropertyId?: string; // GA4 Property ID (Numeric)
  googleSearchConsoleId?: string; // Search Console Site URL (e.g. https://www.example.com/ or sc-domain:example.com)
  superAdminNote?: string;
  googleAuthConfig?: {
    clientId?: string;
    clientSecret?: string;
  };
  aiConfig?: {
    enabled?: boolean;
    geminiApiKey?: string;
    openRouterApiKey?: string;
    creditLimitUsd?: number;
  };
  aiUsage?: {
    totalCostUsd?: number;
    dailyCostUsd?: number;
    monthlyCostUsd?: number;
    dailyDate?: string;
    monthlyKey?: string;
    totalRequests?: number;
    totalTokens?: number;
    lastUsedAt?: Date;
  };
  uiTemplates?: {
    layout?: string;
    navbar?: string;
    hero?: string;
    categories?: string;
    productCard?: string;
    productDetail?: string;
    blogDetail?: string;
    shopListing?: string;
    blogListing?: string;
    footer?: string;
    splashScreen?: string;
    authPage?: string;
    theme?: string;
    logoFont?: string;
    bodyFont?: string;
    logoShape?: 'square' | 'rounded';
  };
  saasSubscription?: {
    expiryDate: Date;
    status: 'Active' | 'Expired' | 'Suspended';
  };
  vercelUsageConfig?: {
    showToAdmin?: boolean;
    monthlyLimitUsd?: number;
    cachedSnapshot?: any;
    cachedAt?: Date;
  };
  messagingConfig?: {
    enabled?: boolean;
    websiteLiveChat?: boolean;
    messenger?: boolean;
    instagram?: boolean;
    whatsapp?: boolean;
    aiAutoReply?: boolean;
    fbCommentAutoReply?: boolean;
    mobileSmsCall?: boolean;
    welcomeMessage?: string;
    aiSystemPrompt?: string;
    fbCommentKeywords?: string;
    fbCommentPublicReply?: string;
    fbCommentPrivateReply?: string;
    pusherAppId?: string;
    pusherKey?: string;
    pusherSecret?: string;
    pusherCluster?: string;
    metaPageId?: string;
    metaPageAccessToken?: string;
    metaWebhookVerifyToken?: string;
    whatsappPhoneNumberId?: string;
    whatsappAccessToken?: string;
    quickReplies?: { shortcut: string; text: string }[];
  };
  footerNavigation?: {
    label: string;
    href: string;
  }[];
  testimonials?: {
    name: string;
    role: string;
    content: string;
    image: string;
    rating: number;
  }[];
  createdAt: Date;
  updatedAt: Date;
}

import { encrypt, decrypt } from '@/lib/encryption';

const GlobalSettingsSchema: Schema<IGlobalSettings> = new Schema(
  {
    brandName: { type: String },
    contact: { type: Object, default: {} },
    logoUrl: { type: String, default: '/logo.webp' },
    socialLinks: { type: Object, default: {} },
    marqueeText: { type: String },
    platformCommissionRate: { type: Number, default: 10, min: 0, max: 100 },
    freeDeliveryThreshold: { type: Number, default: 0 },
    deliveryChargeInsideDhaka: { type: Number, default: 60 },
    deliveryChargeOutsideDhaka: { type: Number, default: 120 },
    metaTitle: { type: String, default: '' },
    metaDescription: { type: String, default: '' },
    googleTagManagerId: { type: String },
    searchConsoleMeta: { type: String },
    facebookDomainVerification: { type: String },
    metaPixelId: { type: String },
    facebookAccessToken: { type: String },
    facebookTestEventCode: { type: String },
    tiktokPixelId: { type: String },
    tiktokAccessToken: { type: String },
    tiktokDomainVerification: { type: String },
    tiktokTestEventCode: { type: String },
    courierConfig: { type: Object, default: { activeProvider: 'none' } },
    subscriptionConfig: { type: Object, default: { activationThreshold: 5000, rewardPercentage: 5 } },
    paymentConfig: { type: Object, default: { activeMethod: 'none' } },
    manualPaymentConfig: { type: Object, default: {} },
    googleAnalyticsId: { type: String },
    googleAnalyticsPropertyId: { type: String },
    googleSearchConsoleId: { type: String },
    superAdminNote: { type: String },
    googleAuthConfig: {
      clientId: { type: String, default: '' },
      clientSecret: { type: String, default: '' },
    },
    aiConfig: {
      enabled: { type: Boolean, default: false },
      geminiApiKey: { type: String },
      openRouterApiKey: { type: String },
      creditLimitUsd: { type: Number, default: 0 },
    },
    aiUsage: {
      totalCostUsd: { type: Number, default: 0 },
      dailyCostUsd: { type: Number, default: 0 },
      monthlyCostUsd: { type: Number, default: 0 },
      dailyDate: { type: String, default: '' },
      monthlyKey: { type: String, default: '' },
      totalRequests: { type: Number, default: 0 },
      totalTokens: { type: Number, default: 0 },
      lastUsedAt: { type: Date },
    },
    uiTemplates: { type: Object, default: {} },
    saasSubscription: {
      expiryDate: { type: Date, index: true },
      status: { type: String, enum: ['Active', 'Expired', 'Suspended'], default: 'Active' },
    },
    vercelUsageConfig: {
      showToAdmin: { type: Boolean, default: false },
      monthlyLimitUsd: { type: Number, default: 4 },
      cachedSnapshot: { type: Schema.Types.Mixed },
      cachedAt: { type: Date },
    },
    messagingConfig: {
      type: Object,
      default: {
        enabled: false,
        websiteLiveChat: false,
        messenger: false,
        instagram: false,
        whatsapp: false,
        aiAutoReply: false,
        fbCommentAutoReply: false,
        mobileSmsCall: true,
        welcomeMessage: 'আসসালামু আলাইকুম! কীভাবে সাহায্য করতে পারি?',
        fbCommentKeywords: 'price,dam,দাম,কত,order,অর্ডার,inbox',
        fbCommentPublicReply: 'ধন্যবাদ! আপনার ইনবক্সে বিস্তারিত ও দাম পাঠানো হয়েছে।',
        fbCommentPrivateReply: 'আসসালামু আলাইকুম! আমাদের পোস্টে কমেন্ট করার জন্য ধন্যবাদ। কোন প্রোডাক্টটি সম্পর্কে জানতে চান?',
        pusherCluster: 'ap2',
      },
    },
    footerNavigation: [
      {
        label: { type: String },
        href: { type: String },
      }
    ],
    testimonials: [
      {
        name: { type: String },
        role: { type: String },
        content: { type: String },
        image: { type: String },
        rating: { type: Number, default: 5 },
      }
    ],
  },
  {
    timestamps: true,
    toJSON: {
      getters: false, // Prevent automatic decryption and exposure in API responses
      transform: (doc, ret) => {
        // Security: Explicitly remove sensitive courier credentials from serialized output
        if (ret.courierConfig) {
          delete ret.courierConfig.steadfast;
          delete ret.courierConfig.steadfastAccounts;
          delete ret.courierConfig.pathao;
          delete ret.courierConfig.redx;
          delete ret.courierConfig.steadfastWebhookToken;
          delete ret.courierConfig.pathaoWebhookSecret;
          delete ret.courierConfig.redxWebhookToken;
        }
        // Security: Remove sensitive Payment credentials
        if (ret.paymentConfig) {
          delete ret.paymentConfig.sslcommerz;
          delete ret.paymentConfig.bkash;
          delete ret.paymentConfig.nagad;
          if (ret.paymentConfig.stripe) {
            delete ret.paymentConfig.stripe.secretKey;
            delete ret.paymentConfig.stripe.webhookSecret;
          }
        }
        // Security: Remove sensitive Messaging credentials from public JSON
        if (ret.messagingConfig) {
          delete ret.messagingConfig.pusherSecret;
          delete ret.messagingConfig.metaPageAccessToken;
          delete ret.messagingConfig.metaWebhookVerifyToken;
          delete ret.messagingConfig.whatsappAccessToken;
        }
        return ret;
      }
    },
    toObject: { getters: true } // Keep getters enabled for internal server-side logic
  }
);

const GlobalSettings: Model<IGlobalSettings> =
  mongoose.models.GlobalSettings || mongoose.model<IGlobalSettings>('GlobalSettings', GlobalSettingsSchema);

export default GlobalSettings;
