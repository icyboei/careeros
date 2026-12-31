import { z } from "zod";

export const ENGINE_VERSION = "1.0.0";

export const CriterionStatusSchema = z.enum([
  "MET",
  "NOT_MET",
  "UNKNOWN",
  "NOT_APPLICABLE",
]);
export type CriterionStatus = z.infer<typeof CriterionStatusSchema>;

export const EligibilityOutcomeSchema = z.enum([
  "ELIGIBLE",
  "NOT_ELIGIBLE",
  "CONDITIONAL",
  "UNVERIFIED",
]);
export type EligibilityOutcome = z.infer<typeof EligibilityOutcomeSchema>;

export const ApplicationWindowStatusSchema = z.enum([
  "OPEN",
  "CLOSED",
  "UPCOMING",
  "ROLLING",
  "NOT_STATED",
]);
export type ApplicationWindowStatus = z.infer<
  typeof ApplicationWindowStatusSchema
>;

export const DateOnlyStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD date string.");

export const AgeModifierSchema = z.object({
  id: z.string().min(1),
  code: z.string().optional(),
  label: z.string().min(1),
  match: z.object({
    reservationCategories: z.array(z.string()).optional(),
    requiresDisability: z.boolean().optional(),
    genders: z.array(z.string()).optional(),
  }),
  extraMaxYears: z.number().int().nonnegative(),
  combinableWithIds: z.array(z.string()).default([]),
  maxCombinedExtraYears: z.number().int().nonnegative().optional(),
  requiresConfirmation: z.boolean().default(false),
  confirmationKey: z.string().optional(),
  confirmationPrompt: z.string().optional(),
  provenanceRef: z.string().min(1),
});

export const AgeRangeConfigSchema = z.object({
  type: z.literal("AGE_RANGE"),
  cutoffDate: DateOnlyStringSchema.or(z.literal("EVALUATION_DATE")),
  timezone: z.string().min(1).default("UTC"),
  minAgeYears: z.number().int().nonnegative().nullable(),
  maxAgeYears: z.number().int().nonnegative().nullable(),
  minAgeInclusive: z.boolean().default(true),
  maxAgeBoundary: z.enum(["STRICT_UNDER_MAX", "COMPLETED_YEARS_LTE_MAX"]),
  explicitMinDobInclusive: DateOnlyStringSchema.optional(),
  explicitMaxDobInclusive: DateOnlyStringSchema.optional(),
  modifiers: z.array(AgeModifierSchema).default([]),
});

export const EducationLevelConfigSchema = z.object({
  type: z.literal("EDUCATION_LEVEL"),
  cutoffDate: DateOnlyStringSchema.optional(),
  allowedCompletedLevels: z
    .array(
      z.enum([
        "DIPLOMA",
        "UNDERGRADUATE",
        "GRADUATE",
        "POSTGRADUATE",
        "DOCTORATE",
      ]),
    )
    .min(1),
  allowCurrentlyEnrolled: z.boolean().default(false),
  enrolledAllowedLevels: z
    .array(
      z.enum([
        "DIPLOMA",
        "UNDERGRADUATE",
        "GRADUATE",
        "POSTGRADUATE",
        "DOCTORATE",
      ]),
    )
    .default([]),
  requireCompletionEvidence: z.boolean().default(false),
  enrolledConditionNote: z.string().optional(),
});

export const FieldOfStudyConfigSchema = z.object({
  type: z.literal("FIELD_OF_STUDY"),
  mode: z.enum(["ANY", "ALLOWED_DEGREES", "ALLOWED_BRANCHES"]),
  allowedValues: z.array(z.string().min(1)).default([]),
  description: z.string().optional(),
});

export const AcademicScoreModifierSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  reservationCategories: z.array(z.string()).optional(),
  requiresDisability: z.boolean().optional(),
  minValue: z.number().nonnegative(),
  requiresConfirmation: z.boolean().default(false),
  confirmationKey: z.string().optional(),
  provenanceRef: z.string().min(1),
});

export const AcademicScoreConfigSchema = z.object({
  type: z.literal("ACADEMIC_SCORE"),
  scale: z.enum(["PERCENTAGE", "CGPA"]),
  minValue: z.number().nonnegative(),
  modifiers: z.array(AcademicScoreModifierSchema).default([]),
});

export const LocationConfigSchema = z.object({
  type: z.literal("LOCATION"),
  mode: z.enum(["ANY", "COUNTRIES", "REGIONS"]),
  allowedCodes: z.array(z.string().min(1)).default([]),
});

export const CitizenshipConfigSchema = z.object({
  type: z.literal("CITIZENSHIP"),
  allowedStatuses: z.array(z.string().min(1)).min(1),
  requiresEligibilityCertificateForNonCitizens: z.boolean().default(false),
  sessionOnlyConfirmationKey: z.string().min(1),
  confirmationPrompt: z.string().optional(),
});

export const WorkAuthorizationConfigSchema = z.object({
  type: z.literal("WORK_AUTHORIZATION"),
  jurisdictionCountryCode: z.string().regex(/^[A-Z]{2}$/),
  sponsorshipAvailable: z.boolean(),
  allowedAuthTypes: z.array(z.string().min(1)).min(1),
  sessionOnlyConfirmationKey: z.string().min(1),
  confirmationPrompt: z.string().optional(),
});

export const ExperienceConfigSchema = z.object({
  type: z.literal("EXPERIENCE"),
  minMonths: z.number().int().nonnegative(),
  maxMonths: z.number().int().nonnegative().nullable(),
  domainTags: z.array(z.string()).default([]),
  allowEquivalentInternshipExperience: z.boolean().default(false),
  sessionOnlyKey: z.string().default("experienceMonths"),
});

export const SkillOrCertificationConfigSchema = z.object({
  type: z.literal("SKILL_OR_CERTIFICATION"),
  mode: z.enum(["ALL_OF", "ANY_OF"]),
  requiredItems: z.array(z.string().min(1)).min(1),
  requiresActiveCredential: z.boolean().default(false),
  sessionOnlyKey: z.string().default("declaredSkillsOrCerts"),
});

export const AvailabilityConfigSchema = z.object({
  type: z.literal("AVAILABILITY"),
  minWeeks: z.number().int().positive().optional(),
  commitmentType: z.enum(["FULL_TIME", "PART_TIME", "FLEXIBLE"]),
  sessionOnlyKey: z.string().default("availabilityConfirmed"),
  confirmationPrompt: z.string().optional(),
});

export const IncomeOrFinancialConfigSchema = z.object({
  type: z.literal("INCOME_OR_FINANCIAL"),
  currency: z.string().min(3).max(3).default("INR"),
  maxAnnualIncome: z.number().nonnegative(),
  sessionOnlyKey: z.string().default("annualIncomeConfirmed"),
  confirmationPrompt: z.string().optional(),
});

export const InstitutionOrCohortConfigSchema = z.object({
  type: z.literal("INSTITUTION_OR_COHORT"),
  allowedCohortTags: z.array(z.string().min(1)).min(1),
  sessionOnlyKey: z.string().default("cohortConfirmed"),
  confirmationPrompt: z.string().optional(),
});

export const AttemptLimitModifierSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  reservationCategories: z.array(z.string()).optional(),
  requiresDisability: z.boolean().optional(),
  maxAttempts: z.number().int().nonnegative().nullable(),
  requiresConfirmation: z.boolean().default(false),
  confirmationKey: z.string().optional(),
  provenanceRef: z.string().min(1),
});

export const AttemptLimitConfigSchema = z.object({
  type: z.literal("ATTEMPT_LIMIT"),
  defaultMaxAttempts: z.number().int().nonnegative().nullable(),
  modifiers: z.array(AttemptLimitModifierSchema).default([]),
  sessionOnlyKey: z.string().default("attemptsUsed"),
});

export const DeclarationConfigSchema = z.object({
  type: z.literal("DECLARATION"),
  statement: z.string().min(5),
  sessionOnlyKey: z.string().min(1),
});

export const CustomAdapterConfigSchema = z.object({
  type: z.literal("CUSTOM_ADAPTER"),
  adapterId: z.string().min(1),
  adapterVersion: z.string().min(1),
  ruleKey: z.string().min(1),
  payload: z.record(z.string(), z.unknown()),
});

export const CriterionConfigSchema = z.discriminatedUnion("type", [
  AgeRangeConfigSchema,
  EducationLevelConfigSchema,
  FieldOfStudyConfigSchema,
  AcademicScoreConfigSchema,
  LocationConfigSchema,
  CitizenshipConfigSchema,
  WorkAuthorizationConfigSchema,
  ExperienceConfigSchema,
  SkillOrCertificationConfigSchema,
  AvailabilityConfigSchema,
  IncomeOrFinancialConfigSchema,
  InstitutionOrCohortConfigSchema,
  AttemptLimitConfigSchema,
  DeclarationConfigSchema,
  CustomAdapterConfigSchema,
]);

export type CriterionConfig = z.infer<typeof CriterionConfigSchema>;
