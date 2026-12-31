import { NextResponse } from "next/server";
import { z } from "zod";
import { PRIVACY_CONFIG } from "@/config/privacy";
import { getServerSession } from "@/lib/auth-guards";
import { resolveAdapter } from "@/lib/eligibility/adapters/registry";
import { evaluateEligibility } from "@/lib/eligibility/engine/evaluate";
import { getActiveRuleSetsForOpportunity } from "@/lib/eligibility/queries";
import { checkAndConsumeRateLimit, hasActiveConsent } from "@/lib/privacy";
import { prisma } from "@/lib/prisma";

const evaluateRequestSchema = z.object({
  scopeCode: z.string().trim().min(1).default("DEFAULT"),
  sessionInputs: z.record(z.string(), z.unknown()).default({}),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json(
      { error: "Sign in to check your eligibility." },
      { status: 401 },
    );
  }

  const rateLimit = await checkAndConsumeRateLimit(
    `evaluate:${session.user.id}`,
    60,
    20,
  );
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many eligibility checks. Please wait a moment." },
      {
        status: 429,
        headers: {
          "Retry-After": String(rateLimit.retryAfterSeconds),
          "Cache-Control": "no-store",
        },
      },
    );
  }

  const { id: opportunityId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = evaluateRequestSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid evaluation request." },
      { status: 400 },
    );
  }

  const opportunity = await prisma.opportunity.findFirst({
    where: {
      id: opportunityId,
      status: "PUBLISHED",
      ...(process.env.NODE_ENV === "production" ? { isTestData: false } : {}),
    },
    select: { id: true },
  });
  if (!opportunity) {
    return NextResponse.json(
      { error: "Published opportunity not found." },
      { status: 404 },
    );
  }

  const now = new Date();
  const activeRuleSets = await getActiveRuleSetsForOpportunity(
    opportunityId,
    now,
  );
  const ruleSet =
    activeRuleSets.find((r) => r.scopeCode === parsed.data.scopeCode) ?? null;

  if (!ruleSet) {
    return NextResponse.json(
      {
        overallOutcome: "UNVERIFIED",
        applicationWindowStatus: "NOT_STATED",
        summaryReason: "Eligibility check not available.",
        criterionOutcomes: [],
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }

  const [user, profile, consents] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: { dateOfBirth: true, countryCode: true },
    }),
    prisma.userProfile.findUnique({
      where: { userId: session.user.id },
    }),
    prisma.consentRecord.findMany({
      where: { userId: session.user.id },
      orderBy: { consentedAt: "desc" },
    }),
  ]);

  const optionalConsentActive = hasActiveConsent(
    consents,
    "ELIGIBILITY_OPTIONAL",
    PRIVACY_CONFIG.noticeVersion,
  );

  const adapter =
    resolveAdapter(ruleSet.adapterId, ruleSet.adapterVersion) ?? undefined;

  const result = evaluateEligibility(
    ruleSet,
    {
      user: user
        ? { dateOfBirth: user.dateOfBirth, countryCode: user.countryCode }
        : null,
      profile: profile
        ? {
            educationLevel: profile.educationLevel,
            degree: profile.degree,
            branch: profile.branch,
            graduationYear: profile.graduationYear,
            currentlyEnrolled: profile.currentlyEnrolled,
            marksType: profile.marksType,
            marksValue: profile.marksValue.toString(),
            stateOfDomicile: profile.stateOfDomicile,
            reservationCategory: profile.reservationCategory,
            gender: profile.gender,
            disabilityStatus: profile.disabilityStatus,
            updatedAt: profile.updatedAt,
          }
        : null,
      optionalEligibilityConsentActive: optionalConsentActive,
      sessionInputs: parsed.data.sessionInputs,
      evaluationDate: now,
    },
    adapter,
  );

  // Persist reproducible non-PII evaluation snapshot
  await prisma.eligibilityEvaluation.create({
    data: {
      userId: session.user.id,
      opportunityId,
      ruleSetId: ruleSet.id,
      ruleSetVersion: ruleSet.version,
      cycleLabel: ruleSet.cycleLabel,
      scopeCode: ruleSet.scopeCode,
      scopeName: ruleSet.scopeName,
      engineVersion: result.engineVersion,
      adapterId: ruleSet.adapterId,
      adapterVersion: ruleSet.adapterVersion,
      sourceSnapshot: JSON.parse(JSON.stringify(ruleSet.sources)),
      criteriaSnapshot: JSON.parse(JSON.stringify(ruleSet.criteria)),
      profileUpdatedAt: profile?.updatedAt ?? null,
      overallOutcome: result.overallOutcome,
      applicationWindowStatus: result.applicationWindowStatus,
      criterionOutcomes: JSON.parse(JSON.stringify(result.criterionOutcomes)),
      evaluatedAt: now,
    },
  });

  return NextResponse.json(result, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
