import { PRIVACY_CONFIG } from "@/config/privacy";
import { resolveAdapter } from "@/lib/eligibility/adapters/registry";
import {
  evaluateEligibility,
  type EligibilityEvaluationResult,
} from "@/lib/eligibility/engine/evaluate";
import type { RuleSetEvaluationInput } from "@/lib/eligibility/engine/evaluate";
import { hasActiveConsent } from "@/lib/privacy";
import { prisma } from "@/lib/prisma";

export type OpportunityLifecycleBadge =
  | "OPEN"
  | "UPCOMING"
  | "CLOSED"
  | "EXPIRED"
  | "UPDATED"
  | "WITHDRAWN"
  | "NOT_STATED";

export type AgentOperationalState =
  | "OPERATIONAL"
  | "RUNNING"
  | "DEGRADED"
  | "IDLE";

export function classifyOpportunityLifecycle(
  input: {
    applicationOpenDate: Date | null;
    applicationDeadline: Date | null;
    latestExtractionStatus: string | null;
  },
  now: Date = new Date(),
): OpportunityLifecycleBadge {
  if (input.latestExtractionStatus === "WITHDRAWN") {
    return "WITHDRAWN";
  }
  if (input.applicationDeadline) {
    if (now.getTime() > input.applicationDeadline.getTime()) {
      return input.latestExtractionStatus === "EXPIRED"
        ? "EXPIRED"
        : "CLOSED";
    }
  }
  if (input.latestExtractionStatus === "EXPIRED") {
    return "EXPIRED";
  }
  if (
    input.applicationOpenDate &&
    now.getTime() < input.applicationOpenDate.getTime()
  ) {
    return "UPCOMING";
  }
  if (input.latestExtractionStatus === "UPDATED") {
    return "UPDATED";
  }
  if (!input.applicationDeadline) {
    // Require positive deadline evidence before marking any opportunity as OPEN
    return "NOT_STATED";
  }
  return "OPEN";
}

export function deriveAgentOperationalState(
  input: {
    activeSourcesCount: number;
    latestRunStatus: string | null;
    latestRunAt: Date | null;
  },
  now: Date = new Date(),
): AgentOperationalState {
  if (input.latestRunStatus === "RUNNING") {
    return "RUNNING";
  }
  if (input.activeSourcesCount === 0 || !input.latestRunAt) {
    return "IDLE";
  }
  if (input.latestRunStatus === "FAILED") {
    return "DEGRADED";
  }
  const ageHours = (now.getTime() - input.latestRunAt.getTime()) / 3_600_000;
  if (ageHours <= 24) {
    return "OPERATIONAL";
  }
  return "IDLE";
}

export function mapOutcomeToDisplayLabel(
  result: Pick<
    EligibilityEvaluationResult,
    "overallOutcome" | "criterionOutcomes"
  >,
):
  | "Eligible"
  | "Not eligible"
  | "Potentially eligible"
  | "Insufficient information"
  | "Eligibility requires manual confirmation" {
  switch (result.overallOutcome) {
    case "ELIGIBLE":
      return "Eligible";
    case "NOT_ELIGIBLE":
      return "Not eligible";
    case "CONDITIONAL": {
      const hasMissing = result.criterionOutcomes.some(
        (c) => c.status === "UNKNOWN" && c.missingPrompts.length > 0,
      );
      return hasMissing ? "Insufficient information" : "Potentially eligible";
    }
    case "UNVERIFIED":
    default:
      return "Eligibility requires manual confirmation";
  }
}

export async function getIntelligenceOverviewData(now: Date = new Date()) {
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const sevenDaysAhead = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  const [
    activeSourcesCount,
    totalSourcesCount,
    newlyDiscoveredCount,
    upcomingDeadlinesCount,
    recentRuns,
    recentChecks,
    recentChangeEvents,
  ] = await Promise.all([
    prisma.sourceRegistry.count({ where: { isActive: true } }),
    prisma.sourceRegistry.count(),
    prisma.opportunity.count({
      where: {
        status: "PUBLISHED",
        createdAt: { gte: sevenDaysAgo },
        ...(process.env.NODE_ENV === "production"
          ? { isTestData: false }
          : {}),
      },
    }),
    prisma.opportunity.count({
      where: {
        status: "PUBLISHED",
        applicationDeadline: {
          gte: now,
          lte: sevenDaysAhead,
        },
        ...(process.env.NODE_ENV === "production"
          ? { isTestData: false }
          : {}),
      },
    }),
    prisma.agentExecutionLog.findMany({
      orderBy: { startedAt: "desc" },
      take: 6,
    }),
    prisma.sourceCheckLog.findMany({
      include: {
        sourceRegistry: {
          select: { name: true, officialUrl: true },
        },
      },
      orderBy: { checkedAt: "desc" },
      take: 6,
    }),
    prisma.opportunityChangeEvent.findMany({
      include: {
        opportunity: {
          select: { id: true, title: true, status: true },
        },
      },
      orderBy: { detectedAt: "desc" },
      take: 8,
    }),
  ]);

  const latestRun = recentRuns[0] ?? null;
  const latestRunAt = latestRun?.finishedAt ?? latestRun?.startedAt ?? null;
  const agentState = deriveAgentOperationalState(
    {
      activeSourcesCount,
      latestRunStatus: latestRun?.status ?? null,
      latestRunAt,
    },
    now,
  );

  return {
    agentState,
    activeSourcesCount,
    totalSourcesCount,
    newlyDiscoveredCount,
    upcomingDeadlinesCount,
    lastSyncAt: latestRunAt,
    recentRuns,
    recentChecks,
    recentChangeEvents,
  };
}

export async function evaluatePublishedOpportunitiesForUser(
  userId: string,
  opportunityIds: readonly string[],
  now: Date = new Date(),
): Promise<Map<string, EligibilityEvaluationResult>> {
  const results = new Map<string, EligibilityEvaluationResult>();
  if (opportunityIds.length === 0) {
    return results;
  }

  const [user, profile, consents, ruleSets] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { dateOfBirth: true, countryCode: true },
    }),
    prisma.userProfile.findUnique({
      where: { userId },
    }),
    prisma.consentRecord.findMany({
      where: { userId },
      orderBy: { consentedAt: "desc" },
    }),
    prisma.eligibilityRuleSet.findMany({
      where: {
        opportunityId: { in: [...opportunityIds] },
        status: "APPROVED",
        effectiveFrom: { lte: now },
        OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }],
      },
      include: {
        sources: {
          include: {
            sourceDocumentVersion: { include: { sourceDocument: true } },
          },
          orderBy: { precedenceOrder: "asc" },
        },
        criteria: {
          include: {
            provenances: {
              include: {
                sourceDocumentVersion: { include: { sourceDocument: true } },
              },
            },
          },
          orderBy: { sortOrder: "asc" },
        },
      },
      orderBy: { version: "desc" },
    }),
  ]);

  if (!user) return results;

  const optionalConsentActive = hasActiveConsent(
    consents,
    "ELIGIBILITY_OPTIONAL",
    PRIVACY_CONFIG.noticeVersion,
  );

  const ruleSetByOpp = new Map<string, RuleSetEvaluationInput>();
  for (const rs of ruleSets) {
    if (ruleSetByOpp.has(rs.opportunityId)) continue;
    ruleSetByOpp.set(rs.opportunityId, {
      id: rs.id,
      version: rs.version,
      status: rs.status,
      cycleLabel: rs.cycleLabel,
      scopeCode: rs.scopeCode,
      scopeName: rs.scopeName,
      adapterId: rs.adapterId,
      adapterVersion: rs.adapterVersion,
      applicationOpenAt: rs.applicationOpenAt,
      applicationOpenPrecision: rs.applicationOpenPrecision,
      applicationCloseAt: rs.applicationCloseAt,
      applicationClosePrecision: rs.applicationClosePrecision,
      sources: rs.sources.map((s) => ({
        sourceDocumentId: s.sourceDocumentVersion.sourceDocumentId,
        sourceDocumentVersionId: s.sourceDocumentVersionId,
        role: s.role,
        verificationStatus: s.sourceDocumentVersion.verificationStatus,
        contentHash: s.sourceDocumentVersion.contentHash,
        version: s.sourceDocumentVersion.version,
      })),
      criteria: rs.criteria.map((c) => ({
        id: c.id,
        type: c.type,
        label: c.label,
        mandatory: c.mandatory,
        sortOrder: c.sortOrder,
        config: c.config,
        provenances: c.provenances.map((p) => ({
          sourceDocumentId: p.sourceDocumentVersion.sourceDocumentId,
          sourceDocumentVersionId: p.sourceDocumentVersionId,
          documentTitle: p.sourceDocumentVersion.sourceDocument.title,
          documentVersion: p.sourceDocumentVersion.version,
          contentHash: p.sourceDocumentVersion.contentHash,
          verificationStatus: p.sourceDocumentVersion.verificationStatus,
          pageReference: p.pageReference,
          sectionReference: p.sectionReference,
          tableReference: p.tableReference,
          sourceNote: p.sourceNote,
        })),
      })),
    });
  }

  for (const oppId of opportunityIds) {
    const rs = ruleSetByOpp.get(oppId) ?? null;
    if (!rs) continue;
    const adapter =
      resolveAdapter(rs.adapterId, rs.adapterVersion) ?? undefined;
    const evalResult = evaluateEligibility(
      rs,
      {
        user: { dateOfBirth: user.dateOfBirth, countryCode: user.countryCode },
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
        sessionInputs: {
          experienceMonths: profile?.workExperienceMonths ?? undefined,
          skills:
            profile?.skills && profile.skills.length > 0
              ? profile.skills
              : undefined,
        },
        evaluationDate: now,
      },
      adapter,
    );
    results.set(oppId, evalResult);
  }

  return results;
}
