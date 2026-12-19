import { NextRequest } from "next/server";
import { apiError, apiSuccess, handleApiError } from "@/lib/api";
import { requireAuth } from "@/lib/auth";
import { isValidDateKey } from "@/lib/date";
import { getDashboardData } from "@/services/dashboard.service";

export async function GET(request: NextRequest) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const dateParam = request.nextUrl.searchParams.get("date") || undefined;
    if (dateParam && !isValidDateKey(dateParam)) {
      return apiError("Invalid date format. Use YYYY-MM-DD.", 400);
    }

    const data = await getDashboardData(session.userId, dateParam);
    return apiSuccess(data);
  } catch (error) {
    return handleApiError(error);
  }
}
