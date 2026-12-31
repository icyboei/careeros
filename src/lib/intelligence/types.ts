import { z } from "zod";

export const NoticeKindSchema = z.enum([
  "NOTIFICATION",
  "AMENDMENT",
  "CORRECTION",
  "ADMIT_CARD",
  "SCHEDULE",
  "RESULT",
  "WITHDRAWAL",
  "GENERAL",
]);

export type NoticeKind = z.infer<typeof NoticeKindSchema>;

export const ExtractedOpportunitySchema = z.object({
  title: z.string().trim().min(3).nullable(),
  organisation: z.string().trim().min(2).nullable(),
  countryCode: z.string().trim().toUpperCase().length(2).nullable().optional(),
  region: z.string().trim().nullable().optional(),
  categorySlug: z.string().trim().min(1).nullable(),
  noticeKind: NoticeKindSchema.default("NOTIFICATION").optional(),
  examinationOrRecruitmentName: z.string().trim().nullable(),
  advertisementNumber: z.string().trim().nullable(),
  description: z.string().trim().nullable(),
  vacancies: z.string().trim().nullable(),
  eligibilityCriteriaSummary: z.string().trim().nullable(),
  educationalQualifications: z.string().trim().nullable(),
  ageLimits: z
    .object({
      minAgeYears: z.number().int().nonnegative().nullable(),
      maxAgeYears: z.number().int().nonnegative().nullable(),
      cutoffDate: z.string().nullable(),
      rawText: z.string().nullable(),
    })
    .nullable(),
  ageRelaxation: z.string().trim().nullable(),
  nationalityRequirements: z.string().trim().nullable(),
  experienceRequirements: z.string().trim().nullable(),
  physicalOrMedicalRequirements: z.string().trim().nullable().optional(),
  applicationOpenDate: z.string().trim().nullable(),
  applicationCloseDate: z.string().trim().nullable(),
  applicationCloseTimeIST: z.string().trim().nullable(),
  examinationDates: z.string().trim().nullable(),
  admitCardDate: z.string().trim().nullable().optional(),
  resultDate: z.string().trim().nullable().optional(),
  fee: z.string().trim().nullable(),
  selectionProcedure: z.string().trim().nullable(),
  syllabusSummary: z.string().trim().nullable().optional(),
  requiredDocuments: z.string().trim().nullable(),
  correctionOrRevisionNotes: z.string().trim().nullable().optional(),
  officialApplicationUrl: z.string().trim().nullable(),
  officialNotificationUrl: z.string().trim().nullable(),
  importantInstructions: z.string().trim().nullable(),
  fieldProvenances: z.record(z.string(), z.string()).default({}),
});

export type ExtractedOpportunityPayload = z.infer<
  typeof ExtractedOpportunitySchema
>;

export interface VerificationStageOutcome {
  passed: boolean;
  details: string;
}

export interface VerificationStagesResult {
  stage1SourceVerification: VerificationStageOutcome;
  stage2ExtractionValidation: VerificationStageOutcome;
  stage3ConsistencyValidation: VerificationStageOutcome;
  stage4DuplicateDetection: VerificationStageOutcome & {
    matchedOpportunityId: string | null;
  };
  stage5ConfidenceAssessment: {
    confidenceScore: number;
    recommendedStatus: "VERIFIED" | "NEEDS_REVIEW" | "REJECTED";
    reasons: string[];
  };
}
