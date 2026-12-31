import { describe, expect, it } from "vitest";
import type { AuthSession } from "@/lib/auth";
import {
  assertRole,
  ForbiddenError,
  UnauthorizedError,
} from "@/lib/auth-guards";

function makeSession(role: "USER" | "ADMIN"): AuthSession {
  return {
    user: {
      id: "user-1",
      name: "Test User",
      email: "test@example.com",
      emailVerified: true,
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
      image: null,
      role,
      dateOfBirth: new Date("2000-01-01T00:00:00.000Z"),
      countryCode: "IN",
    },
    session: {
      id: "session-1",
      expiresAt: new Date("2027-01-01T00:00:00.000Z"),
      token: "token-1",
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
      ipAddress: null,
      userAgent: null,
      userId: "user-1",
    },
  };
}

describe("assertRole", () => {
  it("throws UnauthorizedError when session is null", () => {
    expect(() => assertRole(null, ["USER", "ADMIN"])).toThrow(
      UnauthorizedError,
    );
  });

  it("throws ForbiddenError when USER attempts ADMIN action", () => {
    const userSession = makeSession("USER");
    expect(() => assertRole(userSession, ["ADMIN"])).toThrow(ForbiddenError);
  });

  it("allows ADMIN when ADMIN role is required", () => {
    const adminSession = makeSession("ADMIN");
    expect(assertRole(adminSession, ["ADMIN"])).toBe(adminSession);
  });

  it("allows USER when USER role is permitted", () => {
    const userSession = makeSession("USER");
    expect(assertRole(userSession, ["USER", "ADMIN"])).toBe(userSession);
  });
});
