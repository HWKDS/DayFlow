import { NextRequest } from "next/server";
import { apiSuccess, handleApiError } from "@/lib/api";
import { requireAuth } from "@/lib/auth";
import { createVisualizerSolutionSchema } from "@/lib/validation";
import {
  createVisualizerSolution,
  listVisualizerSolutions,
} from "@/services/visualizer.service";

export async function GET(request: NextRequest) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const sp = request.nextUrl.searchParams;
    const solutions = await listVisualizerSolutions(session.userId, {
      problemId: sp.get("problemId") || undefined,
      problemSlug: sp.get("problemSlug") || undefined,
    });

    return apiSuccess({ solutions });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const body = await request.json();
    const parsed = createVisualizerSolutionSchema.parse(body);
    const solution = await createVisualizerSolution(session.userId, parsed);
    return apiSuccess({ solution }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
