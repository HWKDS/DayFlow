import { NextRequest } from "next/server";
import { apiSuccess, handleApiError } from "@/lib/api";
import { requireAuth } from "@/lib/auth";
import { createCourseSchema } from "@/lib/validation";
import { createCourse, listCourses } from "@/services/course.service";

export async function GET() {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const courses = await listCourses(session.userId);
    return apiSuccess({ courses });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const body = await request.json();
    const parsed = createCourseSchema.parse(body);
    const course = await createCourse(session.userId, parsed);
    return apiSuccess({ course }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
