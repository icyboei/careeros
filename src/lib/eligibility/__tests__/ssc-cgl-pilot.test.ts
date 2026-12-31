import { describe, expect, it } from "vitest";
import { evaluateEligibility } from "@/lib/eligibility/engine/evaluate";
import { buildPilotRuleSetEvaluationInput } from "@/lib/eligibility/pilots/ssc-cgl-2026-aso-css";

const pilotRuleSet = buildPilotRuleSetEvaluationInput();

function makeCandidate(overrides: {
  dob?: string;
  educationLevel?: string;
  currentlyEnrolled?: boolean;
  reservationCategory?: string | null;
  disabilityStatus?: boolean | null;
  optionalConsent?: boolean;
  sessionInputs?: Record<string, unknown>;
  evaluationDate?: Date;
}) {
  return {
    user: {
      dateOfBirth: overrides.dob ?? "2000-01-01",
      countryCode: "IN",
    },
    profile: {
      educationLevel: overrides.educationLevel ?? "GRADUATE",
      degree: "B.A.",
      branch: "Economics",
      graduationYear: 2022,
      currentlyEnrolled: overrides.currentlyEnrolled ?? false,
      marksType: "PERCENTAGE",
      marksValue: "72.00",
      stateOfDomicile: "IN-DL",
      reservationCategory:
        overrides.reservationCategory !== undefined
          ? overrides.reservationCategory
          : "GENERAL",
      gender: "FEMALE",
      disabilityStatus:
        overrides.disabilityStatus !== undefined
          ? overrides.disabilityStatus
          : false,
      updatedAt: new Date("2026-05-01T00:00:00.000Z"),
    },
    optionalEligibilityConsentActive: overrides.optionalConsent ?? true,
    sessionInputs: overrides.sessionInputs ?? {
      nationalityConfirmed: true,
      qualifyingResultDeclared: true,
      resultDeclarationDate: "2022-06-15",
    },
    evaluationDate:
      overrides.evaluationDate ?? new Date("2026-06-01T10:00:00.000Z"),
  };
}

describe("SSC CGL 2026 ASO_CSS_LEVEL7 pilot rules", () => {
  it("enforces exact base DOB boundaries as on 2026-08-01 (2006-08-01 and 1996-08-02 inclusive)", () => {
    expect(
      evaluateEligibility(pilotRuleSet, makeCandidate({ dob: "2006-08-01" }))
        .overallOutcome,
    ).toBe("ELIGIBLE");
    expect(
      evaluateEligibility(pilotRuleSet, makeCandidate({ dob: "2006-08-02" }))
        .overallOutcome,
    ).toBe("NOT_ELIGIBLE");
    expect(
      evaluateEligibility(pilotRuleSet, makeCandidate({ dob: "1996-08-02" }))
        .overallOutcome,
    ).toBe("ELIGIBLE");
    // Born 1996-08-01 turns 30 on 2026-08-01 -> STRICT_UNDER_MAX excludes
    expect(
      evaluateEligibility(pilotRuleSet, makeCandidate({ dob: "1996-08-01" }))
        .overallOutcome,
    ).toBe("NOT_ELIGIBLE");
  });

  it("applies relaxation codes 01–05 only with active consent and certificate confirmation", () => {
    // Code 01: SC (+5 => min DOB 1991-08-02)
    expect(
      evaluateEligibility(
        pilotRuleSet,
        makeCandidate({
          dob: "1992-01-01",
          reservationCategory: "SC",
          sessionInputs: {
            nationalityConfirmed: true,
            qualifyingResultDeclared: true,
            resultDeclarationDate: "2015-06-01",
            categoryCertificateConfirmed: true,
          },
        }),
      ).overallOutcome,
    ).toBe("ELIGIBLE");

    // Code 02: OBC-NCL (+3 => min DOB 1993-08-02) without confirmation -> CONDITIONAL
    expect(
      evaluateEligibility(
        pilotRuleSet,
        makeCandidate({
          dob: "1994-01-01",
          reservationCategory: "OBC_NCL",
        }),
      ).overallOutcome,
    ).toBe("CONDITIONAL");

    // Code 03: PwBD General (+10) with suitability confirmed -> ELIGIBLE
    expect(
      evaluateEligibility(
        pilotRuleSet,
        makeCandidate({
          dob: "1987-01-01",
          reservationCategory: "GENERAL",
          disabilityStatus: true,
          sessionInputs: {
            nationalityConfirmed: true,
            qualifyingResultDeclared: true,
            resultDeclarationDate: "2010-06-01",
            pwbdSuitabilityConfirmed: true,
          },
        }),
      ).overallOutcome,
    ).toBe("ELIGIBLE");

    // Code 04: PwBD OBC-NCL (+13) -> ELIGIBLE
    expect(
      evaluateEligibility(
        pilotRuleSet,
        makeCandidate({
          dob: "1984-01-01",
          reservationCategory: "OBC_NCL",
          disabilityStatus: true,
          sessionInputs: {
            nationalityConfirmed: true,
            qualifyingResultDeclared: true,
            resultDeclarationDate: "2008-06-01",
            pwbdObcNclConfirmed: true,
          },
        }),
      ).overallOutcome,
    ).toBe("ELIGIBLE");

    // Code 05: PwBD SC/ST (+15) -> ELIGIBLE; beyond +15 -> NOT_ELIGIBLE
    expect(
      evaluateEligibility(
        pilotRuleSet,
        makeCandidate({
          dob: "1982-01-01",
          reservationCategory: "ST",
          disabilityStatus: true,
          sessionInputs: {
            nationalityConfirmed: true,
            qualifyingResultDeclared: true,
            resultDeclarationDate: "2006-06-01",
            pwbdScStConfirmed: true,
          },
        }),
      ).overallOutcome,
    ).toBe("ELIGIBLE");
    expect(
      evaluateEligibility(
        pilotRuleSet,
        makeCandidate({
          dob: "1980-01-01",
          reservationCategory: "ST",
          disabilityStatus: true,
          sessionInputs: {
            nationalityConfirmed: true,
            qualifyingResultDeclared: true,
            resultDeclarationDate: "2006-06-01",
            pwbdScStConfirmed: true,
          },
        }),
      ).overallOutcome,
    ).toBe("NOT_ELIGIBLE");
  });

  it("returns CONDITIONAL when optional eligibility consent is inactive and relaxations could rescue age", () => {
    const res = evaluateEligibility(
      pilotRuleSet,
      makeCandidate({
        dob: "1994-01-01",
        reservationCategory: "OBC_NCL",
        optionalConsent: false,
      }),
    );
    expect(res.overallOutcome).toBe("CONDITIONAL");
    expect(res.criterionOutcomes[0]?.status).toBe("UNKNOWN");
  });

  it("separates closed application window from candidate eligibility", () => {
    const res = evaluateEligibility(
      pilotRuleSet,
      makeCandidate({
        evaluationDate: new Date("2026-07-01T00:00:00.000Z"), // After 22-06-2026 23:00 IST
      }),
    );
    expect(res.overallOutcome).toBe("ELIGIBLE");
    expect(res.applicationWindowStatus).toBe("CLOSED");
  });

  it("handles final-year conditional, missing result evidence, and missing nationality confirmation", () => {
    // Final-year appearing -> CONDITIONAL
    expect(
      evaluateEligibility(
        pilotRuleSet,
        makeCandidate({
          educationLevel: "UNDERGRADUATE",
          currentlyEnrolled: true,
          sessionInputs: { nationalityConfirmed: true },
        }),
      ).overallOutcome,
    ).toBe("CONDITIONAL");

    // Graduate missing result declaration evidence -> CONDITIONAL (never unconditional ELIGIBLE)
    expect(
      evaluateEligibility(
        pilotRuleSet,
        makeCandidate({
          sessionInputs: { nationalityConfirmed: true },
        }),
      ).overallOutcome,
    ).toBe("CONDITIONAL");

    // Graduate with result declared after 2026-08-01 -> NOT_ELIGIBLE
    expect(
      evaluateEligibility(
        pilotRuleSet,
        makeCandidate({
          sessionInputs: {
            nationalityConfirmed: true,
            qualifyingResultDeclared: true,
            resultDeclarationDate: "2026-08-02",
          },
        }),
      ).overallOutcome,
    ).toBe("NOT_ELIGIBLE");

    // Missing nationality confirmation -> CONDITIONAL
    expect(
      evaluateEligibility(
        pilotRuleSet,
        makeCandidate({
          sessionInputs: {
            qualifyingResultDeclared: true,
            resultDeclarationDate: "2022-06-15",
          },
        }),
      ).overallOutcome,
    ).toBe("CONDITIONAL");
  });
});
