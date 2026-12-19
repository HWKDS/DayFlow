import { NextRequest } from "next/server";
import { apiSuccess, handleApiError } from "@/lib/api";
import { requireAuth } from "@/lib/auth";
import { getTaskHistory } from "@/services/task.service";

export async function GET(request: NextRequest) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const limitRaw = Number(request.nextUrl.searchParams.get("limit") || "100");
    const limit = Number.isFinite(limitRaw)
      ? Math.min(Math.max(10, limitRaw), 500)
      : 100;
    const history = await getTaskHistory(session.userId, limit);
    return apiSuccess(history);
  } catch (error) {
    return handleApiError(error);
  }
}
