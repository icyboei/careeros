import { NextResponse } from "next/server";
import { PRIVACY_CONFIG } from "@/config/privacy";
import { buildPortableUserExport } from "@/lib/account-export";
import { getServerSession } from "@/lib/auth-guards";
import { checkAndConsumeRateLimit } from "@/lib/privacy";
import { prisma } from "@/lib/prisma";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  Pragma: "no-cache",
} as const;

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  const rateLimit = await checkAndConsumeRateLimit(
    `export:${session.user.id}`,
    PRIVACY_CONFIG.exportRateLimitWindowSeconds,
    PRIVACY_CONFIG.exportRateLimitMaxRequests,
  );

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many export requests. Please wait before trying again." },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          "Retry-After": String(rateLimit.retryAfterSeconds),
        },
      },
    );
  }

  const [user, profile, consents, evaluations, savedOpportunities] =
    await Promise.all([
      prisma.user.findUnique({
        where: { id: session.user.id },
        select: {
          id: true,
          name: true,
          email: true,
          dateOfBirth: true,
          countryCode: true,
          preferredLanguage: true,
          createdAt: true,
        },
      }),
      prisma.userProfile.findUnique({
        where: { userId: session.user.id },
      }),
      prisma.consentRecord.findMany({
        where: { userId: session.user.id },
        orderBy: { consentedAt: "desc" },
      }),
      prisma.eligibilityEvaluation.findMany({
        where: { userId: session.user.id },
        select: {
          id: true,
          opportunityId: true,
          ruleSetId: true,
          ruleSetVersion: true,
          cycleLabel: true,
          scopeCode: true,
          scopeName: true,
          overallOutcome: true,
          applicationWindowStatus: true,
          evaluatedAt: true,
        },
        orderBy: { evaluatedAt: "desc" },
      }),
      prisma.savedOpportunity.findMany({
        where: { userId: session.user.id },
        select: {
          id: true,
          opportunityId: true,
          progressStatus: true,
          personalNotes: true,
          savedAt: true,
        },
        orderBy: { savedAt: "desc" },
      }),
    ]);

  if (!user) {
    return NextResponse.json(
      { error: "Account not found." },
      { status: 404, headers: NO_STORE_HEADERS },
    );
  }

  const payload = buildPortableUserExport(
    user,
    profile,
    consents,
    new Date(),
    evaluations,
    savedOpportunities,
  );

  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      ...NO_STORE_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="careeros-data-export.json"',
    },
  });
}
