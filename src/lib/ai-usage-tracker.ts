/* eslint-disable @typescript-eslint/no-explicit-any */
import dbConnect from '@/lib/db';
import GlobalSettings from '@/models/GlobalSettings';

const INPUT_COST_PER_M = 0.1;  // $0.10 / 1M input tokens (google/gemini-2.5-flash-lite)
const OUTPUT_COST_PER_M = 0.4; // $0.40 / 1M output tokens (google/gemini-2.5-flash-lite)

export function getBdDateKeys(now = new Date()) {
  const bd = new Date(now.getTime() + 6 * 60 * 60 * 1000);
  const dailyDate = bd.toISOString().slice(0, 10);
  const monthlyKey = bd.toISOString().slice(0, 7);
  return { dailyDate, monthlyKey };
}

export async function checkAiCreditLimit(): Promise<{
  allowed: boolean;
  usedUsd: number;
  limitUsd: number;
  remainingUsd: number | null;
}> {
  try {
    await dbConnect();
    const settings: any = await GlobalSettings.findOne()
      .sort({ updatedAt: -1 })
      .select('aiConfig.creditLimitUsd aiUsage.totalCostUsd')
      .lean();
    const limitUsd = Math.max(0, Number(settings?.aiConfig?.creditLimitUsd ?? 0));
    const usedUsd = Math.max(0, Number(settings?.aiUsage?.totalCostUsd ?? 0));
    if (limitUsd > 0 && usedUsd >= limitUsd) {
      return { allowed: false, usedUsd, limitUsd, remainingUsd: 0 };
    }
    return {
      allowed: true,
      usedUsd,
      limitUsd,
      remainingUsd: limitUsd > 0 ? Math.max(0, limitUsd - usedUsd) : null,
    };
  } catch {
    return { allowed: true, usedUsd: 0, limitUsd: 0, remainingUsd: null };
  }
}

export async function recordAiUsage(params: {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  costUsd?: number;
}): Promise<void> {
  try {
    const promptTokens = Math.max(0, Number(params.promptTokens || 0));
    const completionTokens = Math.max(0, Number(params.completionTokens || 0));
    const totalTokens = Math.max(
      promptTokens + completionTokens,
      Number(params.totalTokens || 0)
    );
    const computedCost =
      (promptTokens * INPUT_COST_PER_M + completionTokens * OUTPUT_COST_PER_M) / 1_000_000;
    const cost =
      typeof params.costUsd === 'number' && params.costUsd > 0
        ? params.costUsd
        : computedCost > 0
        ? computedCost
        : 0.0001;

    await dbConnect();
    const settings: any = await GlobalSettings.findOne()
      .sort({ updatedAt: -1 })
      .select('_id aiUsage.dailyDate aiUsage.monthlyKey')
      .lean();
    if (!settings?._id) return;

    const now = new Date();
    const { dailyDate, monthlyKey } = getBdDateKeys(now);
    const sameDay = settings?.aiUsage?.dailyDate === dailyDate;
    const sameMonth = settings?.aiUsage?.monthlyKey === monthlyKey;

    const inc: Record<string, number> = {
      'aiUsage.totalCostUsd': cost,
      'aiUsage.totalRequests': 1,
      'aiUsage.totalTokens': totalTokens,
    };
    const set: Record<string, any> = {
      'aiUsage.dailyDate': dailyDate,
      'aiUsage.monthlyKey': monthlyKey,
      'aiUsage.lastUsedAt': now,
    };

    if (sameDay) {
      inc['aiUsage.dailyCostUsd'] = cost;
    } else {
      set['aiUsage.dailyCostUsd'] = cost;
    }

    if (sameMonth) {
      inc['aiUsage.monthlyCostUsd'] = cost;
    } else {
      set['aiUsage.monthlyCostUsd'] = cost;
    }

    await GlobalSettings.updateOne({ _id: settings._id }, { $inc: inc, $set: set });
  } catch (err) {
    console.warn('[AI Usage Tracker] Failed to record usage:', err);
  }
}
