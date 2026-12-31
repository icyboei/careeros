import { describe, expect, it } from "vitest";
import {
  formatISTDate,
  formatISTDateTime,
  formatOptionalText,
  isOpportunityClosed,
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
});
