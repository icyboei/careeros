import { parseDateOnlyString } from "@/lib/eligibility/engine/dates";

export interface RawCandidateInput {
  user: {
    dateOfBirth: Date | string;
    countryCode: string;
  } | null;
  profile: {
    educationLevel: string;
    degree: string;
    branch: string;
    graduationYear: number;
    currentlyEnrolled: boolean;
    marksType: string;
    marksValue: number | string;
    stateOfDomicile: string;
    reservationCategory: string | null;
    gender: string | null;
    disabilityStatus: boolean | null;
    updatedAt: Date;
  } | null;
  optionalEligibilityConsentActive: boolean;
  sessionInputs: Record<string, unknown>;
  evaluationDate: Date;
}

export interface NormalizedCandidateContext {
  dateOfBirth: string | null;
  countryCode: string | null;
  profilePresent: boolean;
  profileUpdatedAt: Date | null;
  educationLevel: string | null;
  degree: string | null;
  branch: string | null;
  graduationYear: number | null;
  currentlyEnrolled: boolean | null;
  marksType: "PERCENTAGE" | "CGPA" | null;
  marksValue: number | null;
  regionCode: string | null;
  optionalEligibilityConsentActive: boolean;
  reservationCategory: string | null;
  gender: string | null;
  disabilityStatus: boolean | null;
  sessionInputs: Record<string, unknown>;
  evaluationDate: Date;
  contradictions: string[];
}

function toDobString(raw: Date | string): string | null {
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return null;
    return raw.toISOString().slice(0, 10);
  }
  const trimmed = raw.trim();
  return parseDateOnlyString(trimmed) ? trimmed : null;
}

/**
 * Normalizes candidate inputs, enforces optional-consent privacy boundaries,
 * and detects only demonstrable data contradictions.
 */
export function normalizeCandidateContext(
  raw: RawCandidateInput,
): NormalizedCandidateContext {
  const contradictions: string[] = [];

  let dateOfBirth: string | null = null;
  if (raw.user) {
    dateOfBirth = toDobString(raw.user.dateOfBirth);
    if (!dateOfBirth) {
      contradictions.push("Account date of birth is invalid.");
    } else if (
      dateOfBirth > raw.evaluationDate.toISOString().slice(0, 10)
    ) {
      contradictions.push("Account date of birth cannot be in the future.");
    }
  }

  let marksType: "PERCENTAGE" | "CGPA" | null = null;
  let marksValue: number | null = null;
  if (raw.profile) {
    if (
      raw.profile.marksType === "PERCENTAGE" ||
      raw.profile.marksType === "CGPA"
    ) {
      marksType = raw.profile.marksType;
    } else {
      contradictions.push("Profile marksType is unrecognized.");
    }

    const numericMarks = Number(raw.profile.marksValue);
    if (!Number.isFinite(numericMarks) || numericMarks < 0) {
      contradictions.push("Profile marksValue must be a non-negative number.");
    } else if (marksType === "PERCENTAGE" && numericMarks > 100) {
      contradictions.push("Percentage marks cannot exceed 100.");
    } else if (marksType === "CGPA" && numericMarks > 10) {
      contradictions.push("CGPA cannot exceed 10.");
    } else {
      marksValue = numericMarks;
    }
  }

  const rawResultDate = raw.sessionInputs.resultDeclarationDate;
  if (typeof rawResultDate === "string" && rawResultDate.trim() !== "") {
    if (!parseDateOnlyString(rawResultDate)) {
      contradictions.push(
        "Provided result declaration date is not a valid YYYY-MM-DD date.",
      );
    }
  }

  const consentActive = raw.optionalEligibilityConsentActive;

  return {
    dateOfBirth,
    countryCode: raw.user?.countryCode ?? null,
    profilePresent: raw.profile !== null,
    profileUpdatedAt: raw.profile?.updatedAt ?? null,
    educationLevel: raw.profile?.educationLevel ?? null,
    degree: raw.profile?.degree ?? null,
    branch: raw.profile?.branch ?? null,
    graduationYear: raw.profile?.graduationYear ?? null,
    currentlyEnrolled: raw.profile?.currentlyEnrolled ?? null,
    marksType,
    marksValue,
    regionCode: raw.profile?.stateOfDomicile ?? null,
    optionalEligibilityConsentActive: consentActive,
    // Privacy boundary: never read optional sensitive fields if consent is inactive
    reservationCategory:
      consentActive && raw.profile ? raw.profile.reservationCategory : null,
    gender: consentActive && raw.profile ? raw.profile.gender : null,
    disabilityStatus:
      consentActive && raw.profile ? raw.profile.disabilityStatus : null,
    sessionInputs: raw.sessionInputs,
    evaluationDate: raw.evaluationDate,
    contradictions,
  };
}
