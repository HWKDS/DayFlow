import { NextRequest } from "next/server";
import { apiSuccess, handleApiError } from "@/lib/api";
import { requireAuth } from "@/lib/auth";
import { getLocalDateKey } from "@/lib/date";
import { updateSettingsSchema } from "@/lib/validation";
import { ensureUserSettings } from "@/services/bootstrap";
import { getOrCreateDailyPlan } from "@/services/dsa.service";

export async function GET() {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const settings = await ensureUserSettings(session.userId);
    return apiSuccess({
      settings: {
        dailyDsaTarget: settings.dailyDsaTarget,
        timezone: settings.timezone,
        theme: settings.theme,
        autoScheduleDsa: settings.autoScheduleDsa,
        topicOrder: settings.topicOrder,
        taskCategories: settings.taskCategories,
        defaultPriority: settings.defaultPriority,
        autoGenerateRecurring: settings.autoGenerateRecurring,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const body = await request.json();
    const parsed = updateSettingsSchema.parse(body);

    const settings = await ensureUserSettings(session.userId);
    const prevTarget = settings.dailyDsaTarget;

    if (parsed.dailyDsaTarget !== undefined) {
      settings.dailyDsaTarget = parsed.dailyDsaTarget;
    }
    if (parsed.timezone !== undefined) settings.timezone = parsed.timezone;
    if (parsed.theme !== undefined) settings.theme = parsed.theme;
    if (parsed.autoScheduleDsa !== undefined) {
      settings.autoScheduleDsa = parsed.autoScheduleDsa;
    }
    if (parsed.topicOrder !== undefined) settings.topicOrder = parsed.topicOrder;
    if (parsed.taskCategories !== undefined) {
      settings.taskCategories = parsed.taskCategories;
    }
    if (parsed.defaultPriority !== undefined) {
      settings.defaultPriority = parsed.defaultPriority;
    }
    if (parsed.autoGenerateRecurring !== undefined) {
      settings.autoGenerateRecurring = parsed.autoGenerateRecurring;
    }

    await settings.save();

    // If user raised their daily DSA target, top up today's plan safely (no removals, no duplicates)
    if (
      parsed.dailyDsaTarget !== undefined &&
      parsed.dailyDsaTarget > prevTarget
    ) {
      const today = getLocalDateKey(new Date(), settings.timezone);
      await getOrCreateDailyPlan(session.userId, today, { fillToTarget: true });
    }

    return apiSuccess({
      settings: {
        dailyDsaTarget: settings.dailyDsaTarget,
        timezone: settings.timezone,
        theme: settings.theme,
        autoScheduleDsa: settings.autoScheduleDsa,
        topicOrder: settings.topicOrder,
        taskCategories: settings.taskCategories,
        defaultPriority: settings.defaultPriority,
        autoGenerateRecurring: settings.autoGenerateRecurring,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
