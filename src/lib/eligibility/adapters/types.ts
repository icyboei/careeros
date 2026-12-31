import type { CustomAdapterEvaluator } from "@/lib/eligibility/engine/evaluate";
import type { CriterionConfig } from "@/lib/eligibility/engine/schemas";

export type CriterionTypeString = CriterionConfig["type"];

export interface AdapterValidationResult {
  ok: boolean;
  error?: string;
}

export interface OpportunityAdapter extends CustomAdapterEvaluator {
  readonly adapterId: string;
  readonly adapterVersion: string;
  readonly displayName: string;
  readonly supportedCriterionTypes: readonly CriterionTypeString[];
  validateRuleSetConfig(input: {
    scopeCode: string;
    criteria: readonly { type: string; config: unknown }[];
  }): AdapterValidationResult;
}
