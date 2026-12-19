import { NextRequest } from "next/server";
import { apiError, apiSuccess, handleApiError } from "@/lib/api";
import { requireAuth } from "@/lib/auth";
import { getLocalDateKey } from "@/lib/date";
import { ensureUserSettings } from "@/services/bootstrap";
import { getCalendarMonth } from "@/services/calendar.service";

export async function GET(request: NextRequest) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const settings = await ensureUserSettings(session.userId);
    const today = getLocalDateKey(new Date(), settings.timezone);
    const [defaultYear, defaultMonth] = today.split("-").map(Number);

    const year = Number(request.nextUrl.searchParams.get("year") || defaultYear);
    const month = Number(
      request.nextUrl.searchParams.get("month") || defaultMonth
    );

    if (
      !Number.isInteger(year) ||
      year < 2020 ||
      year > 2100 ||
      !Number.isInteger(month) ||
      month < 1 ||
      month > 12
    ) {
      return apiError("Invalid year or month parameter", 400);
    }

    const calendar = await getCalendarMonth(session.userId, year, month);
    return apiSuccess(calendar);
  } catch (error) {
    return handleApiError(error);
  }
}
