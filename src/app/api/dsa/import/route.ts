import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiSuccess, handleApiError } from "@/lib/api";
import { requireAuth } from "@/lib/auth";
import { dsaImportItemSchema } from "@/lib/validation";
import { importDSAProblems } from "@/services/dsa.service";

const importBodySchema = z.object({
  problems: z.array(dsaImportItemSchema).min(1).max(500),
});

export async function POST(request: NextRequest) {
  try {
    const { session: _session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const body = await request.json();
    if (!body || (!Array.isArray(body.problems) && !Array.isArray(body))) {
      return apiError(
        "Provide a JSON array of problems or an object with a 'problems' array.",
        400
      );
    }

    const payload = Array.isArray(body) ? { problems: body } : body;
    const { problems } = importBodySchema.parse(payload);
    const result = await importDSAProblems(problems);
    return apiSuccess(result);
  } catch (error) {
    return handleApiError(error);
  }
}
