import { describe, expect, it } from "vitest";
import { PRIVACY_CONFIG } from "@/config/privacy";
import { buildPortableUserExport } from "@/lib/account-export";

describe("portable user data export", () => {
  const user = {
    id: "user-1",
    name: "Asha Sharma",
    email: "asha@example.com",
    dateOfBirth: new Date("2000-05-10T00:00:00.000Z"),
    countryCode: "IN",
    preferredLanguage: "en",
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
  };

  const profile = {
    educationLevel: "GRADUATE",
    degree: "B.Tech",
    branch: "Computer Science",
    graduationYear: 2022,
    currentlyEnrolled: false,
    marksType: "CGPA",
    marksValue: { toString: () => "8.45" },
    stateOfDomicile: "IN-MH",
    reservationCategory: "OBC_NCL",
    gender: "FEMALE",
    disabilityStatus: false,
    updatedAt: new Date("2026-02-01T00:00:00.000Z"),
  };

  it("includes profile, consents, and excludes optional fields if consent withdrawn", () => {
    const exportedWithConsent = buildPortableUserExport(user, profile, [
      {
        id: "c1",
        purpose: "PROFILE_BASIC",
        noticeVersion: PRIVACY_CONFIG.noticeVersion,
        granted: true,
        consentedAt: new Date("2026-02-01T00:00:00.000Z"),
        withdrawnAt: null,
      },
      {
        id: "c2",
        purpose: "ELIGIBILITY_OPTIONAL",
        noticeVersion: PRIVACY_CONFIG.noticeVersion,
        granted: true,
        consentedAt: new Date("2026-02-01T00:00:00.000Z"),
        withdrawnAt: null,
      },
    ]);

    expect(exportedWithConsent.profile?.reservationCategory).toBe("OBC_NCL");
    expect(exportedWithConsent.profile?.marksValue).toBe("8.45");
    expect(JSON.stringify(exportedWithConsent)).not.toContain("password");

    const exportedWithdrawn = buildPortableUserExport(user, profile, [
      {
        id: "c2",
        purpose: "ELIGIBILITY_OPTIONAL",
        noticeVersion: PRIVACY_CONFIG.noticeVersion,
        granted: true,
        consentedAt: new Date("2026-02-01T00:00:00.000Z"),
        withdrawnAt: new Date("2026-02-02T00:00:00.000Z"),
      },
    ]);

    expect(exportedWithdrawn.profile?.reservationCategory).toBeNull();
    expect(exportedWithdrawn.profile?.gender).toBeNull();
    expect(exportedWithdrawn.profile?.disabilityStatus).toBeNull();
  });
});
