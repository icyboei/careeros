import { describe, expect, it } from "vitest";
import {
  listRegisteredAdapters,
  resolveAdapter,
} from "@/lib/eligibility/adapters/registry";
import { calculateCompletedAgeOnDate } from "@/lib/eligibility/engine/dates";
import {
  evaluateEligibility,
  type RuleSetEvaluationInput,
} from "@/lib/eligibility/engine/evaluate";

function makeBaseRuleSet(
  criteria: RuleSetEvaluationInput["criteria"],
  overrides: Partial<RuleSetEvaluationInput> = {},
): RuleSetEvaluationInput {
  return {
    id: "rs-1",
    version: 1,
    status: "APPROVED",
    cycleLabel: "2026",
    scopeCode: "DEFAULT",
    scopeName: "Software Engineering Intern",
    adapterId: "job-internship",
    adapterVersion: "1.0.0",
    applicationOpenAt: new Date("2026-01-01T00:00:00.000Z"),
    applicationOpenPrecision: "DATETIME",
    applicationCloseAt: new Date("2026-12-31T23:59:59.000Z"),
    applicationClosePrecision: "DATETIME",
    sources: [
      {
        sourceDocumentId: "sd-1",
        sourceDocumentVersionId: "sdv-1",
        role: "PRIMARY",
        verificationStatus: "VERIFIED",
        contentHash: "a".repeat(64),
        version: 1,
      },
    ],
    criteria,
    ...overrides,
  };
}

const baseCandidate = {
  user: { dateOfBirth: "2000-01-15", countryCode: "IN" },
  profile: {
    educationLevel: "GRADUATE",
    degree: "B.Tech",
    branch: "Computer Science",
    graduationYear: 2022,
    currentlyEnrolled: false,
    marksType: "CGPA",
    marksValue: "8.50",
    stateOfDomicile: "IN-MH",
    reservationCategory: "GENERAL",
    gender: "FEMALE",
    disabilityStatus: false,
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  },
  optionalEligibilityConsentActive: true,
  sessionInputs: {},
  evaluationDate: new Date("2026-06-01T12:00:00.000Z"),
};

describe("universal eligibility engine", () => {
  it("resolves versioned adapters independently of category slugs", () => {
    expect(resolveAdapter("gov-exam-in", "1.0.0")?.adapterId).toBe(
      "gov-exam-in",
    );
    expect(resolveAdapter("job-internship", "1.0.0")?.adapterId).toBe(
      "job-internship",
    );
    expect(resolveAdapter("unknown", "9.9.9")).toBeNull();
    expect(listRegisteredAdapters().length).toBeGreaterThanOrEqual(4);
  });

  it("evaluates EXPERIENCE, SKILL_OR_CERTIFICATION, AVAILABILITY, INCOME, COHORT, ATTEMPT_LIMIT, DECLARATION, ACADEMIC_SCORE, LOCATION, and independent CITIZENSHIP vs WORK_AUTHORIZATION", () => {
    const ruleSet = makeBaseRuleSet([
      {
        id: "c-exp",
        type: "EXPERIENCE",
        label: "Experience",
        mandatory: true,
        sortOrder: 1,
        config: {
          type: "EXPERIENCE",
          minMonths: 12,
          maxMonths: 48,
          domainTags: ["typescript"],
          allowEquivalentInternshipExperience: true,
        },
        provenances: [],
      },
      {
        id: "c-skill",
        type: "SKILL_OR_CERTIFICATION",
        label: "Skills",
        mandatory: true,
        sortOrder: 2,
        config: {
          type: "SKILL_OR_CERTIFICATION",
          mode: "ANY_OF",
          requiredItems: ["TypeScript", "Go"],
          requiresActiveCredential: false,
        },
        provenances: [],
      },
      {
        id: "c-avail",
        type: "AVAILABILITY",
        label: "Availability",
        mandatory: true,
        sortOrder: 3,
        config: {
          type: "AVAILABILITY",
          minWeeks: 12,
          commitmentType: "FULL_TIME",
          sessionOnlyKey: "availabilityConfirmed",
        },
        provenances: [],
      },
      {
        id: "c-work",
        type: "WORK_AUTHORIZATION",
        label: "Work Auth (US)",
        mandatory: true,
        sortOrder: 4,
        config: {
          type: "WORK_AUTHORIZATION",
          jurisdictionCountryCode: "US",
          sponsorshipAvailable: false,
          allowedAuthTypes: ["US_CITIZEN", "OPT_EAD"],
          sessionOnlyConfirmationKey: "workAuthConfirmedUS",
        },
        provenances: [],
      },
      {
        id: "c-cit",
        type: "CITIZENSHIP",
        label: "Citizenship",
        mandatory: true,
        sortOrder: 5,
        config: {
          type: "CITIZENSHIP",
          allowedStatuses: ["ANY"],
          requiresEligibilityCertificateForNonCitizens: false,
          sessionOnlyConfirmationKey: "citizenshipConfirmed",
        },
        provenances: [],
      },
      {
        id: "c-score",
        type: "ACADEMIC_SCORE",
        label: "CGPA",
        mandatory: true,
        sortOrder: 6,
        config: {
          type: "ACADEMIC_SCORE",
          scale: "CGPA",
          minValue: 7.5,
          modifiers: [],
        },
        provenances: [],
      },
      {
        id: "c-loc",
        type: "LOCATION",
        label: "Location",
        mandatory: true,
        sortOrder: 7,
        config: {
          type: "LOCATION",
          mode: "COUNTRIES",
          allowedCodes: ["IN"],
        },
        provenances: [],
      },
      {
        id: "c-inc",
        type: "INCOME_OR_FINANCIAL",
        label: "Income",
        mandatory: false,
        sortOrder: 8,
        config: {
          type: "INCOME_OR_FINANCIAL",
          currency: "INR",
          maxAnnualIncome: 800000,
          sessionOnlyKey: "incomeConfirmed",
        },
        provenances: [],
      },
      {
        id: "c-coh",
        type: "INSTITUTION_OR_COHORT",
        label: "Cohort",
        mandatory: true,
        sortOrder: 9,
        config: {
          type: "INSTITUTION_OR_COHORT",
          allowedCohortTags: ["2022_GRAD"],
          sessionOnlyKey: "cohortConfirmed",
        },
        provenances: [],
      },
      {
        id: "c-att",
        type: "ATTEMPT_LIMIT",
        label: "Attempts",
        mandatory: true,
        sortOrder: 10,
        config: {
          type: "ATTEMPT_LIMIT",
          defaultMaxAttempts: 3,
          modifiers: [],
          sessionOnlyKey: "attemptsUsed",
        },
        provenances: [],
      },
      {
        id: "c-dec",
        type: "DECLARATION",
        label: "Declaration",
        mandatory: true,
        sortOrder: 11,
        config: {
          type: "DECLARATION",
          statement: "No active disciplinary action.",
          sessionOnlyKey: "cleanRecordConfirmed",
        },
        provenances: [],
      },
    ]);

    const res = evaluateEligibility(ruleSet, {
      ...baseCandidate,
      sessionInputs: {
        experienceMonths: 24,
        declaredSkillsOrCerts: ["TypeScript"],
        availabilityConfirmed: true,
        workAuthConfirmedUS: true,
        citizenshipConfirmed: true,
        cohortConfirmed: true,
        attemptsUsed: 1,
        cleanRecordConfirmed: true,
      },
    });

    expect(res.overallOutcome).toBe("ELIGIBLE");
    expect(res.applicationWindowStatus).toBe("OPEN");
  });

  it("evaluates CUSTOM_ADAPTER via registered adapter without bypassing Zod", () => {
    const ruleSet = makeBaseRuleSet([
      {
        id: "c-custom",
        type: "CUSTOM_ADAPTER",
        label: "Custom Rule",
        mandatory: true,
        sortOrder: 1,
        config: {
          type: "CUSTOM_ADAPTER",
          adapterId: "job-internship",
          adapterVersion: "1.0.0",
          ruleKey: "PORTFOLIO_CHECK",
          payload: { required: true },
        },
        provenances: [],
      },
    ]);

    const res = evaluateEligibility(ruleSet, baseCandidate, {
      evaluateCustomCriterion: () => ({
        status: "MET",
        conditionApplied: false,
        explanation: "Portfolio verified.",
      }),
    });
    expect(res.overallOutcome).toBe("ELIGIBLE");
  });

  it("enforces deterministic precedence: UNVERIFIED > NOT_ELIGIBLE > CONDITIONAL > ELIGIBLE", () => {
    const unverifiedRuleSet = makeBaseRuleSet(
      [
        {
          id: "c1",
          type: "ACADEMIC_SCORE",
          label: "CGPA",
          mandatory: true,
          sortOrder: 1,
          config: {
            type: "ACADEMIC_SCORE",
            scale: "CGPA",
            minValue: 9.5, // would be NOT_MET
            modifiers: [],
          },
          provenances: [],
        },
      ],
      {
        sources: [
          {
            sourceDocumentId: "sd-1",
            sourceDocumentVersionId: "sdv-1",
            role: "PRIMARY",
            verificationStatus: "CONFLICTING",
            contentHash: "a".repeat(64),
            version: 1,
          },
        ],
      },
    );

    expect(
      evaluateEligibility(unverifiedRuleSet, baseCandidate).overallOutcome,
    ).toBe("UNVERIFIED");

    // NOT_ELIGIBLE overrides CONDITIONAL
    const notEligOverCond = makeBaseRuleSet([
      {
        id: "c-fail",
        type: "ACADEMIC_SCORE",
        label: "CGPA",
        mandatory: true,
        sortOrder: 1,
        config: {
          type: "ACADEMIC_SCORE",
          scale: "CGPA",
          minValue: 9.5,
          modifiers: [],
        },
        provenances: [],
      },
      {
        id: "c-unk",
        type: "DECLARATION",
        label: "Decl",
        mandatory: true,
        sortOrder: 2,
        config: {
          type: "DECLARATION",
          statement: "Confirm",
          sessionOnlyKey: "missingKey",
        },
        provenances: [],
      },
    ]);
    expect(
      evaluateEligibility(notEligOverCond, baseCandidate).overallOutcome,
    ).toBe("NOT_ELIGIBLE");

    // NOT_APPLICABLE mandatory criterion does not block ELIGIBLE
    const withNotApplicable = makeBaseRuleSet([
      {
        id: "c-na",
        type: "CUSTOM_ADAPTER",
        label: "Optional track check",
        mandatory: true,
        sortOrder: 1,
        config: {
          type: "CUSTOM_ADAPTER",
          adapterId: "job-internship",
          adapterVersion: "1.0.0",
          ruleKey: "TRACK_ONLY",
          payload: {},
        },
        provenances: [],
      },
    ]);
    const naRes = evaluateEligibility(withNotApplicable, baseCandidate, {
      evaluateCustomCriterion: () => ({
        status: "NOT_APPLICABLE",
        conditionApplied: false,
        explanation: "Not applicable to this track.",
      }),
    });
    expect(naRes.overallOutcome).toBe("ELIGIBLE");
  });

  it("handles leap-year birthdays and rolling application windows", () => {
    expect(calculateCompletedAgeOnDate("2004-02-29", "2026-02-28")).toBe(21);
    expect(calculateCompletedAgeOnDate("2004-02-29", "2026-03-01")).toBe(22);

    const rollingRuleSet = makeBaseRuleSet([], {
      applicationOpenPrecision: "ROLLING",
      applicationClosePrecision: "ROLLING",
    });
    expect(
      evaluateEligibility(rollingRuleSet, baseCandidate)
        .applicationWindowStatus,
    ).toBe("ROLLING");
  });
});
