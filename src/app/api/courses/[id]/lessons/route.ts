import { NextRequest } from "next/server";
import { apiSuccess, handleApiError } from "@/lib/api";
import { requireAuth } from "@/lib/auth";
import { createLessonSchema } from "@/lib/validation";
import { addLessonToCourse } from "@/services/course.service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const { id } = await context.params;
    const body = await request.json();
    const parsed = createLessonSchema.parse(body);
    const lesson = await addLessonToCourse(session.userId, id, parsed);
    return apiSuccess({ lesson }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
