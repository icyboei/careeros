import { describe, expect, it } from "vitest";
import {
  defaultTimezoneForCountry,
  formatISTDate,
  formatISTDateTime,
  formatOptionalText,
  isOpportunityClosed,
  parseDateInTimezone,
  parseISTDateTimeInput,
  toISTDateTimeInputValue,
} from "@/lib/dates";

describe("IST date formatting and deadline helpers", () => {
  it("formats missing values as Not stated", () => {
    expect(formatOptionalText(null)).toBe("Not stated");
    expect(formatOptionalText("   ")).toBe("Not stated");
    expect(formatISTDateTime(null)).toBe("Not stated");
    expect(formatISTDate(undefined)).toBe("Not stated");
  });

  it("round-trips IST datetime-local inputs to UTC and back", () => {
    const parsed = parseISTDateTimeInput("2026-08-15T17:30");
    expect(parsed?.toISOString()).toBe("2026-08-15T12:00:00.000Z");
    expect(toISTDateTimeInputValue(parsed)).toBe("2026-08-15T17:30");
  });

  it("detects closed opportunities strictly after deadline", () => {
    const deadline = new Date("2026-08-15T12:00:00.000Z");

    expect(
      isOpportunityClosed(deadline, new Date("2026-08-15T11:59:59.000Z")),
    ).toBe(false);
    expect(
      isOpportunityClosed(deadline, new Date("2026-08-15T12:00:00.000Z")),
    ).toBe(false);
    expect(
      isOpportunityClosed(deadline, new Date("2026-08-15T12:00:01.000Z")),
    ).toBe(true);
    expect(isOpportunityClosed(null, new Date("2026-08-15T12:00:01.000Z"))).toBe(
      false,
    );
  });

  it("parses dates accurately across source timezones including EST/EDT/IST", () => {
    expect(defaultTimezoneForCountry("IN")).toBe("Asia/Kolkata");
    expect(defaultTimezoneForCountry("US")).toBe("America/New_York");
    expect(defaultTimezoneForCountry("ZZ")).toBe("UTC");

    // 2026-12-28 00:00 EST (UTC-5) => 2026-12-28T05:00:00.000Z (never shifts to Dec 27!)
    expect(
      parseDateInTimezone("2026-12-28", "00:00", "America/New_York")?.toISOString(),
    ).toBe("2026-12-28T05:00:00.000Z");
    // 2027-10-15 23:59 EDT (UTC-4) => 2027-10-16T03:59:00.000Z
    expect(
      parseDateInTimezone("2027-10-15", "23:59", "America/New_York")?.toISOString(),
    ).toBe("2027-10-16T03:59:00.000Z");
    // 2026-06-22 23:00 IST (UTC+5:30) => 2026-06-22T17:30:00.000Z
    expect(
      parseDateInTimezone("2026-06-22", "23:00", "Asia/Kolkata")?.toISOString(),
    ).toBe("2026-06-22T17:30:00.000Z");
    // Invalid rollover date rejected
    expect(() => parseDateInTimezone("2026-02-31", "00:00", "UTC")).toThrow();
  });
});
