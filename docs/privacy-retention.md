# Privacy & Deletion-Record Retention Policy

## Data Minimization
- Only the fields required for authentication and Section 6 profile/eligibility evaluation are collected.
- No identity numbers (such as Aadhaar or PAN) or uploaded documents are collected or stored.
- Optional eligibility fields (reservation category, gender, disability status) are strictly optional and stored as `NULL` unless explicitly provided with active `ELIGIBILITY_OPTIONAL` consent.

## Consent Separation & Withdrawal
- Consent is tracked per purpose (`PROFILE_BASIC`, `ELIGIBILITY_OPTIONAL`, `PERSONALIZATION_FUTURE`, `MARKETING_COMMUNICATIONS`) with `noticeVersion`, `granted`, `consentedAt`, and `withdrawnAt`.
- Withdrawing `ELIGIBILITY_OPTIONAL` immediately stops future processing of optional eligibility fields.

## Account Deletion & Auditability
- Self-service account deletion requires typed `"DELETE"` confirmation and current password re-authentication (or recent session verification for non-password accounts).
- Deletion executes inside a single PostgreSQL transaction:
  1. All `User`, `UserProfile`, `ConsentRecord`, `Session`, and `Account` records are deleted via cascading constraints.
  2. A non-PII `PrivacyDeletionLog` record is written containing a keyed HMAC-SHA256 digest of the deleted `userId` (`DELETION_LOG_HMAC_SECRET`), `deletedRole`, `deletedAt`, and `retainUntil`.
- **Retention Period:** `PrivacyDeletionLog` entries are retained for **365 days** (`PRIVACY_CONFIG.deletionLogRetentionDays`) for compliance auditability and then purged via `npm run privacy:purge-logs` (`purgeExpiredDeletionLogs()`). They contain zero personal information.
