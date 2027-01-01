import { APP_CONFIG } from "@/config/app";

const NOT_STATED = "Not stated";

export function formatOptionalText(value: string | null | undefined): string {
  if (!value) {
    return NOT_STATED;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : NOT_STATED;
}

/**
 * Formats a UTC Date in Indian Standard Time (Asia/Kolkata) with date and time.
 */
export function formatISTDateTime(date: Date | null | undefined): string {
  if (!date) {
    return NOT_STATED;
  }
  const formatted = new Intl.DateTimeFormat("en-IN", {
    timeZone: APP_CONFIG.timezone,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date);

  return `${formatted} IST`;
}

/**
 * Formats a UTC Date in Indian Standard Time (Asia/Kolkata) as a calendar date.
 */
export function formatISTDate(date: Date | null | undefined): string {
  if (!date) {
    return NOT_STATED;
  }
  const formatted = new Intl.DateTimeFormat("en-IN", {
    timeZone: APP_CONFIG.timezone,
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);

  return `${formatted} (IST)`;
}

/**
 * Formats a UTC Date as YYYY-MM-DDTHH:mm in Asia/Kolkata for datetime-local inputs.
 */
export function toISTDateTimeInputValue(
  date: Date | null | undefined,
): string {
  if (!date) {
    return "";
  }
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_CONFIG.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";

  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hour}:${get("minute")}`;
}

/**
 * Parses a datetime-local string (YYYY-MM-DDTHH:mm) interpreted in Asia/Kolkata (+05:30)
 * into a UTC Date. Returns null for empty strings, or throws on invalid format.
 */
export function parseISTDateTimeInput(
  value: string | null | undefined,
): Date | null {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(trimmed);
  if (!match) {
    throw new Error("Invalid date/time format. Expected YYYY-MM-DDTHH:mm.");
  }

  const isoWithISTOffset = `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:00+05:30`;
  const parsed = new Date(isoWithISTOffset);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error("Invalid calendar date or time.");
  }
  return parsed;
}

const COUNTRY_DEFAULT_TIMEZONES: Record<string, string> = {
  IN: "Asia/Kolkata",
  US: "America/New_York",
  GB: "Europe/London",
  DE: "Europe/Berlin",
  EU: "Europe/Brussels",
  FR: "Europe/Paris",
  CH: "Europe/Zurich",
  JP: "Asia/Tokyo",
  CA: "America/Toronto",
  AU: "Australia/Sydney",
};

/**
 * Fallback timezone by ISO-2 country code until SourceRegistry.sourceTimezone
 * is added in Phase 1.
 */
export function defaultTimezoneForCountry(
  countryCode: string | null | undefined,
): string {
  if (!countryCode) return "UTC";
  return COUNTRY_DEFAULT_TIMEZONES[countryCode.toUpperCase()] ?? "UTC";
}

function getTimezoneOffsetMs(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const get = (t: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === t)?.value ?? "0");
  const hour = get("hour") === 24 ? 0 : get("hour");
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    hour,
    get("minute"),
    get("second"),
  );
  return asUtc - utcMs;
}

/**
 * Parses a calendar date (YYYY-MM-DD) and HH:mm time in the given IANA timezone
 * into a UTC Date (DST-safe via two-pass Intl offset resolution).
 */
export function parseDateInTimezone(
  dateStr: string | null | undefined,
  timeHHmm: string = "00:00",
  timeZone: string = "UTC",
): Date | null {
  if (!dateStr) return null;
  const dMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  const tMatch = /^(\d{2}):(\d{2})$/.exec(timeHHmm.trim());
  if (!dMatch || !tMatch) {
    throw new Error("Invalid date/time format. Expected YYYY-MM-DD and HH:mm.");
  }
  const year = Number(dMatch[1]);
  const month = Number(dMatch[2]);
  const day = Number(dMatch[3]);
  const hour = Number(tMatch[1]);
  const minute = Number(tMatch[2]);

  const naiveUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0);
  if (Number.isNaN(naiveUtcMs)) {
    throw new Error("Invalid calendar date or time.");
  }
  // Verify calendar rollover (e.g., reject 2026-02-31)
  const check = new Date(naiveUtcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new Error("Invalid calendar date.");
  }

  const firstOffset = getTimezoneOffsetMs(naiveUtcMs, timeZone);
  const adjustedUtcMs = naiveUtcMs - firstOffset;
  const secondOffset = getTimezoneOffsetMs(adjustedUtcMs, timeZone);
  return new Date(naiveUtcMs - secondOffset);
}

/**
 * Returns true if the opportunity has a deadline and it is strictly in the past.
 */
export function isOpportunityClosed(
  applicationDeadline: Date | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!applicationDeadline) {
    return false;
  }
  return now.getTime() > applicationDeadline.getTime();
}
