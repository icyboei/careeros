import { describe, expect, it } from "vitest";
import { APP_CONFIG } from "@/config/app";
import { auth } from "@/lib/auth";

describe("auth configuration", () => {
  it("keeps product name in central config", () => {
    expect(auth.options.appName).toBe(APP_CONFIG.name);
  });

  it("prevents sign-up from setting role or countryCode", () => {
    const additionalFields = auth.options.user?.additionalFields;
    expect(additionalFields?.role?.input).toBe(false);
    expect(additionalFields?.role?.defaultValue).toBe("USER");
    expect(additionalFields?.countryCode?.input).toBe(false);
    expect(additionalFields?.countryCode?.defaultValue).toBe("IN");
    expect(additionalFields?.dateOfBirth?.required).toBe(true);
    expect(additionalFields?.dateOfBirth?.input).toBe(true);
  });

  it("enables PostgreSQL-backed rate limiting for sign-in", () => {
    expect(auth.options.rateLimit?.enabled).toBe(true);
    expect(auth.options.rateLimit?.storage).toBe("database");
    expect(auth.options.rateLimit?.modelName).toBe("rateLimit");
    expect(auth.options.rateLimit?.customRules?.["/sign-in/email"]).toEqual({
      window: 60,
      max: 5,
    });
  });
});
