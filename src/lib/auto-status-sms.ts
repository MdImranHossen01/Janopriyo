/* eslint-disable @typescript-eslint/no-explicit-any */
import User from '@/models/User';
import SmsLog from '@/models/SmsLog';
import ChatConversation from '@/models/ChatConversation';
import ChatMessage from '@/models/ChatMessage';
import GlobalSettings from '@/models/GlobalSettings';
import { normalizeBdPhone, triggerPusherEvent } from '@/lib/messaging';

const STAFF_ROLES = ['super_admin', 'admin', 'manager', 'moderator', 'store_manager'] as const;

export function buildAutoStatusSmsText(params: {
  status: string;
  customerName?: string;
  shortId?: string;
  totalAmount?: number;
}): string | null {
  const s = (params.status || '').trim().toLowerCase();
  const name = (params.customerName || '').trim() || 'স্যার/ম্যাম';
  const ref = params.shortId ? ` (#${params.shortId})` : '';
  const totalStr = params.totalAmount ? ` (মোট ৳${Math.round(params.totalAmount)})` : '';

  if (s === 'confirmed') {
    return `আসসালামু আলাইকুম ${name}, Janopriyo-তে আপনার অর্ডার${ref}${totalStr} কনফার্ম করা হয়েছে। খুব শীঘ্রই ডেলিভারির জন্য পাঠানো হবে। ধন্যবাদ!`;
  }
  if (s === 'processing' || s === 'ready for delivery') {
    return `আসসালামু আলাইকুম ${name}, আপনার অর্ডার${ref} প্যাকেজিং ও ডেলিভারির জন্য প্রস্তুত হচ্ছে। ধন্যবাদ — Janopriyo`;
  }
  if (s === 'released for delivery') {
    return `আসসালামু আলাইকুম ${name}, আপনার অর্ডার${ref} কুরিয়ারে হস্তান্তর করা হয়েছে। শীঘ্রই ডেলিভারি ম্যান যোগাযোগ করবেন। ধন্যবাদ — Janopriyo`;
  }
  if (s === 'delivered') {
    return `আসসালামু আলাইকুম ${name}, আপনার অর্ডার${ref} সফলভাবে ডেলিভারি হয়েছে! পণ্যটি কেমন লাগল তা জানাতে পারেন: https://www.janopriyo.com — ধন্যবাদ, Janopriyo`;
  }
  return null;
}

export async function dispatchAutoStatusSms(params: {
  adminEmail?: string | null;
  phone?: string | null;
  customerName?: string | null;
  status: string;
  shortId?: string;
  totalAmount?: number;
  orderId?: string;
}): Promise<{ queued: boolean; reason?: string }> {
  try {
    const rawPhone = String(params.phone || '').trim();
    const digits = rawPhone.replace(/\D/g, '');
    if (digits.length < 9) return { queued: false, reason: 'invalid_phone' };

    const message = buildAutoStatusSmsText({
      status: params.status,
      customerName: params.customerName || undefined,
      shortId: params.shortId,
      totalAmount: params.totalAmount,
    });
    if (!message) return { queued: false, reason: 'status_not_configured' };

    let adminUser: any = null;
    if (params.adminEmail) {
      adminUser = await User.findOne({ email: params.adminEmail, role: { $in: STAFF_ROLES } });
    }
    if (!adminUser?.callDeviceToken) {
      adminUser = await User.findOne({
        role: { $in: STAFF_ROLES },
        callDeviceToken: { $exists: true, $ne: '' },
        autoStatusSmsEnabled: { $ne: false },
      }).sort({ callDeviceLastSeenAt: -1 });
    }

    if (!adminUser?.callDeviceToken) {
      return { queued: false, reason: 'no_paired_device' };
    }
    if (adminUser.autoStatusSmsEnabled === false) {
      return { queued: false, reason: 'auto_sms_disabled' };
    }

    const normalizedPhone = normalizeBdPhone(rawPhone) || rawPhone;

    let conv: any = await ChatConversation.findOne({ channel: 'sms', externalId: normalizedPhone });
    if (!conv) {
      conv = await ChatConversation.create({
        channel: 'sms',
        externalId: normalizedPhone,
        customerName: (params.customerName || '').trim() || normalizedPhone,
        customerPhone: normalizedPhone,
        lastMessageText: message,
        lastMessageSender: 'admin',
        lastMessageAt: new Date(),
        unreadCount: 0,
        aiPaused: true,
        resellerId: null,
      });
    } else {
      conv.lastMessageText = message;
      conv.lastMessageSender = 'admin';
      conv.lastMessageAt = new Date();
      conv.isArchived = false;
      await conv.save();
    }

    const chatMsg = await ChatMessage.create({
      conversationId: conv._id,
      sender: 'admin',
      senderName: `${adminUser.name || 'Admin'} (Auto SMS)`,
      text: message,
      deliveryStatus: 'sent',
    });

    const smsLog = await SmsLog.create({
      adminId: adminUser._id,
      adminName: adminUser.name || 'Admin',
      adminEmail: adminUser.email,
      adminPhone: adminUser.callDevicePhone || adminUser.phone || '',
      customerPhone: normalizedPhone,
      customerName: conv.customerName,
      message,
      conversationId: conv._id,
      chatMessageId: chatMsg._id,
      orderId: params.orderId || undefined,
      status: 'queued',
    });

    const settings: any = await GlobalSettings.findOne().sort({ updatedAt: -1 }).lean();
    const simSlot = Number(adminUser.callDevicePreferredSim || 0);

    await triggerPusherEvent(settings?.messagingConfig, `admin-call-${adminUser.callDeviceToken}`, 'send-sms', {
      smsId: String(smsLog._id),
      phone: normalizedPhone,
      message,
      customerName: conv.customerName,
      simSlot,
    }).catch(() => {});

    await triggerPusherEvent(settings?.messagingConfig, 'unified-inbox', 'new-message', {
      conversationId: String(conv._id),
      conversation: conv.toObject(),
      message: chatMsg.toObject(),
    }).catch(() => {});

    return { queued: true };
  } catch (err) {
    console.error('[AutoStatusSms] Dispatch failed:', err);
    return { queued: false, reason: 'error' };
  }
}
