import { createHmac, randomUUID } from "node:crypto";
import { PRIVACY_CONFIG, type ConsentPurpose } from "@/config/privacy";
import { prisma } from "@/lib/prisma";

function getDeletionHmacSecret(): string {
  const secret = process.env.DELETION_LOG_HMAC_SECRET;
  if (secret && secret.length >= 32) {
    return secret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "DELETION_LOG_HMAC_SECRET must be set (at least 32 characters) in production.",
    );
  }
  return (
    process.env.BETTER_AUTH_SECRET ||
    "dev-only-deletion-hmac-secret-32-chars-minimum"
  );
}

/**
 * Computes a non-reversible keyed HMAC-SHA256 digest of a userId for deletion auditability.
 */
export function computeDeletionUserHmac(userId: string): string {
  return createHmac("sha256", getDeletionHmacSecret())
    .update(userId)
    .digest("hex");
}

/**
 * Computes the retention expiry timestamp for a deletion log entry.
 */
export function computeDeletionRetainUntil(
  deletedAt: Date = new Date(),
): Date {
  return new Date(
    deletedAt.getTime() +
      PRIVACY_CONFIG.deletionLogRetentionDays * 24 * 60 * 60 * 1000,
  );
}

export interface ConsentRecordLike {
  purpose: ConsentPurpose;
  noticeVersion: string;
  granted: boolean;
  consentedAt: Date;
  withdrawnAt: Date | null;
}

/**
 * Returns true if the latest consent record for the given purpose is actively granted
 * for the required privacy notice version and has not been withdrawn.
 */
export function hasActiveConsent(
  records: readonly ConsentRecordLike[],
  purpose: ConsentPurpose,
  noticeVersion: string = PRIVACY_CONFIG.noticeVersion,
): boolean {
  const matching = records
    .filter((r) => r.purpose === purpose)
    .sort((a, b) => b.consentedAt.getTime() - a.consentedAt.getTime());

  const latest = matching[0];
  if (!latest) {
    return false;
  }

  return (
    latest.granted &&
    latest.withdrawnAt === null &&
    latest.noticeVersion === noticeVersion
  );
}

/**
 * Atomic PostgreSQL-backed fixed-window rate limiter using ON CONFLICT DO UPDATE.
 * Safe under concurrent requests.
 */
export async function checkAndConsumeRateLimit(
  key: string,
  windowSeconds: number,
  maxRequests: number,
  nowMs: number = Date.now(),
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const windowMs = BigInt(windowSeconds * 1000);
  const nowBigInt = BigInt(nowMs);
  const newId = randomUUID();

  const rows = await prisma.$queryRaw<
    Array<{ count: number; lastRequest: bigint }>
  >`
    INSERT INTO "rateLimit" ("id", "key", "count", "lastRequest")
    VALUES (${newId}, ${key}, 1, ${nowBigInt})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE
        WHEN (${nowBigInt} - "rateLimit"."lastRequest") >= ${windowMs} THEN 1
        ELSE "rateLimit"."count" + 1
      END,
      "lastRequest" = CASE
        WHEN (${nowBigInt} - "rateLimit"."lastRequest") >= ${windowMs} THEN ${nowBigInt}
        ELSE "rateLimit"."lastRequest"
      END
    RETURNING "count", "lastRequest"
  `;

  const row = rows[0];
  if (!row) {
    return { allowed: false, retryAfterSeconds: windowSeconds };
  }

  if (row.count > maxRequests) {
    const elapsedMs = Number(nowBigInt - row.lastRequest);
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((windowSeconds * 1000 - elapsedMs) / 1000),
    );
    return { allowed: false, retryAfterSeconds };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

export const RECENT_REAUTH_WINDOW_MS = 5 * 60 * 1000;

export function isSessionRecentlyAuthenticated(
  sessionCreatedAt: Date | string,
  nowMs: number = Date.now(),
): boolean {
  const createdMs = new Date(sessionCreatedAt).getTime();
  if (Number.isNaN(createdMs)) {
    return false;
  }
  return nowMs - createdMs <= RECENT_REAUTH_WINDOW_MS;
}

/**
 * Deletes expired PrivacyDeletionLog records past their retainUntil timestamp.
 */
export async function purgeExpiredDeletionLogs(
  now: Date = new Date(),
): Promise<number> {
  const result = await prisma.privacyDeletionLog.deleteMany({
    where: {
      retainUntil: {
        lt: now,
      },
    },
  });
  return result.count;
}
