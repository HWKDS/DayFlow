import { NextRequest } from "next/server";
import { apiSuccess, handleApiError } from "@/lib/api";
import { requireAuth } from "@/lib/auth";
import { getProblemsWithProgress } from "@/services/dsa.service";

export async function GET(request: NextRequest) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const sp = request.nextUrl.searchParams;
    const problems = await getProblemsWithProgress(session.userId, {
      topic: sp.get("topic") || undefined,
      difficulty: sp.get("difficulty") || undefined,
      status: sp.get("status") || undefined,
      search: sp.get("search") || undefined,
      needsRevision: sp.get("needsRevision") === "true",
    });

    return apiSuccess({ problems, total: problems.length });
  } catch (error) {
    return handleApiError(error);
  }
}
