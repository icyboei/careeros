export const PRIVACY_CONFIG = {
  noticeVersion: "2026-12-v1",
  deletionLogRetentionDays: 365,
  exportRateLimitWindowSeconds: 60,
  exportRateLimitMaxRequests: 5,
} as const;

export const CONSENT_PURPOSES = [
  "PROFILE_BASIC",
  "ELIGIBILITY_OPTIONAL",
  "PERSONALIZATION_FUTURE",
  "MARKETING_COMMUNICATIONS",
] as const;

export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number];
