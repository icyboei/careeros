import { PRIVACY_CONFIG, type ConsentPurpose } from "@/config/privacy";
import { formatISTDateTime } from "@/lib/dates";
import { hasActiveConsent, type ConsentRecordLike } from "@/lib/privacy";

export interface ExportableUser {
  id: string;
  name: string;
  email: string;
  dateOfBirth: Date;
  countryCode: string;
  preferredLanguage: string;
  createdAt: Date;
}

export interface ExportableProfile {
  educationLevel: string;
  degree: string;
  branch: string;
  graduationYear: number;
  currentlyEnrolled: boolean;
  marksType: string;
  marksValue: { toString(): string };
  stateOfDomicile: string;
  reservationCategory: string | null;
  gender: string | null;
  disabilityStatus: boolean | null;
  nationality?: string | null;
  workExperienceMonths?: number | null;
  skills?: string[];
  preferredCountries?: string[];
  preferredSectors?: string[];
  careerInterests?: string[];
  updatedAt: Date;
}

export interface ExportableConsent extends ConsentRecordLike {
  id: string;
  purpose: ConsentPurpose;
}

export interface ExportableEvaluation {
  id: string;
  opportunityId: string;
  ruleSetId: string;
  ruleSetVersion: number;
  cycleLabel: string | null;
  scopeCode: string;
  scopeName: string;
  overallOutcome: string;
  applicationWindowStatus: string;
  evaluatedAt: Date;
}

export interface ExportableSavedOpportunity {
  id: string;
  opportunityId: string;
  progressStatus?: string;
  personalNotes?: string | null;
  savedAt: Date;
}

export function buildPortableUserExport(
  user: ExportableUser,
  profile: ExportableProfile | null,
  consents: readonly ExportableConsent[],
  exportedAt: Date = new Date(),
  evaluations: readonly ExportableEvaluation[] = [],
  savedOpportunities: readonly ExportableSavedOpportunity[] = [],
) {
  const hasOptionalConsent = hasActiveConsent(
    consents,
    "ELIGIBILITY_OPTIONAL",
    PRIVACY_CONFIG.noticeVersion,
  );

  return {
    exportFormatVersion: "1.0",
    exportedAtUtc: exportedAt.toISOString(),
    exportedAtIst: formatISTDateTime(exportedAt),
    account: {
      id: user.id,
      name: user.name,
      email: user.email,
      dateOfBirth: user.dateOfBirth.toISOString().slice(0, 10),
      countryCode: user.countryCode,
      preferredLanguage: user.preferredLanguage,
      createdAtUtc: user.createdAt.toISOString(),
    },
    profile: profile
      ? {
          educationLevel: profile.educationLevel,
          degree: profile.degree,
          branch: profile.branch,
          graduationYear: profile.graduationYear,
          currentlyEnrolled: profile.currentlyEnrolled,
          marksType: profile.marksType,
          marksValue: profile.marksValue.toString(),
          stateOfDomicile: profile.stateOfDomicile,
          reservationCategory: hasOptionalConsent
            ? profile.reservationCategory
            : null,
          gender: hasOptionalConsent ? profile.gender : null,
          disabilityStatus: hasOptionalConsent
            ? profile.disabilityStatus
            : null,
          nationality: profile.nationality ?? null,
          workExperienceMonths: profile.workExperienceMonths ?? null,
          skills: profile.skills ?? [],
          preferredCountries: profile.preferredCountries ?? [],
          preferredSectors: profile.preferredSectors ?? [],
          careerInterests: profile.careerInterests ?? [],
          updatedAtUtc: profile.updatedAt.toISOString(),
        }
      : null,
    consents: consents.map((c) => ({
      id: c.id,
      purpose: c.purpose,
      noticeVersion: c.noticeVersion,
      granted: c.granted,
      consentedAtUtc: c.consentedAt.toISOString(),
      withdrawnAtUtc: c.withdrawnAt ? c.withdrawnAt.toISOString() : null,
    })),
    eligibilityEvaluations: evaluations.map((e) => ({
      id: e.id,
      opportunityId: e.opportunityId,
      ruleSetId: e.ruleSetId,
      ruleSetVersion: e.ruleSetVersion,
      cycleLabel: e.cycleLabel,
      scopeCode: e.scopeCode,
      scopeName: e.scopeName,
      overallOutcome: e.overallOutcome,
      applicationWindowStatus: e.applicationWindowStatus,
      evaluatedAtUtc: e.evaluatedAt.toISOString(),
    })),
    savedOpportunities: savedOpportunities.map((s) => ({
      id: s.id,
      opportunityId: s.opportunityId,
      progressStatus: s.progressStatus ?? "SAVED",
      personalNotes: s.personalNotes ?? null,
      savedAtUtc: s.savedAt.toISOString(),
    })),
  };
}
