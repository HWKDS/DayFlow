import { apiSuccess, handleApiError } from "@/lib/api";
import { requireAuth } from "@/lib/auth";
import { ensureUserSettings } from "@/services/bootstrap";

export async function GET() {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const settings = await ensureUserSettings(session.userId);
    return apiSuccess({
      user: {
        id: session.userId,
        email: session.email,
        name: session.name,
        role: session.role,
      },
      settings: {
        dailyDsaTarget: settings.dailyDsaTarget,
        timezone: settings.timezone,
        theme: settings.theme,
        autoScheduleDsa: settings.autoScheduleDsa,
        taskCategories: settings.taskCategories,
        defaultPriority: settings.defaultPriority,
        autoGenerateRecurring: settings.autoGenerateRecurring,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
