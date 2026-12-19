import { describe, expect, it } from "vitest";
import {
  createSessionToken,
  hashPassword,
  verifyPassword,
  verifySessionToken,
} from "@/lib/auth";
import { checkRateLimit, resetRateLimit } from "@/lib/rate-limit";

describe("Authentication & Security Primitives", () => {
  it("hashes and verifies passwords safely", async () => {
    const hash = await hashPassword("MySuperSecret!123");
    expect(hash).not.toBe("MySuperSecret!123");
    expect(await verifyPassword("MySuperSecret!123", hash)).toBe(true);
    expect(await verifyPassword("WrongPassword", hash)).toBe(false);
  });

  it("signs and verifies JWT sessions and rejects tampered tokens", async () => {
    process.env.AUTH_SECRET = "unit-test-secret-with-at-least-32-chars-abc";
    const token = await createSessionToken({
      userId: "507f1f77bcf86cd799439011",
      email: "owner@dayflow.local",
      name: "Owner",
      role: "admin",
    });

    const verified = await verifySessionToken(token);
    expect(verified).not.toBeNull();
    expect(verified?.userId).toBe("507f1f77bcf86cd799439011");
    expect(verified?.email).toBe("owner@dayflow.local");

    const tampered = token.slice(0, -4) + "xxxx";
    expect(await verifySessionToken(tampered)).toBeNull();
  });

  it("enforces login rate limiting and resets cleanly", () => {
    const key = "login:test-ip:user@example.com";
    resetRateLimit(key);

    for (let i = 0; i < 3; i++) {
      expect(checkRateLimit(key, 3, 60_000).allowed).toBe(true);
    }
    const blocked = checkRateLimit(key, 3, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);

    resetRateLimit(key);
    expect(checkRateLimit(key, 3, 60_000).allowed).toBe(true);
  });
});
