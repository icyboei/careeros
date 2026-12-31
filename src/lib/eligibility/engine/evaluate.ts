import {
  calculateCompletedAgeOnDate,
  compareDateStrings,
  computeApplicationWindowStatus,
  formatCalendarDate,
  getDatePartsInTimezone,
  shiftCalendarDate,
  type RuleSetWindowInput,
} from "@/lib/eligibility/engine/dates";
import {
  normalizeCandidateContext,
  type NormalizedCandidateContext,
  type RawCandidateInput,
} from "@/lib/eligibility/engine/normalize";
import {
  CriterionConfigSchema,
  ENGINE_VERSION,
  type ApplicationWindowStatus,
  type CriterionConfig,
  type CriterionStatus,
  type EligibilityOutcome,
} from "@/lib/eligibility/engine/schemas";

export interface SourceProvenanceInput {
  sourceDocumentId: string;
  sourceDocumentVersionId: string;
  documentTitle: string;
  documentVersion: number;
  contentHash: string;
  verificationStatus: string;
  pageReference: string | null;
  sectionReference: string;
  tableReference: string | null;
  sourceNote: string;
}

export interface RuleSetCriterionInput {
  id: string;
  type: string;
  label: string;
  mandatory: boolean;
  sortOrder: number;
  config: unknown;
  provenances: SourceProvenanceInput[];
}

export interface RuleSetSourceInput {
  sourceDocumentId: string;
  sourceDocumentVersionId: string;
  role: "PRIMARY" | "AMENDMENT" | "SUPPLEMENTARY";
  verificationStatus: string;
  contentHash: string;
  version: number;
}

export interface RuleSetEvaluationInput extends RuleSetWindowInput {
  id: string;
  version: number;
  status: string;
  cycleLabel: string | null;
  scopeCode: string;
  scopeName: string;
  adapterId: string;
  adapterVersion: string;
  sources: RuleSetSourceInput[];
  criteria: RuleSetCriterionInput[];
}

export interface CriterionEvaluationResult {
  criterionId: string;
  type: string;
  label: string;
  mandatory: boolean;
  status: CriterionStatus;
  conditionApplied: boolean;
  explanation: string;
  missingPrompts: string[];
  provenances: SourceProvenanceInput[];
}

export interface CustomAdapterEvaluator {
  evaluateCustomCriterion?: (
    criterion: Extract<CriterionConfig, { type: "CUSTOM_ADAPTER" }>,
    ctx: NormalizedCandidateContext,
  ) => {
    status: CriterionStatus;
    conditionApplied: boolean;
    explanation: string;
    missingPrompts?: string[];
  };
}

export interface EligibilityEvaluationResult {
  engineVersion: string;
  overallOutcome: EligibilityOutcome;
  applicationWindowStatus: ApplicationWindowStatus;
  summaryReason: string;
  contradictions: string[];
  criterionOutcomes: CriterionEvaluationResult[];
}

function makeOutcome(
  c: RuleSetCriterionInput,
  status: CriterionStatus,
  explanation: string,
  conditionApplied: boolean = false,
  missingPrompts: string[] = [],
): CriterionEvaluationResult {
  return {
    criterionId: c.id,
    type: c.type,
    label: c.label,
    mandatory: c.mandatory,
    status,
    conditionApplied,
    explanation,
    missingPrompts,
    provenances: c.provenances,
  };
}

function evaluateAgeRange(
  c: RuleSetCriterionInput,
  cfg: Extract<CriterionConfig, { type: "AGE_RANGE" }>,
  ctx: NormalizedCandidateContext,
): CriterionEvaluationResult {
  if (!ctx.dateOfBirth) {
    return makeOutcome(
      c,
      "UNKNOWN",
      "Date of birth is required to check age eligibility.",
      false,
      ["dateOfBirth"],
    );
  }

  const cutoffDate =
    cfg.cutoffDate === "EVALUATION_DATE"
      ? formatCalendarDate(
          getDatePartsInTimezone(ctx.evaluationDate, cfg.timezone),
        )
      : cfg.cutoffDate;

  const age = calculateCompletedAgeOnDate(ctx.dateOfBirth, cutoffDate);
  if (age === null) {
    return makeOutcome(
      c,
      "NOT_MET",
      `Date of birth (${ctx.dateOfBirth}) is after the cut-off date (${cutoffDate}).`,
    );
  }

  // Check minimum age boundary
  if (cfg.minAgeYears !== null) {
    const minOk = cfg.minAgeInclusive
      ? age >= cfg.minAgeYears
      : age > cfg.minAgeYears;
    if (!minOk) {
      return makeOutcome(
        c,
        "NOT_MET",
        `Age on ${cutoffDate} is ${age} years, which is below the minimum required age of ${cfg.minAgeYears}.`,
      );
    }
  }

  // Base maximum age check
  if (cfg.maxAgeYears === null) {
    return makeOutcome(
      c,
      "MET",
      `Age on ${cutoffDate} is ${age} years (meets minimum age ${cfg.minAgeYears ?? 0}).`,
    );
  }

  const baseMaxOk =
    cfg.maxAgeBoundary === "STRICT_UNDER_MAX"
      ? compareDateStrings(
          ctx.dateOfBirth,
          cfg.explicitMinDobInclusive ??
            shiftCalendarDate(cutoffDate, -cfg.maxAgeYears, 1)!,
        ) >= 0
      : age <= cfg.maxAgeYears;

  if (baseMaxOk) {
    return makeOutcome(
      c,
      "MET",
      `Age on ${cutoffDate} is ${age} years, within the base limit (${cfg.minAgeYears ?? 0}–${cfg.maxAgeYears} years).`,
    );
  }

  // Base max age exceeded; evaluate modifiers carefully
  if (cfg.modifiers.length === 0) {
    return makeOutcome(
      c,
      "NOT_MET",
      `Age on ${cutoffDate} is ${age} years, exceeding the maximum age limit of ${cfg.maxAgeYears}.`,
    );
  }

  const maxPossibleExtra = Math.max(
    ...cfg.modifiers.map((m) => m.maxCombinedExtraYears ?? m.extraMaxYears),
  );
  const withinMaxPossibleRelaxation =
    cfg.maxAgeBoundary === "STRICT_UNDER_MAX"
      ? compareDateStrings(
          ctx.dateOfBirth,
          shiftCalendarDate(cutoffDate, -(cfg.maxAgeYears + maxPossibleExtra), 1)!,
        ) >= 0
      : age <= cfg.maxAgeYears + maxPossibleExtra;

  if (!withinMaxPossibleRelaxation) {
    return makeOutcome(
      c,
      "NOT_MET",
      `Age on ${cutoffDate} is ${age} years, exceeding even the maximum possible relaxation (+${maxPossibleExtra} years).`,
    );
  }

  if (!ctx.optionalEligibilityConsentActive) {
    return makeOutcome(
      c,
      "UNKNOWN",
      `Age on ${cutoffDate} is ${age} years (exceeds base max ${cfg.maxAgeYears}), and upper age relaxations exist, but optional eligibility consent is inactive.`,
      false,
      ["ELIGIBILITY_OPTIONAL_CONSENT"],
    );
  }

  if (!ctx.reservationCategory && ctx.disabilityStatus === null) {
    return makeOutcome(
      c,
      "UNKNOWN",
      `Age on ${cutoffDate} is ${age} years (exceeds base max ${cfg.maxAgeYears}). Category or disability status is needed to check applicable age relaxations.`,
      false,
      ["reservationCategory", "disabilityStatus"],
    );
  }

  // Find matching modifiers (do NOT stack unless combinableWithIds explicitly permits)
  const matchingModifiers = cfg.modifiers.filter((m) => {
    if (
      m.match.reservationCategories &&
      (!ctx.reservationCategory ||
        !m.match.reservationCategories.includes(ctx.reservationCategory))
    ) {
      return false;
    }
    if (
      m.match.requiresDisability !== undefined &&
      ctx.disabilityStatus !== m.match.requiresDisability
    ) {
      return false;
    }
    if (
      m.match.genders &&
      (!ctx.gender || !m.match.genders.includes(ctx.gender))
    ) {
      return false;
    }
    return true;
  });

  if (matchingModifiers.length === 0) {
    return makeOutcome(
      c,
      "NOT_MET",
      `Age on ${cutoffDate} is ${age} years, exceeding the base limit of ${cfg.maxAgeYears}, and no listed age relaxation applies to your declared profile.`,
    );
  }

  // Select the single highest applicable non-stacking modifier (or explicitly combinable pair)
  const bestModifier = [...matchingModifiers].sort(
    (a, b) => b.extraMaxYears - a.extraMaxYears,
  )[0]!;

  const effectiveMaxAge = cfg.maxAgeYears + bestModifier.extraMaxYears;
  const relaxedOk =
    cfg.maxAgeBoundary === "STRICT_UNDER_MAX"
      ? compareDateStrings(
          ctx.dateOfBirth,
          shiftCalendarDate(cutoffDate, -effectiveMaxAge, 1)!,
        ) >= 0
      : age <= effectiveMaxAge;

  if (!relaxedOk) {
    return makeOutcome(
      c,
      "NOT_MET",
      `Age on ${cutoffDate} is ${age} years, exceeding the relaxed limit (+${bestModifier.extraMaxYears} years under ${bestModifier.label}).`,
    );
  }

  if (bestModifier.requiresConfirmation && bestModifier.confirmationKey) {
    const confirmed = ctx.sessionInputs[bestModifier.confirmationKey];
    if (confirmed !== true) {
      return makeOutcome(
        c,
        "UNKNOWN",
        bestModifier.confirmationPrompt ??
          `Confirmation required for ${bestModifier.label}.`,
        false,
        [bestModifier.confirmationKey],
      );
    }
  }

  return makeOutcome(
    c,
    "MET",
    `Age on ${cutoffDate} is ${age} years, eligible with ${bestModifier.label} (${bestModifier.provenanceRef}).`,
  );
}

function evaluateEducationLevel(
  c: RuleSetCriterionInput,
  cfg: Extract<CriterionConfig, { type: "EDUCATION_LEVEL" }>,
  ctx: NormalizedCandidateContext,
): CriterionEvaluationResult {
  if (!ctx.profilePresent || !ctx.educationLevel) {
    return makeOutcome(
      c,
      "UNKNOWN",
      "Education level in your profile is required to check this criterion.",
      false,
      ["profile.educationLevel"],
    );
  }

  const completedAllowed = cfg.allowedCompletedLevels.includes(
    ctx.educationLevel as never,
  );
  const enrolledAllowed =
    cfg.allowCurrentlyEnrolled &&
    ctx.currentlyEnrolled === true &&
    cfg.enrolledAllowedLevels.includes(ctx.educationLevel as never);

  if (ctx.currentlyEnrolled === true) {
    if (!enrolledAllowed) {
      return makeOutcome(
        c,
        "NOT_MET",
        `Currently enrolled ${ctx.educationLevel} candidates do not meet the completed qualification requirement (${cfg.allowedCompletedLevels.join(", ")}).`,
      );
    }

    const declared = ctx.sessionInputs.qualifyingResultDeclared === true;
    const resultDate =
      typeof ctx.sessionInputs.resultDeclarationDate === "string"
        ? ctx.sessionInputs.resultDeclarationDate.trim()
        : null;

    if (declared && resultDate && cfg.cutoffDate) {
      if (compareDateStrings(resultDate, cfg.cutoffDate) <= 0) {
        return makeOutcome(
          c,
          "MET",
          `Result declared on ${resultDate} (on or before cut-off ${cfg.cutoffDate}).`,
        );
      }
      return makeOutcome(
        c,
        "NOT_MET",
        `Result declaration date (${resultDate}) is after the official cut-off (${cfg.cutoffDate}).`,
      );
    }

    return makeOutcome(
      c,
      "MET",
      cfg.enrolledConditionNote ??
        `Final-year/currently enrolled candidate; eligible subject to qualifying result declaration on or before ${cfg.cutoffDate ?? "the cut-off date"}.`,
      true,
      ["qualifyingResultDeclared", "resultDeclarationDate"],
    );
  }

  if (!completedAllowed) {
    return makeOutcome(
      c,
      "NOT_MET",
      `Education level ${ctx.educationLevel} does not meet required levels (${cfg.allowedCompletedLevels.join(", ")}).`,
    );
  }

  if (cfg.requireCompletionEvidence && cfg.cutoffDate) {
    const declared = ctx.sessionInputs.qualifyingResultDeclared;
    const resultDate =
      typeof ctx.sessionInputs.resultDeclarationDate === "string"
        ? ctx.sessionInputs.resultDeclarationDate.trim()
        : null;

    if (declared !== true || !resultDate) {
      return makeOutcome(
        c,
        "UNKNOWN",
        `Confirm your qualifying exam result declaration date (must be on or before ${cfg.cutoffDate}).`,
        false,
        ["qualifyingResultDeclared", "resultDeclarationDate"],
      );
    }

    if (compareDateStrings(resultDate, cfg.cutoffDate) > 0) {
      return makeOutcome(
        c,
        "NOT_MET",
        `Result declaration date (${resultDate}) is after the official cut-off (${cfg.cutoffDate}).`,
      );
    }
  }

  return makeOutcome(
    c,
    "MET",
    `Completed ${ctx.educationLevel} qualification satisfies this requirement.`,
  );
}

function evaluateFieldOfStudy(
  c: RuleSetCriterionInput,
  cfg: Extract<CriterionConfig, { type: "FIELD_OF_STUDY" }>,
  ctx: NormalizedCandidateContext,
): CriterionEvaluationResult {
  if (!ctx.profilePresent || !ctx.degree) {
    return makeOutcome(
      c,
      "UNKNOWN",
      "Degree and branch information in your profile is required.",
      false,
      ["profile.degree"],
    );
  }

  if (cfg.mode === "ANY") {
    return makeOutcome(
      c,
      "MET",
      `Degree (${ctx.degree}) satisfies the general degree requirement.`,
    );
  }

  const candidateValue =
    cfg.mode === "ALLOWED_DEGREES" ? ctx.degree : (ctx.branch ?? "");
  const normalizedAllowed = cfg.allowedValues.map((v) => v.toLowerCase());
  const matched = normalizedAllowed.includes(candidateValue.toLowerCase());

  return matched
    ? makeOutcome(c, "MET", `${candidateValue} is in the permitted list.`)
    : makeOutcome(
        c,
        "NOT_MET",
        `${candidateValue} is not in the required list (${cfg.allowedValues.join(", ")}).`,
      );
}

function evaluateSessionBoolean(
  c: RuleSetCriterionInput,
  ctx: NormalizedCandidateContext,
  key: string,
  metMsg: string,
  notMetMsg: string,
  unknownMsg: string,
): CriterionEvaluationResult {
  const value = ctx.sessionInputs[key];
  if (value === true) return makeOutcome(c, "MET", metMsg);
  if (value === false) return makeOutcome(c, "NOT_MET", notMetMsg);
  return makeOutcome(c, "UNKNOWN", unknownMsg, false, [key]);
}

function evaluateSingleCriterion(
  c: RuleSetCriterionInput,
  ctx: NormalizedCandidateContext,
  adapter?: CustomAdapterEvaluator,
): CriterionEvaluationResult {
  const parsed = CriterionConfigSchema.safeParse(c.config);
  if (!parsed.success) {
    return makeOutcome(
      c,
      "UNKNOWN",
      `Invalid criterion configuration: ${parsed.error.issues[0]?.message ?? "unknown error"}.`,
    );
  }

  const cfg = parsed.data;
  switch (cfg.type) {
    case "AGE_RANGE":
      return evaluateAgeRange(c, cfg, ctx);
    case "EDUCATION_LEVEL":
      return evaluateEducationLevel(c, cfg, ctx);
    case "FIELD_OF_STUDY":
      return evaluateFieldOfStudy(c, cfg, ctx);
    case "ACADEMIC_SCORE": {
      if (!ctx.profilePresent || ctx.marksValue === null || !ctx.marksType) {
        return makeOutcome(
          c,
          "UNKNOWN",
          "Academic marks/CGPA in your profile are required.",
          false,
          ["profile.marksValue"],
        );
      }
      if (ctx.marksType !== cfg.scale) {
        return makeOutcome(
          c,
          "UNKNOWN",
          `Criterion requires ${cfg.scale}, whereas your profile records ${ctx.marksType}.`,
          false,
          ["profile.marksType"],
        );
      }
      return ctx.marksValue >= cfg.minValue
        ? makeOutcome(
            c,
            "MET",
            `Score ${ctx.marksValue} ${cfg.scale} meets minimum ${cfg.minValue}.`,
          )
        : makeOutcome(
            c,
            "NOT_MET",
            `Score ${ctx.marksValue} ${cfg.scale} is below minimum ${cfg.minValue}.`,
          );
    }
    case "LOCATION": {
      if (cfg.mode === "ANY") {
        return makeOutcome(c, "MET", "No location restriction applies.");
      }
      const code =
        cfg.mode === "COUNTRIES" ? ctx.countryCode : ctx.regionCode;
      if (!code) {
        return makeOutcome(
          c,
          "UNKNOWN",
          "Location information is required to verify this criterion.",
          false,
          ["profile.stateOfDomicile"],
        );
      }
      return cfg.allowedCodes.includes(code)
        ? makeOutcome(c, "MET", `Location (${code}) is eligible.`)
        : makeOutcome(
            c,
            "NOT_MET",
            `Location (${code}) is not in permitted locations (${cfg.allowedCodes.join(", ")}).`,
          );
    }
    case "CITIZENSHIP":
      return evaluateSessionBoolean(
        c,
        ctx,
        cfg.sessionOnlyConfirmationKey,
        "Citizenship/nationality requirement confirmed.",
        "Citizenship/nationality requirement not met.",
        cfg.confirmationPrompt ??
          "Confirm whether you satisfy the citizenship/nationality requirement.",
      );
    case "WORK_AUTHORIZATION":
      return evaluateSessionBoolean(
        c,
        ctx,
        cfg.sessionOnlyConfirmationKey,
        `Work authorization for ${cfg.jurisdictionCountryCode} confirmed.`,
        `Work authorization for ${cfg.jurisdictionCountryCode} not met (sponsorship available: ${cfg.sponsorshipAvailable ? "Yes" : "No"}).`,
        cfg.confirmationPrompt ??
          `Confirm work authorization status for ${cfg.jurisdictionCountryCode}.`,
      );
    case "EXPERIENCE": {
      const months = Number(ctx.sessionInputs[cfg.sessionOnlyKey]);
      if (!Number.isFinite(months) || ctx.sessionInputs[cfg.sessionOnlyKey] === undefined) {
        return makeOutcome(
          c,
          "UNKNOWN",
          `Enter your relevant experience in months (minimum ${cfg.minMonths} months).`,
          false,
          [cfg.sessionOnlyKey],
        );
      }
      if (months < cfg.minMonths) {
        return makeOutcome(
          c,
          "NOT_MET",
          `Experience (${months} months) is below minimum ${cfg.minMonths} months.`,
        );
      }
      if (cfg.maxMonths !== null && months > cfg.maxMonths) {
        return makeOutcome(
          c,
          "NOT_MET",
          `Experience (${months} months) exceeds maximum ${cfg.maxMonths} months.`,
        );
      }
      return makeOutcome(
        c,
        "MET",
        `Experience (${months} months) satisfies the requirement.`,
      );
    }
    case "SKILL_OR_CERTIFICATION": {
      const rawItems = ctx.sessionInputs[cfg.sessionOnlyKey];
      if (!Array.isArray(rawItems)) {
        return makeOutcome(
          c,
          "UNKNOWN",
          `Confirm which required skills/certifications you hold (${cfg.requiredItems.join(", ")}).`,
          false,
          [cfg.sessionOnlyKey],
        );
      }
      const held = new Set(
        rawItems.map((i) => String(i).trim().toLowerCase()),
      );
      const req = cfg.requiredItems.map((i) => i.toLowerCase());
      const ok =
        cfg.mode === "ALL_OF"
          ? req.every((r) => held.has(r))
          : req.some((r) => held.has(r));
      return ok
        ? makeOutcome(c, "MET", "Required skills/certifications satisfied.")
        : makeOutcome(
            c,
            "NOT_MET",
            `Missing required skills/certifications (${cfg.mode}: ${cfg.requiredItems.join(", ")}).`,
          );
    }
    case "AVAILABILITY":
      return evaluateSessionBoolean(
        c,
        ctx,
        cfg.sessionOnlyKey,
        "Availability requirement confirmed.",
        "Availability requirement not met.",
        cfg.confirmationPrompt ??
          `Confirm ${cfg.commitmentType} availability.`,
      );
    case "INCOME_OR_FINANCIAL":
      return evaluateSessionBoolean(
        c,
        ctx,
        cfg.sessionOnlyKey,
        `Income threshold (${cfg.currency} ${cfg.maxAnnualIncome}) confirmed.`,
        `Income exceeds threshold (${cfg.currency} ${cfg.maxAnnualIncome}).`,
        cfg.confirmationPrompt ??
          `Confirm whether household/annual income is within ${cfg.currency} ${cfg.maxAnnualIncome}.`,
      );
    case "INSTITUTION_OR_COHORT":
      return evaluateSessionBoolean(
        c,
        ctx,
        cfg.sessionOnlyKey,
        "Institution/cohort requirement confirmed.",
        "Institution/cohort requirement not met.",
        cfg.confirmationPrompt ??
          `Confirm whether you belong to: ${cfg.allowedCohortTags.join(", ")}.`,
      );
    case "ATTEMPT_LIMIT": {
      if (cfg.defaultMaxAttempts === null) {
        return makeOutcome(c, "MET", "No attempt limit applies.");
      }
      const rawAttempts = ctx.sessionInputs[cfg.sessionOnlyKey];
      if (
        rawAttempts === undefined ||
        rawAttempts === null ||
        rawAttempts === ""
      ) {
        return makeOutcome(
          c,
          "UNKNOWN",
          "Enter how many attempts you have already used.",
          false,
          [cfg.sessionOnlyKey],
        );
      }
      const attempts = Number(rawAttempts);
      if (!Number.isInteger(attempts) || attempts < 0) {
        return makeOutcome(
          c,
          "UNKNOWN",
          "Attempts used must be a non-negative whole number.",
          false,
          [cfg.sessionOnlyKey],
        );
      }
      return attempts < cfg.defaultMaxAttempts
        ? makeOutcome(
            c,
            "MET",
            `Attempts used (${attempts}) is within the limit (${cfg.defaultMaxAttempts}).`,
          )
        : makeOutcome(
            c,
            "NOT_MET",
            `Attempts used (${attempts}) has reached or exceeded the limit (${cfg.defaultMaxAttempts}).`,
          );
    }
    case "DECLARATION":
      return evaluateSessionBoolean(
        c,
        ctx,
        cfg.sessionOnlyKey,
        `Confirmed: ${cfg.statement}`,
        `Declaration not met: ${cfg.statement}`,
        `Confirm: ${cfg.statement}`,
      );
    case "CUSTOM_ADAPTER": {
      if (!adapter?.evaluateCustomCriterion) {
        return makeOutcome(
          c,
          "UNKNOWN",
          `No custom evaluator registered for ${cfg.adapterId}@${cfg.adapterVersion}.`,
        );
      }
      const custom = adapter.evaluateCustomCriterion(cfg, ctx);
      return makeOutcome(
        c,
        custom.status,
        custom.explanation,
        custom.conditionApplied,
        custom.missingPrompts ?? [],
      );
    }
  }
}

/**
 * Pure deterministic eligibility evaluator and precedence aggregator:
 * UNVERIFIED > NOT_ELIGIBLE > CONDITIONAL > ELIGIBLE
 */
export function evaluateEligibility(
  ruleSet: RuleSetEvaluationInput | null,
  rawCandidate: RawCandidateInput,
  adapter?: CustomAdapterEvaluator,
): EligibilityEvaluationResult {
  const windowStatus = ruleSet
    ? computeApplicationWindowStatus(ruleSet, rawCandidate.evaluationDate)
    : "NOT_STATED";

  if (!ruleSet || ruleSet.status !== "APPROVED") {
    return {
      engineVersion: ENGINE_VERSION,
      overallOutcome: "UNVERIFIED",
      applicationWindowStatus: windowStatus,
      summaryReason:
        "Eligibility check not available: no approved rule set is currently active.",
      contradictions: [],
      criterionOutcomes: [],
    };
  }

  const invalidGoverningSource = ruleSet.sources.find(
    (s) => s.role !== "SUPPLEMENTARY" && s.verificationStatus !== "VERIFIED",
  );
  if (invalidGoverningSource || ruleSet.sources.length === 0) {
    return {
      engineVersion: ENGINE_VERSION,
      overallOutcome: "UNVERIFIED",
      applicationWindowStatus: windowStatus,
      summaryReason:
        "Eligibility check unavailable: one or more governing official sources are unverified, outdated, conflicting, or revoked.",
      contradictions: [],
      criterionOutcomes: [],
    };
  }

  const ctx = normalizeCandidateContext(rawCandidate);
  if (ctx.contradictions.length > 0) {
    return {
      engineVersion: ENGINE_VERSION,
      overallOutcome: "UNVERIFIED",
      applicationWindowStatus: windowStatus,
      summaryReason:
        "Your profile or inputs contain contradictory information. Please review and update your profile.",
      contradictions: ctx.contradictions,
      criterionOutcomes: [],
    };
  }

  const orderedCriteria = [...ruleSet.criteria].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );
  const criterionOutcomes = orderedCriteria.map((c) =>
    evaluateSingleCriterion(c, ctx, adapter),
  );

  const applicableMandatory = criterionOutcomes.filter(
    (o) => o.mandatory && o.status !== "NOT_APPLICABLE",
  );

  let overallOutcome: EligibilityOutcome = "ELIGIBLE";
  let summaryReason =
    "Eligible based on the listed rules and your provided information.";

  if (applicableMandatory.some((o) => o.status === "NOT_MET")) {
    overallOutcome = "NOT_ELIGIBLE";
    summaryReason =
      "Not eligible: one or more mandatory criteria are not met.";
  } else if (
    applicableMandatory.some(
      (o) => o.status === "UNKNOWN" || o.conditionApplied,
    )
  ) {
    overallOutcome = "CONDITIONAL";
    summaryReason =
      "More information needed or conditional requirement applies. Review the criteria below.";
  }

  return {
    engineVersion: ENGINE_VERSION,
    overallOutcome,
    applicationWindowStatus: windowStatus,
    summaryReason,
    contradictions: [],
    criterionOutcomes,
  };
}
