import { apiSuccess, handleApiError } from "@/lib/api";
import { requireAuth } from "@/lib/auth";
import { getAnalyticsData } from "@/services/analytics.service";

export async function GET() {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const analytics = await getAnalyticsData(session.userId);
    return apiSuccess({
      streak: analytics.streak,
      dsa: analytics.dsa,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
