import { NextRequest } from "next/server";
import { apiSuccess, handleApiError } from "@/lib/api";
import { requireAuth } from "@/lib/auth";
import { dsaProgressUpdateSchema } from "@/lib/validation";
import { updateDSAProgress } from "@/services/dsa.service";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const { id } = await context.params;
    const body = await request.json();
    const parsed = dsaProgressUpdateSchema.parse(body);

    const problem = await updateDSAProgress(session.userId, id, parsed);
    return apiSuccess({ problem });
  } catch (error) {
    return handleApiError(error);
  }
}
