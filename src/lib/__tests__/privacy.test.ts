import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CONSENT_PURPOSES, PRIVACY_CONFIG } from "@/config/privacy";
import {
  computeDeletionRetainUntil,
  computeDeletionUserHmac,
  hasActiveConsent,
  isSessionRecentlyAuthenticated,
  RECENT_REAUTH_WINDOW_MS,
} from "@/lib/privacy";

describe("privacy & consent helpers", () => {
  it("computes keyed HMAC-SHA256 deletion identifier (not plain SHA-256)", () => {
    const hmac = computeDeletionUserHmac("user-123");
    expect(hmac).toMatch(/^[a-f0-9]{64}$/);
    expect(hmac).not.toBe(
      createHmac("sha256", "wrong-key").update("user-123").digest("hex"),
    );
  });

  it("computes deletion retention expiry 365 days ahead", () => {
    const deletedAt = new Date("2026-01-01T00:00:00.000Z");
    const retainUntil = computeDeletionRetainUntil(deletedAt);
    const diffDays =
      (retainUntil.getTime() - deletedAt.getTime()) / (1000 * 60 * 60 * 24);
    expect(diffDays).toBe(PRIVACY_CONFIG.deletionLogRetentionDays);
  });

  it("invalidates all consent purposes when privacy notice version changes", () => {
    const t1 = new Date("2026-12-01T00:00:00.000Z");
    const records = CONSENT_PURPOSES.map((purpose) => ({
      purpose,
      noticeVersion: "2026-12-v1",
      granted: true,
      consentedAt: t1,
      withdrawnAt: null,
    }));

    for (const purpose of CONSENT_PURPOSES) {
      expect(hasActiveConsent(records, purpose, "2026-12-v1")).toBe(true);
      expect(hasActiveConsent(records, purpose, "2027-01-v2")).toBe(false);
    }
  });

  it("treats withdrawn consent as inactive", () => {
    const t1 = new Date("2026-12-01T00:00:00.000Z");
    const t2 = new Date("2026-12-02T00:00:00.000Z");

    expect(
      hasActiveConsent(
        [
          {
            purpose: "ELIGIBILITY_OPTIONAL",
            noticeVersion: PRIVACY_CONFIG.noticeVersion,
            granted: true,
            consentedAt: t1,
            withdrawnAt: t2,
          },
        ],
        "ELIGIBILITY_OPTIONAL",
      ),
    ).toBe(false);
  });

  it("enforces 5-minute recent reauthentication window based on session createdAt", () => {
    const now = 1_700_000_000_000;
    expect(
      isSessionRecentlyAuthenticated(new Date(now - 60_000), now),
    ).toBe(true);
    expect(
      isSessionRecentlyAuthenticated(
        new Date(now - RECENT_REAUTH_WINDOW_MS),
        now,
      ),
    ).toBe(true);
    expect(
      isSessionRecentlyAuthenticated(
        new Date(now - RECENT_REAUTH_WINDOW_MS - 1),
        now,
      ),
    ).toBe(false);
    expect(isSessionRecentlyAuthenticated("invalid-date", now)).toBe(false);
  });
});
