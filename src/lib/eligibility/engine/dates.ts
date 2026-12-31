import type { ApplicationWindowStatus } from "@/lib/eligibility/engine/schemas";

export interface CalendarDateParts {
  year: number;
  month: number;
  day: number;
}

export function parseDateOnlyString(value: string): CalendarDateParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function formatCalendarDate(parts: CalendarDateParts): string {
  const y = String(parts.year).padStart(4, "0");
  const m = String(parts.month).padStart(2, "0");
  const d = String(parts.day).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Extracts YYYY-MM-DD in the specified IANA timezone (e.g. "Asia/Kolkata", "UTC", "America/New_York").
 */
export function getDatePartsInTimezone(
  date: Date,
  timeZone: string,
): CalendarDateParts {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(date);
  return {
    year: Number(parts.find((p) => p.type === "year")?.value),
    month: Number(parts.find((p) => p.type === "month")?.value),
    day: Number(parts.find((p) => p.type === "day")?.value),
  };
}

/**
 * Compares two YYYY-MM-DD strings (-1 if a < b, 0 if equal, 1 if a > b).
 */
export function compareDateStrings(a: string, b: string): -1 | 0 | 1 {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * Computes completed calendar years of age on cutoffDateStr (YYYY-MM-DD).
 * Handles leap-day birthdays (Feb 29): in non-leap years, birthday is reached on Mar 1.
 */
export function calculateCompletedAgeOnDate(
  dobStr: string,
  cutoffDateStr: string,
): number | null {
  const dob = parseDateOnlyString(dobStr);
  const cutoff = parseDateOnlyString(cutoffDateStr);
  if (!dob || !cutoff) return null;

  let age = cutoff.year - dob.year;
  const reachedBirthday =
    cutoff.month > dob.month ||
    (cutoff.month === dob.month && cutoff.day >= dob.day);

  if (!reachedBirthday) {
    age -= 1;
  }

  return age < 0 ? null : age;
}

/**
 * Shifts a YYYY-MM-DD date by deltaYears and deltaDays using UTC calendar arithmetic.
 */
export function shiftCalendarDate(
  dateStr: string,
  deltaYears: number,
  deltaDays: number = 0,
): string | null {
  const parts = parseDateOnlyString(dateStr);
  if (!parts) return null;
  const d = new Date(
    Date.UTC(parts.year + deltaYears, parts.month - 1, parts.day + deltaDays),
  );
  return formatCalendarDate({
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  });
}

export interface RuleSetWindowInput {
  applicationOpenAt: Date | null;
  applicationOpenPrecision: string | null;
  applicationCloseAt: Date | null;
  applicationClosePrecision: string | null;
}

/**
 * Evaluates application window status independently of candidate eligibility.
 */
export function computeApplicationWindowStatus(
  window: RuleSetWindowInput,
  evaluationDate: Date = new Date(),
): ApplicationWindowStatus {
  if (
    window.applicationClosePrecision === "ROLLING" ||
    window.applicationOpenPrecision === "ROLLING"
  ) {
    return "ROLLING";
  }

  if (!window.applicationOpenAt && !window.applicationCloseAt) {
    return "NOT_STATED";
  }

  const nowMs = evaluationDate.getTime();
  if (window.applicationOpenAt && nowMs < window.applicationOpenAt.getTime()) {
    return "UPCOMING";
  }
  if (window.applicationCloseAt && nowMs > window.applicationCloseAt.getTime()) {
    return "CLOSED";
  }
  return "OPEN";
}
