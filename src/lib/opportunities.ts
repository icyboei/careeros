import { z } from "zod";
import { APP_CONFIG } from "@/config/app";

const optionalUrlSchema = z
  .string()
  .trim()
  .transform((val) => (val === "" ? null : val))
  .nullable()
  .refine(
    (val) => {
      if (val === null) return true;
      try {
        const parsed = new URL(val);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "Official source URL must be a valid http:// or https:// URL." },
  );

const optionalTextSchema = z
  .string()
  .trim()
  .max(500, "Fee text must be 500 characters or fewer.")
  .transform((val) => (val === "" ? null : val))
  .nullable();

export const opportunityInputSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, "Title must be at least 3 characters.")
      .max(200, "Title must be 200 characters or fewer."),
    organisation: z
      .string()
      .trim()
      .min(2, "Organisation must be at least 2 characters.")
      .max(200, "Organisation must be 200 characters or fewer."),
    countryCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/, "Country code must be a 2-letter ISO code.")
      .default(APP_CONFIG.defaultCountryCode),
    categoryId: z.string().trim().min(1, "Category is required."),
    description: z
      .string()
      .trim()
      .min(10, "Description must be at least 10 characters.")
      .max(10000, "Description must be 10,000 characters or fewer."),
    officialSourceUrl: optionalUrlSchema,
    applicationOpenDate: z.date().nullable(),
    applicationDeadline: z.date().nullable(),
    fee: optionalTextSchema,
  })
  .refine(
    (data) => {
      if (data.applicationOpenDate && data.applicationDeadline) {
        return (
          data.applicationDeadline.getTime() >=
          data.applicationOpenDate.getTime()
        );
      }
      return true;
    },
    {
      message:
        "Application deadline must be on or after the application open date.",
      path: ["applicationDeadline"],
    },
  );

export type OpportunityInput = z.infer<typeof opportunityInputSchema>;

export interface MaterialOpportunityFields {
  title: string;
  organisation: string;
  countryCode: string;
  categoryId: string;
  description: string;
  officialSourceUrl: string | null;
  applicationOpenDate: Date | null;
  applicationDeadline: Date | null;
  fee: string | null;
}

function datesEqual(a: Date | null, b: Date | null): boolean {
  if (a === null && b === null) return true;
  if (a === null || b === null) return false;
  return a.getTime() === b.getTime();
}

/**
 * Returns true if any material opportunity field changed compared to the stored record.
 */
export function hasMaterialChanges(
  existing: MaterialOpportunityFields,
  incoming: MaterialOpportunityFields,
): boolean {
  return (
    existing.title !== incoming.title ||
    existing.organisation !== incoming.organisation ||
    existing.countryCode !== incoming.countryCode ||
    existing.categoryId !== incoming.categoryId ||
    existing.description !== incoming.description ||
    existing.officialSourceUrl !== incoming.officialSourceUrl ||
    !datesEqual(existing.applicationOpenDate, incoming.applicationOpenDate) ||
    !datesEqual(existing.applicationDeadline, incoming.applicationDeadline) ||
    existing.fee !== incoming.fee
  );
}

export interface PublishCheckTarget {
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  officialSourceUrl: string | null;
  verifiedByAdminId: string | null;
  lastVerifiedAt: Date | null;
}

/**
 * Enforces that publishing requires an official source URL and a valid, current verification.
 */
export function canPublishOpportunity(
  opp: PublishCheckTarget,
): { ok: true } | { ok: false; reason: string } {
  if (opp.status === "ARCHIVED") {
    return {
      ok: false,
      reason: "Restore an archived opportunity to draft before publishing.",
    };
  }
  if (!opp.officialSourceUrl || opp.officialSourceUrl.trim().length === 0) {
    return {
      ok: false,
      reason: "An official source URL is required before publishing.",
    };
  }
  if (!opp.verifiedByAdminId || !opp.lastVerifiedAt) {
    return {
      ok: false,
      reason:
        "Mark this opportunity as verified against the official source before publishing.",
    };
  }
  return { ok: true };
}
