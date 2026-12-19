import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { apiError, handleApiError } from "@/lib/api";
import { loginSchema } from "@/lib/validation";
import {
  createSessionToken,
  setSessionCookie,
  verifyPassword,
} from "@/lib/auth";
import { checkRateLimit, resetRateLimit } from "@/lib/rate-limit";
import { User } from "@/lib/models/User";
import { ensureAdminUser, ensureNeetCode150Seeded } from "@/services/bootstrap";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { email, password } = loginSchema.parse(body);

    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "local";
    const rateKey = `login:${ip}:${email.toLowerCase()}`;
    const limit = checkRateLimit(rateKey, 8, 15 * 60 * 1000);
    if (!limit.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error: `Too many login attempts. Please try again in ${Math.ceil(limit.retryAfterSeconds / 60)} minute(s).`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(limit.retryAfterSeconds) },
        }
      );
    }

    await connectDB();
    // Safe idempotent initial admin & NeetCode 150 setup on first login
    await ensureAdminUser();

    const user = await User.findOne({ email: email.toLowerCase() }).select(
      "+passwordHash email name role"
    );

    if (!user) {
      return apiError("Invalid email or password", 401);
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      return apiError("Invalid email or password", 401);
    }

    resetRateLimit(rateKey);
    user.lastLoginAt = new Date();
    await user.save();

    // Ensure NeetCode 150 dataset is available without blocking auth errors
    ensureNeetCode150Seeded().catch((err) =>
      console.error("[Seed Warning]", err)
    );

    const token = await createSessionToken({
      userId: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role,
    });

    const response = NextResponse.json({
      ok: true,
      data: {
        user: {
          id: user._id.toString(),
          email: user.email,
          name: user.name,
          role: user.role,
        },
      },
    });
    setSessionCookie(response, token);
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
