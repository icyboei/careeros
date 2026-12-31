import { APP_CONFIG } from "@/config/app";

interface DateParts {
  year: number;
  month: number;
  day: number;
}

/**
 * Formats a Date into YYYY-MM-DD parts in Indian Standard Time (Asia/Kolkata).
 */
export function getISTDateParts(date: Date = new Date()): DateParts {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_CONFIG.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(date);
  const year = Number(parts.find((p) => p.type === "year")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  const day = Number(parts.find((p) => p.type === "day")?.value);
  return { year, month, day };
}

/**
 * Parses a YYYY-MM-DD string or Date into calendar date parts without timezone drift.
 * Returns null if the input is not a valid calendar date.
 */
export function parseDateOfBirth(input: Date | string): DateParts | null {
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) {
      return null;
    }
    return {
      year: input.getUTCFullYear(),
      month: input.getUTCMonth() + 1,
      day: input.getUTCDate(),
    };
  }

  const trimmed = input.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) {
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      return null;
    }
    return {
      year: parsed.getUTCFullYear(),
      month: parsed.getUTCMonth() + 1,
      day: parsed.getUTCDate(),
    };
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const candidate = new Date(Date.UTC(year, month - 1, day));

  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() + 1 !== month ||
    candidate.getUTCDate() !== day
  ) {
    return null;
  }

  return { year, month, day };
}

/**
 * Calculates completed years of age in IST on the given reference date.
 * Returns null if the date of birth is invalid or in the future.
 */
export function calculateAgeInIST(
  dobInput: Date | string,
  referenceDate: Date = new Date(),
): number | null {
  const dob = parseDateOfBirth(dobInput);
  if (!dob) {
    return null;
  }

  const today = getISTDateParts(referenceDate);
  let age = today.year - dob.year;

  const hasHadBirthdayThisYear =
    today.month > dob.month ||
    (today.month === dob.month && today.day >= dob.day);

  if (!hasHadBirthdayThisYear) {
    age -= 1;
  }

  if (age < 0) {
    return null;
  }

  return age;
}

/**
 * Returns true only if the date of birth is valid and the person is at least minAge years old in IST.
 */
export function isAtLeastMinimumAge(
  dobInput: Date | string,
  minAge: number = APP_CONFIG.minimumAgeYears,
  referenceDate: Date = new Date(),
): boolean {
  const age = calculateAgeInIST(dobInput, referenceDate);
  return age !== null && age >= minAge;
}

/**
 * Converts a valid YYYY-MM-DD string or Date into a UTC midnight Date for @db.Date storage.
 */
export function toUTCDateOnly(dobInput: Date | string): Date | null {
  const parts = parseDateOfBirth(dobInput);
  if (!parts) {
    return null;
  }
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
}
