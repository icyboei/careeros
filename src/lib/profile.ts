import { z } from "zod";
import { APP_CONFIG } from "@/config/app";
import { VALID_INDIA_STATE_CODES } from "@/config/india-states";
import { getISTDateParts, isAtLeastMinimumAge } from "@/lib/age";

export const EDUCATION_LEVELS = [
  "DIPLOMA",
  "UNDERGRADUATE",
  "GRADUATE",
  "POSTGRADUATE",
  "DOCTORATE",
] as const;

export const MARKS_TYPES = ["PERCENTAGE", "CGPA"] as const;

export const RESERVATION_CATEGORIES = [
  "GENERAL",
  "OBC_NCL",
  "SC",
  "ST",
  "EWS",
] as const;

export const GENDER_OPTIONS = [
  "FEMALE",
  "MALE",
  "OTHER",
  "PREFER_NOT_TO_SAY",
] as const;

export function getMaxGraduationYear(): number {
  return getISTDateParts().year + 6;
}

export function parseCsvList(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return Array.from(
    new Set(
      raw
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && s.length <= 60),
    ),
  ).slice(0, 25);
}

export const profileInputSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters.")
      .max(120, "Full name must be 120 characters or fewer."),
    dateOfBirth: z
      .string()
      .trim()
      .refine(
        (value) => isAtLeastMinimumAge(value, APP_CONFIG.minimumAgeYears),
        `You must be at least ${APP_CONFIG.minimumAgeYears} years old.`,
      ),
    educationLevel: z.enum(EDUCATION_LEVELS, {
      message: "Select a valid education level.",
    }),
    degree: z
      .string()
      .trim()
      .min(2, "Degree must be at least 2 characters.")
      .max(120, "Degree must be 120 characters or fewer."),
    branch: z
      .string()
      .trim()
      .min(1, "Subject or branch is required.")
      .max(120, "Subject or branch must be 120 characters or fewer."),
    graduationYear: z.coerce
      .number()
      .int("Graduation year must be a whole number.")
      .min(1950, "Graduation year must be 1950 or later.")
      .refine(
        (year) => year <= getMaxGraduationYear(),
        "Graduation year is too far in the future.",
      ),
    currentlyEnrolled: z.boolean(),
    marksType: z.enum(MARKS_TYPES),
    marksValue: z.coerce
      .number()
      .finite("Marks or CGPA must be a valid number.")
      .min(0, "Marks or CGPA cannot be negative."),
    stateOfDomicile: z
      .string()
      .trim()
      .refine(
        (code) => VALID_INDIA_STATE_CODES.has(code),
        "Select a valid Indian State or Union Territory.",
      ),
    reservationCategory: z
      .enum(RESERVATION_CATEGORIES)
      .nullable()
      .optional()
      .transform((v) => v ?? null),
    gender: z
      .enum(GENDER_OPTIONS)
      .nullable()
      .optional()
      .transform((v) => v ?? null),
    disabilityStatus: z
      .boolean()
      .nullable()
      .optional()
      .transform((v) => v ?? null),
    nationality: z
      .string()
      .trim()
      .max(80, "Nationality must be 80 characters or fewer.")
      .nullable()
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    workExperienceMonths: z.coerce
      .number()
      .int("Work experience must be whole months.")
      .min(0, "Work experience cannot be negative.")
      .max(720, "Work experience looks too high.")
      .nullable()
      .optional()
      .transform((v) => (v === undefined ? null : v)),
    skills: z.array(z.string().trim().min(1).max(60)).max(25).default([]),
    preferredCountries: z
      .array(z.string().trim().toUpperCase().min(2).max(2))
      .max(20)
      .default([]),
    preferredSectors: z
      .array(z.string().trim().min(1).max(60))
      .max(20)
      .default([]),
    careerInterests: z
      .array(z.string().trim().min(1).max(60))
      .max(20)
      .default([]),
  })
  .refine(
    (data) => {
      if (data.marksType === "PERCENTAGE") {
        return data.marksValue <= 100;
      }
      return data.marksValue <= 10;
    },
    {
      message:
        "Percentage must be between 0 and 100, and CGPA must be between 0 and 10.",
      path: ["marksValue"],
    },
  );

export type ProfileInput = z.infer<typeof profileInputSchema>;

/**
 * Ensures optional eligibility fields are only stored when explicit ELIGIBILITY_OPTIONAL consent is active.
 */
export function applyOptionalEligibilityConsent<
  T extends {
    reservationCategory: ProfileInput["reservationCategory"];
    gender: ProfileInput["gender"];
    disabilityStatus: ProfileInput["disabilityStatus"];
  },
>(fields: T, hasEligibilityOptionalConsent: boolean): T {
  if (hasEligibilityOptionalConsent) {
    return fields;
  }
  return {
    ...fields,
    reservationCategory: null,
    gender: null,
    disabilityStatus: null,
  };
}
