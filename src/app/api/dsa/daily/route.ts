import { NextRequest } from "next/server";
import { apiError, apiSuccess, handleApiError } from "@/lib/api";
import { requireAuth } from "@/lib/auth";
import { isValidDateKey } from "@/lib/date";
import { dsaAssignManualSchema } from "@/lib/validation";
import {
  assignManualProblemToDay,
  getOrCreateDailyPlan,
} from "@/services/dsa.service";

export async function GET(request: NextRequest) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const date = request.nextUrl.searchParams.get("date") || undefined;
    if (date && !isValidDateKey(date)) {
      return apiError("Invalid date format. Use YYYY-MM-DD.", 400);
    }

    const plan = await getOrCreateDailyPlan(session.userId, date);
    return apiSuccess(plan);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const body = await request.json();
    const { problemId, date } = dsaAssignManualSchema.parse(body);

    const plan = await assignManualProblemToDay(
      session.userId,
      problemId,
      date
    );
    return apiSuccess(plan, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
