import { NextRequest } from "next/server";
import { apiSuccess, handleApiError } from "@/lib/api";
import { requireAuth } from "@/lib/auth";
import { courseImportConfirmSchema } from "@/lib/validation";
import { importCourseIntoDatabase } from "@/services/course-import.service";

export async function POST(request: NextRequest) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const body = await request.json();
    const parsed = courseImportConfirmSchema.parse(body);
    const course = await importCourseIntoDatabase(session.userId, parsed);
    return apiSuccess({ course }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
