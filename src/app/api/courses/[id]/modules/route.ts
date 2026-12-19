import { NextRequest } from "next/server";
import { apiError, apiSuccess, handleApiError } from "@/lib/api";
import { requireAuth } from "@/lib/auth";
import { createModuleSchema } from "@/lib/validation";
import {
  addModuleToCourse,
  deleteModuleFromCourse,
} from "@/services/course.service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const { id } = await context.params;
    const body = await request.json();
    const parsed = createModuleSchema.parse(body);
    const course = await addModuleToCourse(session.userId, id, parsed);
    return apiSuccess({ course }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const { id } = await context.params;
    const moduleId = request.nextUrl.searchParams.get("moduleId");
    if (!moduleId) return apiError("moduleId query param required", 400);
    const course = await deleteModuleFromCourse(session.userId, id, moduleId);
    return apiSuccess({ course });
  } catch (error) {
    return handleApiError(error);
  }
}
