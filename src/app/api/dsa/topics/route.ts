import { apiSuccess, handleApiError } from "@/lib/api";
import { requireAuth } from "@/lib/auth";
import { getTopicsSummary } from "@/services/dsa.service";

export async function GET() {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const summary = await getTopicsSummary(session.userId);
    return apiSuccess(summary);
  } catch (error) {
    return handleApiError(error);
  }
}
