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
  evidenceSnippets?: string[];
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
  "age",
  "limit",
  "limits",
  "fee",
  "fees",
  "last",
  "date",
  "deadline",
  "eligibility",
  "eligible",
  "syllabus",
  "selection",
  "process",
  "documents",
]);

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasWordMatch(haystack: string, token: string): boolean {
  return new RegExp(`\\b${escapeRegExp(token)}\\b`, "i").test(haystack);
}

const ACRONYM_EXPANSIONS: Record<string, string[]> = {
  cgl: ["combined graduate level", "ssc"],
  ssc: ["staff selection commission", "combined graduate level"],
  cse: ["civil services"],
  sih: ["smart india hackathon"],
  mext: ["japanese government", "jasso"],
  ibps: ["banking personnel selection"],
  who: ["world health organization"],
};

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

const COUNTRY_MENTIONS: ReadonlyArray<[RegExp, string]> = [
  [/\bindia\b|\bindian\b/i, "IN"],
  [/\bgermany\b|\bgerman\b|\bdaad\b/i, "DE"],
  [/\bunited kingdom\b|\buk\b|\bbritish\b|\bchevening\b/i, "GB"],
  [/\bunited states\b|\busa\b|\bu\.s\.\b|\bamerican\b|\bfulbright\b/i, "US"],
  [/\beurope\b|\beuropean\b|\beu\b|\berasmus\b/i, "EU"],
  [/\bcanada\b|\bcanadian\b/i, "CA"],
  [/\baustralia\b|\baustralian\b/i, "AU"],
  [/\bjapan\b|\bjapanese\b|\bmext\b/i, "JP"],
];

export function detectMentionedCountryCodes(text: string): string[] {
  const matched: string[] = [];
  for (const [re, code] of COUNTRY_MENTIONS) {
    if (re.test(text) && !matched.includes(code)) matched.push(code);
  }
  return matched;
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
  const mentionedCountries = detectMentionedCountryCodes(params.message);
  const isFollowUpPronoun =
    /\b(it|its|that|this one|this exam|this scholarship|this programme|this program|there|same)\b/i.test(
      params.message,
    );
  const lastAssistantText =
    [...params.history].reverse().find((h) => h.role === "assistant")
      ?.content ?? "";
  const recentContextText = params.history
    .slice(-4)
    .map((h) => h.content)
    .join(" ");
  const historyTokens = tokenizeQuery(recentContextText);
  const lastAssistantTokens = tokenizeQuery(lastAssistantText);

  const testFilter =
    process.env.NODE_ENV === "production" ? { isTestData: false } : {};

  const [opportunities, draftCountsByCountry, sourceStats] = await Promise.all([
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
      take: 60,
    }),
    prisma.opportunity.groupBy({
      by: ["countryCode"],
      where: { status: "DRAFT" },
      _count: { _all: true },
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
    const titleAndOrg = `${opp.title} ${opp.organisation}`.toLowerCase();
    for (const tok of currentTokens) {
      const expansions = ACRONYM_EXPANSIONS[tok] ?? [];
      if (
        hasWordMatch(titleAndOrg, tok) ||
        expansions.some((phrase) => titleAndOrg.includes(phrase))
      ) {
        score += 12;
      } else if (
        hasWordMatch(haystack, tok) ||
        expansions.some((phrase) => haystack.includes(phrase))
      ) {
        score += 5;
      }
    }
    if (intent !== "COMPARE" && mentionedCountries.includes(opp.countryCode)) {
      score += 14;
    }
    if (isFollowUpPronoun) {
      for (const tok of lastAssistantTokens) {
        if (opp.title.toLowerCase().includes(tok)) score += 7;
      }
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

  let selected =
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
            : mentionedCountries.length > 0 && intent !== "COMPARE"
              ? scored
                  .filter((s) =>
                    mentionedCountries.includes(s.opp.countryCode),
                  )
                  .slice(0, 6)
              : scored.slice(0, 6);

  // For COMPARE queries, match each side of "and"/"vs"/"versus" separately
  if (intent === "COMPARE") {
    const splitMatch = params.message
      .replace(/\bcompare\b/i, "")
      .split(/\b(?:and|vs\.?|versus|with)\b/i)
      .map((s) => tokenizeQuery(s))
      .filter((t) => t.length > 0);
    if (splitMatch.length >= 2) {
      const scoreSide = (tokens: string[], excludeId?: string) => {
        let best: (typeof scored)[number] | null = null;
        let bestScore = -1;
        for (const item of scored) {
          if (excludeId && item.opp.id === excludeId) continue;
          const h = `${item.opp.title} ${item.opp.organisation} ${item.opp.description}`.toLowerCase();
          const s = tokens.reduce(
            (acc, t) =>
              acc +
              (item.opp.title.toLowerCase().includes(t)
                ? 10
                : h.includes(t)
                  ? 5
                  : 0),
            0,
          );
          if (s > bestScore) {
            bestScore = s;
            best = item;
          }
        }
        return bestScore > 0 ? best : null;
      };
      const left = scoreSide(splitMatch[0]!);
      const right = scoreSide(splitMatch[1]!, left?.opp.id);
      if (left && right) {
        selected = [left, right];
      } else {
        const positive = scored.filter((s) => s.score > 0);
        selected = (positive.length >= 2 ? positive : scored).slice(0, 2);
      }
    } else {
      const positive = scored.filter((s) => s.score > 0);
      selected = (positive.length >= 2 ? positive : scored).slice(0, 2);
    }
  }

  const citations: AssistantCitation[] = selected.map((s) => {
    const fieldProvs = (s.payload.fieldProvenances ?? {}) as Record<
      string,
      string
    >;
    const provSnippets = Object.entries(fieldProvs)
      .filter(([, v]) => typeof v === "string" && v.trim().length > 4)
      .slice(0, 2)
      .map(([k, v]) => `${k}: "${v.slice(0, 120)}"`);
    const ruleProv = s.opp.ruleSets
      .flatMap((rs) => rs.criteria)
      .flatMap((c) => c.provenances)
      .slice(0, 1)
      .map(
        (p) =>
          `${p.sectionReference}${p.pageReference ? ` (p. ${p.pageReference})` : ""}: ${p.sourceNote}`,
      );
    return {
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
      evidenceSnippets: [...provSnippets, ...ruleProv].slice(0, 3),
    };
  });

  return {
    now,
    intent,
    mentionedCountries,
    draftCountsByCountry: Object.fromEntries(
      draftCountsByCountry.map((d) => [d.countryCode, d._count._all]),
    ),
    allPublishedCount: opportunities.length,
    selected,
    citations,
    eligibilityMap,
    userProfile,
    sourceStats,
  };
}
