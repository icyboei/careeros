import { describe, expect, it } from "vitest";
import {
  applyOptionalEligibilityConsent,
  profileInputSchema,
} from "@/lib/profile";

describe("profile validation & optional eligibility consent", () => {
  const validBase = {
    name: "Asha Sharma",
    dateOfBirth: "2000-05-10",
    educationLevel: "GRADUATE" as const,
    degree: "B.Tech",
    branch: "Computer Science",
    graduationYear: 2022,
    currentlyEnrolled: false,
    marksType: "CGPA" as const,
    marksValue: 8.45,
    stateOfDomicile: "IN-MH",
    reservationCategory: "OBC_NCL" as const,
    gender: "FEMALE" as const,
    disabilityStatus: false,
  };

  it("accepts valid profile input with standardized state code and decimal marks", () => {
    const parsed = profileInputSchema.safeParse(validBase);
    expect(parsed.success).toBe(true);
  });

  it("rejects under-18 date of birth, invalid state code, and out-of-range marks", () => {
    expect(
      profileInputSchema.safeParse({ ...validBase, dateOfBirth: "2012-01-01" })
        .success,
    ).toBe(false);
    expect(
      profileInputSchema.safeParse({ ...validBase, stateOfDomicile: "XX" })
        .success,
    ).toBe(false);
    expect(
      profileInputSchema.safeParse({
        ...validBase,
        marksType: "CGPA",
        marksValue: 11,
      }).success,
    ).toBe(false);
    expect(
      profileInputSchema.safeParse({
        ...validBase,
        marksType: "PERCENTAGE",
        marksValue: 101,
      }).success,
    ).toBe(false);
  });

  it("strips optional eligibility fields when ELIGIBILITY_OPTIONAL consent is not active", () => {
    const stripped = applyOptionalEligibilityConsent(
      {
        reservationCategory: "OBC_NCL",
        gender: "FEMALE",
        disabilityStatus: false,
      },
      false,
    );
    expect(stripped).toEqual({
      reservationCategory: null,
      gender: null,
      disabilityStatus: null,
    });
  });
});
