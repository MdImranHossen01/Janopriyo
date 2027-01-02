/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import dbConnect from '@/lib/db';
import GlobalSettings from '@/models/GlobalSettings';
import { getBdDateKeys } from '@/lib/ai-usage-tracker';

async function requireSuperAdmin() {
  const session = await auth();
  const role = (session?.user as any)?.role;
  return Boolean(session?.user && role === 'super_admin');
}

export async function GET() {
  try {
    if (!(await requireSuperAdmin())) {
      return NextResponse.json({ ok: false, message: 'Forbidden: Super Admin only' }, { status: 403 });
    }

    await dbConnect();
    const settings: any = await GlobalSettings.findOne()
      .sort({ updatedAt: -1 })
      .select('aiConfig aiUsage')
      .lean();

    const openRouterKey = (
      settings?.aiConfig?.openRouterApiKey ||
      process.env.OPENROUTER_API_KEY ||
      ''
    ).trim();
    const limitUsd = Math.max(0, Number(settings?.aiConfig?.creditLimitUsd ?? 0));
    const u = settings?.aiUsage || {};
    const { dailyDate, monthlyKey } = getBdDateKeys();

    const totalCostUsd = Math.max(0, Number(u.totalCostUsd ?? 0));
    const dailyCostUsd = u.dailyDate === dailyDate ? Math.max(0, Number(u.dailyCostUsd ?? 0)) : 0;
    const monthlyCostUsd = u.monthlyKey === monthlyKey ? Math.max(0, Number(u.monthlyCostUsd ?? 0)) : 0;
    const totalRequests = Math.max(0, Number(u.totalRequests ?? 0));
    const totalTokens = Math.max(0, Number(u.totalTokens ?? 0));
    const remainingUsd = limitUsd > 0 ? Math.max(0, limitUsd - totalCostUsd) : null;

    let masterKeyInfo: { label: string; usage: number; limit: number | null; remaining: number | null } | null = null;
    if (openRouterKey) {
      try {
        const res = await fetch('https://openrouter.ai/api/v1/key', {
          method: 'GET',
          headers: { Authorization: `Bearer ${openRouterKey}` },
          cache: 'no-store',
          signal: AbortSignal.timeout(6000),
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok && json?.data) {
          masterKeyInfo = {
            label: json.data.label || 'Master OpenRouter Key',
            usage: Number(json.data.usage ?? 0),
            limit: json.data.limit !== null && json.data.limit !== undefined ? Number(json.data.limit) : null,
            remaining:
              json.data.limit_remaining !== null && json.data.limit_remaining !== undefined
                ? Number(json.data.limit_remaining)
                : null,
          };
        }
      } catch {}
    }

    return NextResponse.json({
      ok: true,
      configured: Boolean(openRouterKey),
      data: {
        usage: totalCostUsd,
        usageDaily: dailyCostUsd,
        usageMonthly: monthlyCostUsd,
        totalRequests,
        totalTokens,
        limit: limitUsd > 0 ? limitUsd : null,
        limitRemaining: remainingUsd,
        limitReached: limitUsd > 0 && totalCostUsd >= limitUsd,
        lastUsedAt: u.lastUsedAt || null,
        masterKeyInfo,
        fetchedAt: new Date().toISOString(),
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, message: err?.message || 'Failed to fetch AI usage' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    if (!(await requireSuperAdmin())) {
      return NextResponse.json({ ok: false, message: 'Forbidden: Super Admin only' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    await dbConnect();
    let settings: any = await GlobalSettings.findOne().sort({ updatedAt: -1 }).select('_id').lean();
    if (!settings?._id) {
      settings = await GlobalSettings.create({});
    }

    const updateSet: Record<string, any> = {};
    if (body.creditLimitUsd !== undefined) {
      const parsed = Number(body.creditLimitUsd);
      if (!Number.isFinite(parsed) || parsed < 0) {
        return NextResponse.json({ ok: false, message: 'Invalid credit limit' }, { status: 400 });
      }
      updateSet['aiConfig.creditLimitUsd'] = parsed;
    }

    if (body.resetUsage === true) {
      const { dailyDate, monthlyKey } = getBdDateKeys();
      updateSet['aiUsage.totalCostUsd'] = 0;
      updateSet['aiUsage.dailyCostUsd'] = 0;
      updateSet['aiUsage.monthlyCostUsd'] = 0;
      updateSet['aiUsage.totalRequests'] = 0;
      updateSet['aiUsage.totalTokens'] = 0;
      updateSet['aiUsage.dailyDate'] = dailyDate;
      updateSet['aiUsage.monthlyKey'] = monthlyKey;
    }

    if (Object.keys(updateSet).length > 0) {
      await GlobalSettings.updateOne({ _id: settings._id }, { $set: updateSet });
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, message: err?.message || 'Failed to update AI limit' },
      { status: 500 }
    );
  }
}
