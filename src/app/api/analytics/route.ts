import { apiSuccess, handleApiError } from "@/lib/api";
import { requireAuth } from "@/lib/auth";
import { getAnalyticsData } from "@/services/analytics.service";

export async function GET() {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const data = await getAnalyticsData(session.userId);
    return apiSuccess(data);
  } catch (error) {
    return handleApiError(error);
  }
}
