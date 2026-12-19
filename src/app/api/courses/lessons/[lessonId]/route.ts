import { NextRequest } from "next/server";
import { apiSuccess, handleApiError } from "@/lib/api";
import { requireAuth } from "@/lib/auth";
import { updateLessonSchema } from "@/lib/validation";
import { deleteLesson, updateLesson } from "@/services/course.service";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ lessonId: string }> }
) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const { lessonId } = await context.params;
    const body = await request.json();
    const parsed = updateLessonSchema.parse(body);
    const lesson = await updateLesson(session.userId, lessonId, parsed);
    return apiSuccess({ lesson });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ lessonId: string }> }
) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const { lessonId } = await context.params;
    await deleteLesson(session.userId, lessonId);
    return apiSuccess({ deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}
