import { NextRequest } from "next/server";
import { apiSuccess, handleApiError } from "@/lib/api";
import { requireAuth } from "@/lib/auth";
import { getLocalDateKey } from "@/lib/date";
import { createTaskSchema } from "@/lib/validation";
import { ensureUserSettings } from "@/services/bootstrap";
import {
  createTask,
  ensureRecurringOccurrencesForDate,
  listTasks,
} from "@/services/task.service";

export async function GET(request: NextRequest) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const sp = request.nextUrl.searchParams;
    const settings = await ensureUserSettings(session.userId);
    const today = getLocalDateKey(new Date(), settings.timezone);

    const [tasks, todayOccurrences] = await Promise.all([
      listTasks(session.userId, {
        status: sp.get("status") || undefined,
        category: sp.get("category") || undefined,
        priority: sp.get("priority") || undefined,
        search: sp.get("search") || undefined,
        recurringOnly: sp.get("recurringOnly") === "true",
      }),
      settings.autoGenerateRecurring
        ? ensureRecurringOccurrencesForDate(session.userId, today)
        : Promise.resolve([]),
    ]);

    return apiSuccess({ tasks, todayOccurrences, today });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const body = await request.json();
    const parsed = createTaskSchema.parse(body);
    const task = await createTask(session.userId, parsed);
    return apiSuccess({ task }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
