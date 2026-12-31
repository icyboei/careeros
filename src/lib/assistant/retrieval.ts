import { formatISTDateTime } from "@/lib/dates";
import type { EligibilityEvaluationResult } from "@/lib/eligibility/engine/evaluate";
import {
  classifyOpportunityLifecycle,
  evaluatePublishedOpportunitiesForUser,
} from "@/lib/opportunity-intelligence-view";
import { prisma } from "@/lib/prisma";

export interface AssistantCitation {
  opportunityId: string;
  title: string;
  organisation: string;
  officialUrl: string | null;
  documentVersion: number | null;
  verificationStatus: "VERIFIED" | "CLOSED_HISTORICAL" | "UNAVAILABLE";
  verifiedAtIST: string | null;
  confidenceScore: number | null;
}

export interface AssistantTurn {
  role: "user" | "assistant";
  content: string;
}

export type AssistantIntent =
  | "COMPARE"
  | "ELIGIBILITY"
  | "OPEN_NOW"
  | "UPCOMING"
  | "MISSED_CLOSED"
  | "INTERNATIONAL"
  | "QUALIFICATION"
  | "DETAIL_AGE"
  | "DETAIL_FEE"
  | "DETAIL_DEADLINE"
  | "DETAIL_DOCUMENTS"
  | "DETAIL_SELECTION"
  | "DETAIL_SYLLABUS"
  | "DETAIL_EXPLAIN"
  | "NEXT_STEPS"
  | "GENERAL_SEARCH";

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "what",
  "which",
  "can",
  "are",
  "this",
  "that",
  "from",
  "have",
  "has",
  "about",
  "explain",
  "tell",
  "show",
  "find",
  "help",
  "understand",
  "how",
  "does",
  "need",
  "want",
  "should",
  "into",
  "currently",
  "soon",
  "please",
  "give",
  "compare",
  "between",
  "two",
  "exams",
  "exam",
  "examination",
  "examinations",
  "opportunity",
  "opportunities",
  "apply",
]);

export function tokenizeQuery(text: string): string[] {
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .replace(/[^a-z0-9.\- ]+/g, " ")
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 2 && !STOP_WORDS.has(t)),
    ),
  );
}

export function detectAssistantIntent(message: string): AssistantIntent {
  const q = message.toLowerCase();
  if (/\bcompare\b|\bvs\.?\b|\bversus\b|\bdifference between\b/.test(q)) {
    return "COMPARE";
  }
  if (/\bmissed\b|\bclosed\b|\bexpired\b|\bpast deadline\b/.test(q)) {
    return "MISSED_CLOSED";
  }
  if (/\boutside india\b|\binternational\b|\babroad\b|\bglobal\b|\bforeign\b/.test(q)) {
    return "INTERNATIONAL";
  }
  if (/\bexpected to open\b|\bopen soon\b|\bupcoming\b/.test(q)) {
    return "UPCOMING";
  }
  if (/\baccepting applications\b|\bcurrently open\b|\bopen now\b|\bactive\b/.test(q)) {
    return "OPEN_NOW";
  }
  if (/\bage limit\b|\bmaximum age\b|\bminimum age\b|\bage relaxation\b/.test(q)) {
    return "DETAIL_AGE";
  }
  if (/\bfee\b|\bfees\b|\bcost\b|\bpayment\b/.test(q)) {
    return "DETAIL_FEE";
  }
  if (/\blast date\b|\bdeadline\b|\bclosing date\b/.test(q)) {
    return "DETAIL_DEADLINE";
  }
  if (/\bdocument\b|\bdocuments\b|\bcertificate\b/.test(q)) {
    return "DETAIL_DOCUMENTS";
  }
  if (/\bselection process\b|\bselection procedure\b|\btier\b|\bpattern\b/.test(q)) {
    return "DETAIL_SELECTION";
  }
  if (/\bsyllabus\b|\btopics\b|\bsubjects covered\b/.test(q)) {
    return "DETAIL_SYLLABUS";
  }
  if (/\bexplain\b|\bsimple language\b|\bsummarise\b|\bsummarize\b/.test(q)) {
    return "DETAIL_EXPLAIN";
  }
  if (/\bprepare for next\b|\bnext step\b|\bwhat should i prepare\b/.test(q)) {
    return "NEXT_STEPS";
  }
  if (
    /\beligib|\bqualif|\bcan i apply\b|\bsuitable for me\b|\bmy profile\b|\bmy qualifications\b/.test(
      q,
    )
  ) {
    return "ELIGIBILITY";
  }
  if (
    /\bb\.?tech\b|\bb\.?e\b|\bbachelor|\bgraduate\b|\bpostgraduate\b|\bmba\b|\bm\.?tech\b|\bdiploma\b|\bphd\b|\bstudent\b/.test(
      q,
    )
  ) {
    return "QUALIFICATION";
  }
  return "GENERAL_SEARCH";
}

export async function retrieveGroundedContext(params: {
  message: string;
  history: AssistantTurn[];
  userId?: string | null;
  focusOpportunityId?: string | null;
  now?: Date;
}) {
  const now = params.now ?? new Date();
  const intent = detectAssistantIntent(params.message);
  const currentTokens = tokenizeQuery(params.message);
  const recentContextText = params.history
    .slice(-4)
    .map((h) => h.content)
    .join(" ");
  const historyTokens = tokenizeQuery(recentContextText);

  const testFilter =
    process.env.NODE_ENV === "production" ? { isTestData: false } : {};

  const [opportunities, sourceStats] = await Promise.all([
    prisma.opportunity.findMany({
      where: {
        status: "PUBLISHED",
        ...testFilter,
      },
      include: {
        category: { select: { slug: true, name: true } },
        verifiedByAdmin: { select: { name: true } },
        documentExtractions: {
          orderBy: { createdAt: "desc" },
          take: 1,
          include: {
            sourceDocumentVersion: {
              select: { version: true, verificationStatus: true },
            },
          },
        },
        changeEvents: {
          orderBy: { detectedAt: "desc" },
          take: 3,
        },
        ruleSets: {
          where: { status: "APPROVED" },
          include: {
            criteria: {
              orderBy: { sortOrder: "asc" },
              include: {
                provenances: {
                  take: 1,
                  select: {
                    pageReference: true,
                    sectionReference: true,
                    sourceNote: true,
                  },
                },
              },
            },
          },
          orderBy: { version: "desc" },
          take: 2,
        },
      },
      orderBy: { createdAt: "desc" },
      take: 40,
    }),
    prisma.sourceRegistry.groupBy({
      by: ["reliability"],
      where: { isActive: true },
      _count: { _all: true },
    }),
  ]);

  const userProfile = params.userId
    ? await prisma.userProfile.findUnique({
        where: { userId: params.userId },
        select: {
          educationLevel: true,
          degree: true,
          branch: true,
          graduationYear: true,
          currentlyEnrolled: true,
          nationality: true,
          skills: true,
          preferredCountries: true,
          careerInterests: true,
        },
      })
    : null;

  const eligibilityMap: Map<string, EligibilityEvaluationResult> =
    params.userId && opportunities.length > 0
      ? await evaluatePublishedOpportunitiesForUser(
          params.userId,
          opportunities.map((o) => o.id),
          now,
        )
      : new Map();

  const scored = opportunities.map((opp) => {
    const ext = opp.documentExtractions[0] ?? null;
    const payload = (ext?.extractedPayload ?? {}) as Record<string, unknown>;
    const haystack = [
      opp.title,
      opp.organisation,
      opp.category.name,
      opp.category.slug,
      opp.countryCode,
      opp.description,
      String(payload.educationalQualifications ?? ""),
      String(payload.examinationOrRecruitmentName ?? ""),
      String(payload.syllabusSummary ?? ""),
    ]
      .join(" ")
      .toLowerCase();

    let score = 0;
    if (params.focusOpportunityId && opp.id === params.focusOpportunityId) {
      score += 50;
    }
    for (const tok of currentTokens) {
      if (haystack.includes(tok)) score += 6;
    }
    for (const tok of historyTokens) {
      if (haystack.includes(tok)) score += 1.5;
    }

    const lifecycle = classifyOpportunityLifecycle(
      {
        applicationOpenDate: opp.applicationOpenDate,
        applicationDeadline: opp.applicationDeadline,
        latestExtractionStatus: ext?.status ?? null,
      },
      now,
    );

    if (intent === "OPEN_NOW" && lifecycle === "OPEN") score += 10;
    if (intent === "UPCOMING" && lifecycle === "UPCOMING") score += 10;
    if (
      intent === "MISSED_CLOSED" &&
      (lifecycle === "CLOSED" || lifecycle === "EXPIRED")
    ) {
      score += 10;
    }
    if (intent === "INTERNATIONAL" && opp.countryCode !== "IN") score += 12;

    return { opp, ext, payload, lifecycle, score };
  });

  scored.sort((a, b) => b.score - a.score);

  const selected =
    intent === "INTERNATIONAL"
      ? scored.filter((s) => s.opp.countryCode !== "IN").slice(0, 6)
      : intent === "OPEN_NOW"
        ? scored.filter((s) => s.lifecycle === "OPEN").slice(0, 6)
        : intent === "UPCOMING"
          ? scored.filter((s) => s.lifecycle === "UPCOMING").slice(0, 6)
          : intent === "MISSED_CLOSED"
            ? scored
                .filter(
                  (s) =>
                    s.lifecycle === "CLOSED" || s.lifecycle === "EXPIRED",
                )
                .slice(0, 6)
            : scored.slice(0, 6);

  const citations: AssistantCitation[] = selected.map((s) => ({
    opportunityId: s.opp.id,
    title: s.opp.title,
    organisation: s.opp.organisation,
    officialUrl: s.opp.officialSourceUrl,
    documentVersion: s.ext?.sourceDocumentVersion.version ?? null,
    verificationStatus:
      s.lifecycle === "CLOSED" || s.lifecycle === "EXPIRED"
        ? "CLOSED_HISTORICAL"
        : s.opp.lastVerifiedAt
          ? "VERIFIED"
          : "UNAVAILABLE",
    verifiedAtIST: s.opp.lastVerifiedAt
      ? formatISTDateTime(s.opp.lastVerifiedAt)
      : null,
    confidenceScore: s.ext ? Number(s.ext.confidenceScore) : null,
  }));

  return {
    now,
    intent,
    allPublishedCount: opportunities.length,
    selected,
    citations,
    eligibilityMap,
    userProfile,
    sourceStats,
  };
}
