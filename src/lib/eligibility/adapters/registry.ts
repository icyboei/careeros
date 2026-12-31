import type { OpportunityAdapter } from "@/lib/eligibility/adapters/types";
import { CriterionConfigSchema } from "@/lib/eligibility/engine/schemas";

const ALL_UNIVERSAL_TYPES = [
  "AGE_RANGE",
  "EDUCATION_LEVEL",
  "FIELD_OF_STUDY",
  "ACADEMIC_SCORE",
  "LOCATION",
  "CITIZENSHIP",
  "WORK_AUTHORIZATION",
  "EXPERIENCE",
  "SKILL_OR_CERTIFICATION",
  "AVAILABILITY",
  "INCOME_OR_FINANCIAL",
  "INSTITUTION_OR_COHORT",
  "ATTEMPT_LIMIT",
  "DECLARATION",
  "CUSTOM_ADAPTER",
] as const;

function validateAllCriteriaSchemas(
  criteria: readonly { type: string; config: unknown }[],
) {
  for (const item of criteria) {
    const parsed = CriterionConfigSchema.safeParse(item.config);
    if (!parsed.success) {
      return {
        ok: false,
        error: `Invalid ${item.type} config: ${parsed.error.issues[0]?.message ?? "invalid structure"}`,
      };
    }
    if (parsed.data.type !== item.type) {
      return {
        ok: false,
        error: `Criterion type mismatch: column=${item.type}, config=${parsed.data.type}`,
      };
    }
  }
  return { ok: true };
}

const universalCoreAdapter: OpportunityAdapter = {
  adapterId: "universal-core",
  adapterVersion: "1.0.0",
  displayName: "Universal Core Adapter",
  supportedCriterionTypes: ALL_UNIVERSAL_TYPES,
  validateRuleSetConfig({ criteria }) {
    return validateAllCriteriaSchemas(criteria);
  },
};

const govExamInAdapter: OpportunityAdapter = {
  adapterId: "gov-exam-in",
  adapterVersion: "1.0.0",
  displayName: "Government Examinations (India)",
  supportedCriterionTypes: ALL_UNIVERSAL_TYPES,
  validateRuleSetConfig({ scopeCode, criteria }) {
    if (!scopeCode.trim()) {
      return { ok: false, error: "scopeCode is required for government exams." };
    }
    return validateAllCriteriaSchemas(criteria);
  },
};

const scholarshipAdapter: OpportunityAdapter = {
  adapterId: "scholarship",
  adapterVersion: "1.0.0",
  displayName: "Scholarships & Fellowships",
  supportedCriterionTypes: ALL_UNIVERSAL_TYPES,
  validateRuleSetConfig({ criteria }) {
    return validateAllCriteriaSchemas(criteria);
  },
};

const jobInternshipAdapter: OpportunityAdapter = {
  adapterId: "job-internship",
  adapterVersion: "1.0.0",
  displayName: "Jobs & Internships",
  supportedCriterionTypes: ALL_UNIVERSAL_TYPES,
  validateRuleSetConfig({ criteria }) {
    return validateAllCriteriaSchemas(criteria);
  },
};

const ADAPTER_REGISTRY = new Map<string, OpportunityAdapter>([
  [
    `${universalCoreAdapter.adapterId}@${universalCoreAdapter.adapterVersion}`,
    universalCoreAdapter,
  ],
  [
    `${govExamInAdapter.adapterId}@${govExamInAdapter.adapterVersion}`,
    govExamInAdapter,
  ],
  [
    `${scholarshipAdapter.adapterId}@${scholarshipAdapter.adapterVersion}`,
    scholarshipAdapter,
  ],
  [
    `${jobInternshipAdapter.adapterId}@${jobInternshipAdapter.adapterVersion}`,
    jobInternshipAdapter,
  ],
]);

export function resolveAdapter(
  adapterId: string,
  adapterVersion: string,
): OpportunityAdapter | null {
  return ADAPTER_REGISTRY.get(`${adapterId}@${adapterVersion}`) ?? null;
}

export function listRegisteredAdapters(): OpportunityAdapter[] {
  return Array.from(ADAPTER_REGISTRY.values());
}
