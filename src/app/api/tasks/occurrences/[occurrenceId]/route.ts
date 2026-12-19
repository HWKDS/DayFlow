import { NextRequest } from "next/server";
import { apiSuccess, handleApiError } from "@/lib/api";
import { requireAuth } from "@/lib/auth";
import { updateOccurrenceSchema } from "@/lib/validation";
import { updateTaskOccurrence } from "@/services/task.service";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ occurrenceId: string }> }
) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const { occurrenceId } = await context.params;
    const body = await request.json();
    const parsed = updateOccurrenceSchema.parse(body);
    const occurrence = await updateTaskOccurrence(
      session.userId,
      occurrenceId,
      parsed
    );
    return apiSuccess({ occurrence });
  } catch (error) {
    return handleApiError(error);
  }
}
