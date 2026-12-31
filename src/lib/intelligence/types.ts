import { z } from "zod";

export const ExtractedOpportunitySchema = z.object({
  title: z.string().trim().min(3).nullable(),
  organisation: z.string().trim().min(2).nullable(),
  categorySlug: z.string().trim().min(1).nullable(),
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
  applicationOpenDate: z.string().trim().nullable(),
  applicationCloseDate: z.string().trim().nullable(),
  applicationCloseTimeIST: z.string().trim().nullable(),
  examinationDates: z.string().trim().nullable(),
  fee: z.string().trim().nullable(),
  selectionProcedure: z.string().trim().nullable(),
  requiredDocuments: z.string().trim().nullable(),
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
