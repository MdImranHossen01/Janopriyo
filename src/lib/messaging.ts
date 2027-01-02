/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from 'crypto';
import { decrypt } from '@/lib/encryption';
import Product from '@/models/Product';
import type { IChatConversation } from '@/models/ChatConversation';

export function safeDecrypt(val?: string | null): string {
  if (!val) return '';
  try {
    return decrypt(val) || '';
  } catch {
    return val;
  }
}

/**
 * Normalizes a Bangladeshi phone number (Bangla/English digits, +880/880/+88/00880/spaces/dashes)
 * to a clean 11-digit 01XXXXXXXXX format.
 */
export function normalizeBdPhone(phone?: string | null): string {
  if (!phone) return '';
  const banglaDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  let normalized = String(phone).trim();
  for (let i = 0; i < 10; i++) {
    normalized = normalized.replace(new RegExp(banglaDigits[i], 'g'), String(i));
  }
  let cleaned = normalized.replace(/[^0-9]/g, '');
  if (cleaned.startsWith('00880')) {
    cleaned = cleaned.substring(4);
  } else if (cleaned.startsWith('0088')) {
    cleaned = cleaned.substring(4);
  } else if (cleaned.startsWith('880')) {
    cleaned = cleaned.substring(2);
  } else if (cleaned.startsWith('88')) {
    cleaned = cleaned.substring(2);
  }
  if (cleaned.length === 10 && !cleaned.startsWith('0')) {
    cleaned = '0' + cleaned;
  }
  return cleaned;
}

/**
 * Extracts and normalizes the first valid 11-digit BD mobile number (01[3-9]XXXXXXXX)
 * from any free-form chat message text (supports Bangla/English digits, +880, 880, +88, spaces, dashes).
 */
export function extractBdPhoneFromText(text?: string | null): string | null {
  if (!text) return null;
  const banglaDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  let ascii = String(text);
  for (let i = 0; i < 10; i++) {
    ascii = ascii.replace(new RegExp(banglaDigits[i], 'g'), String(i));
  }
  const match = ascii.match(/(?:(?:\+|00)?88)?[\s\-]*0?1[3-9](?:[\s\-]*\d){8}/);
  if (!match) return null;
  const normalized = normalizeBdPhone(match[0]);
  return /^01[3-9]\d{8}$/.test(normalized) ? normalized : null;
}

/**
 * Zero-dependency Pusher HTTP REST API event trigger (works natively on Vercel Serverless).
 */
export async function triggerPusherEvent(
  messagingConfig: any,
  channel: string,
  eventName: string,
  payload: Record<string, any>
): Promise<boolean> {
  try {
    const appId = messagingConfig?.pusherAppId?.trim();
    const key = messagingConfig?.pusherKey?.trim();
    const secret = safeDecrypt(messagingConfig?.pusherSecret)?.trim();
    const cluster = (messagingConfig?.pusherCluster || 'ap2').trim();

    if (!appId || !key || !secret) return false;

    const bodyStr = JSON.stringify({
      name: eventName,
      channels: [channel],
      data: JSON.stringify(payload),
    });

    const bodyMd5 = crypto.createHash('md5').update(bodyStr).digest('hex');
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const path = `/apps/${appId}/events`;

    const queryParams = [
      `auth_key=${key}`,
      `auth_timestamp=${timestamp}`,
      `auth_version=1.0`,
      `body_md5=${bodyMd5}`,
    ].join('&');

    const stringToSign = `POST\n${path}\n${queryParams}`;
    const signature = crypto
      .createHmac('sha256', secret)
      .update(stringToSign)
      .digest('hex');

    const url = `https://api-${cluster}.pusher.com${path}?${queryParams}&auth_signature=${signature}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: bodyStr,
    });

    return res.ok;
  } catch (err) {
    console.error('[Pusher Trigger Error]', err);
    return false;
  }
}

/**
 * Send an outbound message to Messenger, Instagram DM, WhatsApp Cloud API, or Website Live Chat.
 */
export interface DirectFilePayload {
  buffer: Buffer;
  fileName: string;
  mimeType: string;
  mediaType: 'image' | 'file' | 'audio' | 'video';
}

export async function sendChannelMessage(
  messagingConfig: any,
  conversation: Pick<IChatConversation, 'channel' | 'externalId' | 'commentId'>,
  text: string,
  mediaUrl?: string,
  options?: { commentReplyMode?: 'public' | 'private'; directFile?: DirectFilePayload }
): Promise<{ ok: boolean; externalMessageId?: string; mediaUrl?: string; error?: string }> {
  const { channel, externalId } = conversation;

  if (channel === 'fb_comment') {
    const pageToken = safeDecrypt(messagingConfig?.metaPageAccessToken)?.trim();
    if (!pageToken) {
      return { ok: false, error: 'Meta Page Access Token is not configured.' };
    }
    const targetCommentId = conversation.commentId || externalId;
    if (!targetCommentId) {
      return { ok: false, error: 'Comment ID is missing for this conversation.' };
    }

    if (options?.commentReplyMode === 'private') {
      const messagePayload = mediaUrl
        ? { attachment: { type: 'image', payload: { url: mediaUrl, is_reusable: true } } }
        : { text };
      const res = await fetch(
        `https://graph.facebook.com/v21.0/me/messages?access_token=${encodeURIComponent(pageToken)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recipient: { comment_id: targetCommentId },
            message: messagePayload,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: data?.error?.message || `Meta Private Reply HTTP ${res.status}` };
      }
      return { ok: true, externalMessageId: data?.message_id };
    }

    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(targetCommentId)}/comments?access_token=${encodeURIComponent(pageToken)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(text ? { message: text } : {}),
          ...(mediaUrl ? { attachment_url: mediaUrl } : {}),
        }),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: data?.error?.message || `Meta Comment Reply HTTP ${res.status}` };
    }
    return { ok: true, externalMessageId: data?.id };
  }

  if (channel === 'website') {
    await triggerPusherEvent(messagingConfig, `website-chat-${externalId}`, 'new-message', {
      text,
      mediaUrl,
      sender: 'admin',
      createdAt: new Date().toISOString(),
    });
    return { ok: true };
  }

  if (channel === 'messenger' || channel === 'instagram') {
    const pageToken = safeDecrypt(messagingConfig?.metaPageAccessToken)?.trim();
    if (!pageToken) {
      return { ok: false, error: 'Meta Page Access Token is not configured in System Design.' };
    }

    let data: any = {};
    if (options?.directFile) {
      const df = options.directFile;
      const fd = new FormData();
      fd.append('recipient', JSON.stringify({ id: externalId }));
      fd.append('messaging_type', 'RESPONSE');
      fd.append(
        'message',
        JSON.stringify({
          attachment: {
            type: df.mediaType,
            payload: { is_reusable: true },
          },
        })
      );
      fd.append(
        'filedata',
        new Blob([new Uint8Array(df.buffer)], { type: df.mimeType || 'application/octet-stream' }),
        df.fileName || 'attachment'
      );

      const res = await fetch(
        `https://graph.facebook.com/v21.0/me/messages?access_token=${encodeURIComponent(pageToken)}`,
        { method: 'POST', body: fd }
      );
      data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: data?.error?.message || `Meta File API HTTP ${res.status}` };
      }

      if (text) {
        await fetch(
          `https://graph.facebook.com/v21.0/me/messages?access_token=${encodeURIComponent(pageToken)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              recipient: { id: externalId },
              messaging_type: 'RESPONSE',
              message: { text },
            }),
          }
        ).catch(() => {});
      }

      return { ok: true, externalMessageId: data?.message_id };
    }

    const messagePayload = mediaUrl
      ? {
          attachment: {
            type: 'image',
            payload: { url: mediaUrl, is_reusable: true },
          },
        }
      : { text };

    const res = await fetch(
      `https://graph.facebook.com/v21.0/me/messages?access_token=${encodeURIComponent(pageToken)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipient: { id: externalId },
          messaging_type: 'RESPONSE',
          message: messagePayload,
        }),
      }
    );

    data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: data?.error?.message || `Meta API HTTP ${res.status}` };
    }

    // If both image & text were sent, send text as a follow-up message
    if (mediaUrl && text) {
      await fetch(
        `https://graph.facebook.com/v21.0/me/messages?access_token=${encodeURIComponent(pageToken)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recipient: { id: externalId },
            messaging_type: 'RESPONSE',
            message: { text },
          }),
        }
      ).catch(() => {});
    }

    return { ok: true, externalMessageId: data?.message_id };
  }

  if (channel === 'whatsapp') {
    const waToken = safeDecrypt(messagingConfig?.whatsappAccessToken)?.trim();
    const phoneNumberId = messagingConfig?.whatsappPhoneNumberId?.trim();
    if (!waToken || !phoneNumberId) {
      return { ok: false, error: 'WhatsApp Phone Number ID or Access Token is not configured.' };
    }

    if (options?.directFile) {
      const df = options.directFile;
      const cleanMime = (df.mimeType || 'application/octet-stream').split(';')[0].trim();
      const uploadFd = new FormData();
      uploadFd.append('messaging_product', 'whatsapp');
      uploadFd.append('type', cleanMime);
      uploadFd.append(
        'file',
        new Blob([new Uint8Array(df.buffer)], { type: cleanMime }),
        df.fileName || 'attachment'
      );

      const uploadRes = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/media`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${waToken}` },
        body: uploadFd,
      });
      const uploadData = await uploadRes.json().catch(() => ({}));
      if (!uploadRes.ok || !uploadData?.id) {
        return { ok: false, error: uploadData?.error?.message || `WhatsApp Media Upload HTTP ${uploadRes.status}` };
      }

      const waType = df.mediaType === 'file' ? 'document' : df.mediaType;
      const mediaObj: any = { id: uploadData.id };
      if (waType === 'document') {
        mediaObj.filename = df.fileName || 'file';
        if (text) mediaObj.caption = text;
      } else if ((waType === 'image' || waType === 'video') && text) {
        mediaObj.caption = text;
      }

      const sendRes = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${waToken}`,
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: externalId,
          type: waType,
          [waType]: mediaObj,
        }),
      });
      const sendData = await sendRes.json().catch(() => ({}));
      if (!sendRes.ok) {
        return { ok: false, error: sendData?.error?.message || `WhatsApp API HTTP ${sendRes.status}` };
      }

      if (waType === 'audio' && text) {
        await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${waToken}`,
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: externalId,
            type: 'text',
            text: { preview_url: true, body: text },
          }),
        }).catch(() => {});
      }

      return {
        ok: true,
        externalMessageId: sendData?.messages?.[0]?.id,
        mediaUrl: `/api/inbox/wa-media?id=${encodeURIComponent(String(uploadData.id))}`,
      };
    }

    const bodyPayload: any = mediaUrl
      ? {
          messaging_product: 'whatsapp',
          to: externalId,
          type: 'image',
          image: { link: mediaUrl, ...(text ? { caption: text } : {}) },
        }
      : {
          messaging_product: 'whatsapp',
          to: externalId,
          type: 'text',
          text: { preview_url: true, body: text },
        };

    const res = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${waToken}`,
      },
      body: JSON.stringify(bodyPayload),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: data?.error?.message || `WhatsApp API HTTP ${res.status}` };
    }

    return { ok: true, externalMessageId: data?.messages?.[0]?.id };
  }

  return { ok: false, error: `Unsupported channel: ${channel}` };
}

/**
 * Generate a concise, helpful store-aware AI auto-reply using Gemini (@google/genai).
 */
export async function generateAiAutoReply(
  settings: any,
  incomingText: string,
  recentHistory: { sender: string; text: string }[] = []
): Promise<string | null> {
  try {
    const { checkAiCreditLimit, recordAiUsage } = await import('@/lib/ai-usage-tracker');
    const creditStatus = await checkAiCreditLimit();
    if (!creditStatus.allowed) return null;

    const geminiKey =
      safeDecrypt(settings?.aiConfig?.geminiApiKey)?.trim() ||
      process.env.GEMINI_API_KEY ||
      '';
    const openRouterKey =
      safeDecrypt(settings?.aiConfig?.openRouterApiKey)?.trim() ||
      process.env.OPENROUTER_API_KEY ||
      '';
    if (!geminiKey && !openRouterKey) return null;

    // Fetch up to 8 relevant in-stock products using keyword match or latest
    const keywords = incomingText
      .replace(/[^\w\u0980-\u09FF\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3)
      .slice(0, 4);

    let products: any[] = [];
    if (keywords.length > 0) {
      const regex = new RegExp(keywords.join('|'), 'i');
      products = await Product.find({
        isPublished: true,
        $or: [{ name: regex }, { tags: regex }],
      })
        .select('name price salePrice stock slug')
        .limit(6)
        .lean();
    }
    if (products.length === 0) {
      products = await Product.find({ isPublished: true })
        .sort({ isFeatured: -1, createdAt: -1 })
        .select('name price salePrice stock slug')
        .limit(6)
        .lean();
    }

    const storeName = settings?.brandName || process.env.NEXT_PUBLIC_STORE_NAME || 'Our Store';
    const insideDhaka = settings?.deliveryChargeInsideDhaka ?? 60;
    const outsideDhaka = settings?.deliveryChargeOutsideDhaka ?? 120;
    const phone = settings?.contact?.phone || '';
    const rootUrl = process.env.NEXT_PUBLIC_APP_URL || '';

    const catalogContext = products
      .map(
        (p) =>
          `- ${p.name}: ৳${p.salePrice && p.salePrice > 0 ? p.salePrice : p.price} (Stock: ${p.stock > 0 ? 'In Stock' : 'Out of Stock'})${rootUrl ? ` | ${rootUrl}/product/${p.slug}` : ''}`
      )
      .join('\n');

    const historyText = recentHistory
      .slice(-6)
      .map((m) => `${m.sender === 'customer' ? 'Customer' : 'Assistant'}: ${m.text}`)
      .join('\n');

    const customInstructions = settings?.messagingConfig?.aiSystemPrompt?.trim() || '';

    const prompt = `You are a polite, concise e-commerce sales assistant for "${storeName}".
Reply in the same language the customer uses (Bengali, Banglish, or English). Keep replies under 3-4 short sentences.
Delivery Charges: Inside Dhaka ৳${insideDhaka}, Outside Dhaka ৳${outsideDhaka}.
${phone ? `Support Phone: ${phone}` : ''}
${customInstructions ? `Extra Instructions: ${customInstructions}` : ''}

Available Store Products:
${catalogContext || 'Ask the customer which product they are looking for.'}

Recent Conversation:
${historyText}
Customer: ${incomingText}
Assistant:`;

    if (openRouterKey) {
      const models = [
        'google/gemini-2.5-flash-lite',
        'google/gemini-3.1-flash-lite',
        'google/gemini-3.5-flash-lite',
        'google/gemini-2.5-flash',
      ];
      for (const model of models) {
        try {
          const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${openRouterKey}`,
              'Content-Type': 'application/json',
              'HTTP-Referer': rootUrl || 'https://www.jiapixel.com',
              'X-Title': `${storeName} AI Inbox`,
            },
            body: JSON.stringify({
              model,
              messages: [{ role: 'user', content: prompt }],
              max_tokens: 600,
              usage: { include: true },
            }),
          });
          if (res.ok) {
            const data = await res.json();
            const txt = data?.choices?.[0]?.message?.content?.trim();
            if (txt) {
              await recordAiUsage({
                promptTokens: data.usage?.prompt_tokens,
                completionTokens: data.usage?.completion_tokens,
                totalTokens: data.usage?.total_tokens,
                costUsd: typeof data.usage?.cost === 'number' ? data.usage.cost : undefined,
              });
              return txt;
            }
          }
        } catch {}
      }
    }

    if (geminiKey) {
      const { GoogleGenAI } = await import('@google/genai');
      const ai = new GoogleGenAI({ apiKey: geminiKey });
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt,
      });

      const reply = response?.text?.trim();
      if (reply) return reply;
    }

    return null;
  } catch (err) {
    console.error('[AI Auto-Reply Error]', err);
    return null;
  }
}

export interface MetaSenderProfile {
  name: string;
  profileUrl: string;
}

export async function fetchMetaSenderProfile(
  channel: 'messenger' | 'instagram',
  senderId: string,
  pageToken?: string
): Promise<MetaSenderProfile> {
  const token = pageToken?.trim();
  const id = String(senderId || '').trim();
  if (!token || !id) return { name: '', profileUrl: '' };

  let name = '';
  let profileUrl = '';

  try {
    const fields = channel === 'instagram' ? 'name,username' : 'first_name,last_name,name';
    const profileRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(id)}?fields=${fields}&access_token=${encodeURIComponent(token)}`,
      { signal: AbortSignal.timeout(4000) }
    );
    if (profileRes.ok) {
      const p: any = await profileRes.json().catch(() => ({}));
      const username = String(p?.username || '').trim().replace(/^@/, '');
      name =
        String(p?.name || '').trim() ||
        [p?.first_name, p?.last_name].filter(Boolean).join(' ').trim() ||
        (username ? `@${username}` : '');
      if (channel === 'instagram' && username) {
        profileUrl = `https://www.instagram.com/${encodeURIComponent(username)}/`;
      }
    }
  } catch {
    // fallback below
  }

  if (channel === 'messenger' && (!name || !profileUrl)) {
    try {
      const convRes = await fetch(
        `https://graph.facebook.com/v21.0/me/conversations?user_id=${encodeURIComponent(id)}&fields=link,participants&access_token=${encodeURIComponent(token)}`,
        { signal: AbortSignal.timeout(4000) }
      );
      if (convRes.ok) {
        const cData: any = await convRes.json().catch(() => ({}));
        const firstConv = cData?.data?.[0];
        const participants = firstConv?.participants?.data;
        if (!name && Array.isArray(participants)) {
          const match = participants.find((pt: any) => String(pt?.id || '') === id);
          if (match?.name && String(match.name).trim()) {
            name = String(match.name).trim();
          }
        }
      }
    } catch {
      // non-blocking
    }
  }

  return { name, profileUrl };
}
