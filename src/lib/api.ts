import { NextResponse } from "next/server";
import { ZodError } from "zod";
import mongoose from "mongoose";

export function apiSuccess<T>(data: T, status: number = 200) {
  return NextResponse.json({ ok: true, data }, { status });
}

export function apiError(
  message: string,
  status: number = 400,
  details?: unknown
) {
  return NextResponse.json(
    { ok: false, error: message, ...(details ? { details } : {}) },
    { status }
  );
}

export function handleApiError(error: unknown) {
  if (error instanceof ZodError) {
    return apiError(
      error.issues[0]?.message || "Validation failed",
      400,
      error.flatten().fieldErrors
    );
  }

  if (error instanceof mongoose.Error.CastError) {
    return apiError("Invalid resource identifier", 400);
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "statusCode" in error &&
    typeof (error as { statusCode?: unknown }).statusCode === "number"
  ) {
    const appErr = error as { statusCode: number; message: string };
    return apiError(appErr.message, appErr.statusCode);
  }

  console.error("[API Error]", error);
  const msg =
    error instanceof Error &&
    (error.message.includes("MONGODB_URI") ||
      error.message.includes("not configured"))
      ? error.message
      : "An unexpected server error occurred";
  return apiError(msg, 500);
}

export function isValidObjectId(id: string): boolean {
  return mongoose.Types.ObjectId.isValid(id);
}

export function createAppError(message: string, statusCode: number) {
  const err = new Error(message) as Error & { statusCode: number };
  err.statusCode = statusCode;
  return err;
}
