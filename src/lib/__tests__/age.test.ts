import { describe, expect, it } from "vitest";
import {
  calculateAgeInIST,
  isAtLeastMinimumAge,
  parseDateOfBirth,
  toUTCDateOnly,
} from "@/lib/age";

describe("age calculation in IST", () => {
  it("calculates exact age on birthday in IST", () => {
    // 2026-06-15 00:30:00 IST is 2026-06-14 19:00:00 UTC
    const referenceUtc = new Date("2026-06-14T19:00:00.000Z");

    expect(calculateAgeInIST("2008-06-15", referenceUtc)).toBe(18);
    expect(isAtLeastMinimumAge("2008-06-15", 18, referenceUtc)).toBe(true);
  });

  it("rejects user one day before 18th birthday in IST", () => {
    // 2026-06-14 23:59:59 IST is 2026-06-14 18:29:59 UTC
    const referenceUtc = new Date("2026-06-14T18:29:59.000Z");

    expect(calculateAgeInIST("2008-06-15", referenceUtc)).toBe(17);
    expect(isAtLeastMinimumAge("2008-06-15", 18, referenceUtc)).toBe(false);
  });

  it("rejects invalid calendar dates and future dates", () => {
    const referenceUtc = new Date("2026-06-15T12:00:00.000Z");

    expect(parseDateOfBirth("2008-02-30")).toBeNull();
    expect(isAtLeastMinimumAge("2008-02-30", 18, referenceUtc)).toBe(false);
    expect(calculateAgeInIST("2030-01-01", referenceUtc)).toBeNull();
    expect(isAtLeastMinimumAge("2030-01-01", 18, referenceUtc)).toBe(false);
  });

  it("normalizes valid date strings to UTC midnight", () => {
    const date = toUTCDateOnly("2000-01-15");
    expect(date?.toISOString()).toBe("2000-01-15T00:00:00.000Z");
  });
});
