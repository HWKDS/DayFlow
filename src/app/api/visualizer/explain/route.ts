import { NextRequest } from "next/server";
import { apiSuccess, handleApiError } from "@/lib/api";
import { requireAuth } from "@/lib/auth";
import { visualizerExplainSchema } from "@/lib/validation";
import { explainExecutionStep } from "@/services/visualizer-ai.service";

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  try {
    const { session: _session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const body = await request.json();
    const parsed = visualizerExplainSchema.parse(body);
    const result = await explainExecutionStep(parsed);
    return apiSuccess(result);
  } catch (error) {
    return handleApiError(error);
  }
}
