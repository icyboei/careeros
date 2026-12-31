import { describe, expect, it } from "vitest";
import {
  canPublishOpportunity,
  hasMaterialChanges,
  opportunityInputSchema,
} from "@/lib/opportunities";

describe("opportunity validation and publishing rules", () => {
  it("requires official source URL and current verification to publish", () => {
    expect(
      canPublishOpportunity({
        status: "DRAFT",
        officialSourceUrl: null,
        verifiedByAdminId: "admin-1",
        lastVerifiedAt: new Date(),
      }),
    ).toEqual({
      ok: false,
      reason: "An official source URL is required before publishing.",
    });

    expect(
      canPublishOpportunity({
        status: "DRAFT",
        officialSourceUrl: "https://ssc.gov.in",
        verifiedByAdminId: null,
        lastVerifiedAt: null,
      }),
    ).toEqual({
      ok: false,
      reason:
        "Mark this opportunity as verified against the official source before publishing.",
    });

    expect(
      canPublishOpportunity({
        status: "ARCHIVED",
        officialSourceUrl: "https://ssc.gov.in",
        verifiedByAdminId: "admin-1",
        lastVerifiedAt: new Date(),
      }),
    ).toEqual({
      ok: false,
      reason: "Restore an archived opportunity to draft before publishing.",
    });

    expect(
      canPublishOpportunity({
        status: "DRAFT",
        officialSourceUrl: "https://ssc.gov.in",
        verifiedByAdminId: "admin-1",
        lastVerifiedAt: new Date(),
      }),
    ).toEqual({ ok: true });
  });

  it("detects material changes to invalidate verification", () => {
    const base = {
      title: "Sample Exam",
      organisation: "UPSC",
      countryCode: "IN",
      categoryId: "cat_gov_exams",
      description: "Official examination details.",
      officialSourceUrl: "https://upsc.gov.in",
      applicationOpenDate: new Date("2026-05-01T04:30:00.000Z"),
      applicationDeadline: new Date("2026-05-20T12:30:00.000Z"),
      fee: "₹100",
    };

    expect(hasMaterialChanges(base, { ...base })).toBe(false);
    expect(hasMaterialChanges(base, { ...base, fee: "₹200" })).toBe(true);
    expect(
      hasMaterialChanges(base, {
        ...base,
        applicationDeadline: new Date("2026-05-21T12:30:00.000Z"),
      }),
    ).toBe(true);
  });

  it("rejects deadlines earlier than open date and invalid URLs", () => {
    const badDateOrder = opportunityInputSchema.safeParse({
      title: "Valid Title",
      organisation: "UPSC",
      countryCode: "IN",
      categoryId: "cat_gov_exams",
      description: "Detailed description of the opportunity.",
      officialSourceUrl: "https://upsc.gov.in",
      applicationOpenDate: new Date("2026-06-10T00:00:00.000Z"),
      applicationDeadline: new Date("2026-06-01T00:00:00.000Z"),
      fee: null,
    });
    expect(badDateOrder.success).toBe(false);

    const badUrl = opportunityInputSchema.safeParse({
      title: "Valid Title",
      organisation: "UPSC",
      countryCode: "IN",
      categoryId: "cat_gov_exams",
      description: "Detailed description of the opportunity.",
      officialSourceUrl: "javascript:alert(1)",
      applicationOpenDate: null,
      applicationDeadline: null,
      fee: null,
    });
    expect(badUrl.success).toBe(false);
  });
});
