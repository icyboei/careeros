import { describe, expect, it } from "vitest";
import {
  detectAssistantIntent,
  detectMentionedCountryCodes,
  tokenizeQuery,
} from "@/lib/assistant/retrieval";
import {
  isExternalAiExplicitlyEnabled,
  resolveAiProvider,
} from "@/lib/intelligence/ai-provider";
import {
  parseHtmlContent,
  parseJsonFeedContent,
} from "@/lib/intelligence/document-understanding";
import {
  classifyOpportunityCategory,
  detectNoticeKind,
  isBoilerplateOrNoiseTitle,
  normalizeDateString,
} from "@/lib/intelligence/extraction-strategies";
import {
  isGrantsGovApiSource,
  parseGrantsGovDate,
} from "@/lib/intelligence/official-feeds";
import { mergeVerifiedPayload } from "@/lib/intelligence/orchestrator";
import type { ExtractedOpportunityPayload } from "@/lib/intelligence/types";
import { mapOutcomeToDisplayLabel } from "@/lib/opportunity-intelligence-view";
import { parseCsvList } from "@/lib/profile";

const BASE_PAYLOAD: ExtractedOpportunityPayload = {
  title: "Combined Graduate Level Examination, 2026",
  organisation: "Staff Selection Commission",
  categorySlug: "government-exams",
  examinationOrRecruitmentName: "Combined Graduate Level Examination, 2026",
  advertisementNumber: "F. No. HQ-C11018/1/2026-C-1",
  description: "Verified official notification",
  vacancies: "14582",
  eligibilityCriteriaSummary: "Bachelor's Degree",
  educationalQualifications: "Bachelor's Degree from a recognized University",
  ageLimits: {
    minAgeYears: 20,
    maxAgeYears: 30,
    cutoffDate: "2026-08-01",
    rawText: "20-30 years",
  },
  ageRelaxation: "SC/ST 5 years, OBC 3 years",
  nationalityRequirements: "Citizen of India",
  experienceRequirements: null,
  applicationOpenDate: "2026-05-21",
  applicationCloseDate: "2026-06-22",
  applicationCloseTimeIST: "23:00",
  examinationDates: null,
  fee: "Rs. 100",
  selectionProcedure: "Tier-I and Tier-II",
  requiredDocuments: "Matriculation Certificate",
  officialApplicationUrl: "https://ssc.gov.in",
  officialNotificationUrl: "https://ssc.gov.in/notice.pdf",
  importantInstructions: null,
  fieldProvenances: { title: "Combined Graduate Level Examination, 2026" },
};

describe("universal opportunity intelligence & assistant", () => {
  it("classifies opportunities across diverse global categories", () => {
    expect(
      classifyOpportunityCategory(
        "IBPS PO Common Recruitment Process for Banking",
        "https://ibps.in/crp",
        null,
      ),
    ).toBe("government-exams");
    expect(
      classifyOpportunityCategory(
        "DAAD Scholarship and Tuition Waiver for International Students",
        "https://daad.de/scholarships",
        null,
      ),
    ).toBe("scholarships");
    expect(
      classifyOpportunityCategory(
        "Fulbright Postdoctoral Fellowship Research Grant",
        "https://fulbright.org/fellowship",
        null,
      ),
    ).toBe("fellowships");
    expect(
      classifyOpportunityCategory(
        "AICTE Summer Internship Programme 2026",
        "https://internship.aicte-india.org",
        null,
      ),
    ).toBe("internships");
    expect(
      classifyOpportunityCategory(
        "CUET UG University Entrance Test Admission 2026",
        "https://nta.ac.in/cuet",
        null,
      ),
    ).toBe("university-admissions");
  });

  it("detects notice types and parses diverse date formats", () => {
    expect(
      detectNoticeKind("Corrigendum: Extension of last date", "https://x.gov/c"),
    ).toBe("CORRECTION");
    expect(
      detectNoticeKind("Download E-Admit Card for Tier-I", "https://x.gov/a"),
    ).toBe("ADMIT_CARD");
    expect(
      detectNoticeKind("Final Result and Merit List declared", "https://x.gov/r"),
    ).toBe("RESULT");
    expect(
      detectNoticeKind("Notification withdrawn due to admin reasons", "https://x.gov/w"),
    ).toBe("WITHDRAWAL");

    expect(normalizeDateString("22.06.2026")).toBe("2026-06-22");
    expect(normalizeDateString("15 March 2027")).toBe("2027-03-15");
    expect(normalizeDateString("April 2, 2027")).toBe("2027-04-02");
    expect(normalizeDateString("2027-08-01")).toBe("2027-08-01");
  });

  it("never overwrites verified fields with missing or lower-confidence extraction", () => {
    const weakerUpdate: ExtractedOpportunityPayload = {
      ...BASE_PAYLOAD,
      fee: null,
      applicationCloseDate: null,
      description: "Short partial text",
      vacancies: null,
    };
    const merged = mergeVerifiedPayload(BASE_PAYLOAD, weakerUpdate, 0.95, 0.5);
    expect(merged.fee).toBe("Rs. 100");
    expect(merged.applicationCloseDate).toBe("2026-06-22");
    expect(merged.vacancies).toBe("14582");
    expect(merged.description).toBe("Verified official notification");
  });

  it("parses JSON API discovery feeds into opportunity links", () => {
    const parsed = parseJsonFeedContent(
      JSON.stringify({
        items: [
          {
            title: "Graduate Research Fellowship 2027",
            url: "/notices/fellowship-2027.pdf",
          },
        ],
      }),
      "https://example.org/api/feed",
    );
    expect(parsed.kind).toBe("RSS");
    expect(parsed.discoveredLinks).toHaveLength(1);
    expect(parsed.discoveredLinks[0]?.url).toBe(
      "https://example.org/notices/fellowship-2027.pdf",
    );
  });

  it("detects chatbot intents accurately and tokenizes queries", () => {
    expect(
      detectAssistantIntent("Which examinations are currently accepting applications?"),
    ).toBe("OPEN_NOW");
    expect(detectAssistantIntent("Show me opportunities I have missed")).toBe(
      "MISSED_CLOSED",
    );
    expect(detectAssistantIntent("Find opportunities outside India")).toBe(
      "INTERNATIONAL",
    );
    expect(detectAssistantIntent("Compare SSC CGL and IBPS PO")).toBe("COMPARE");
    expect(detectAssistantIntent("What is the age limit for SSC CGL?")).toBe(
      "DETAIL_AGE",
    );
    expect(detectAssistantIntent("What is the application fee?")).toBe(
      "DETAIL_FEE",
    );
    expect(detectAssistantIntent("What documents do I need?")).toBe(
      "DETAIL_DOCUMENTS",
    );
    expect(detectAssistantIntent("Summarise the syllabus")).toBe(
      "DETAIL_SYLLABUS",
    );
    expect(detectAssistantIntent("Explain the selection process")).toBe(
      "DETAIL_SELECTION",
    );
    expect(tokenizeQuery("What is the fee for SSC CGL 2026?")).toEqual(
      expect.arrayContaining(["ssc", "cgl", "2026"]),
    );
  });

  it("maps deterministic outcomes to all five friendly eligibility labels", () => {
    expect(
      mapOutcomeToDisplayLabel({
        overallOutcome: "ELIGIBLE",
        criterionOutcomes: [],
      }),
    ).toBe("Eligible");
    expect(
      mapOutcomeToDisplayLabel({
        overallOutcome: "NOT_ELIGIBLE",
        criterionOutcomes: [],
      }),
    ).toBe("Not eligible");
    expect(
      mapOutcomeToDisplayLabel({
        overallOutcome: "CONDITIONAL",
        criterionOutcomes: [],
      }),
    ).toBe("Potentially eligible");
    expect(
      mapOutcomeToDisplayLabel({
        overallOutcome: "CONDITIONAL",
        criterionOutcomes: [
          {
            criterionId: "c1",
            type: "CITIZENSHIP",
            label: "Nationality",
            mandatory: true,
            status: "UNKNOWN",
            conditionApplied: false,
            explanation: "Missing",
            missingPrompts: ["citizenship"],
            provenances: [],
          },
        ],
      }),
    ).toBe("Insufficient information");
    expect(
      mapOutcomeToDisplayLabel({
        overallOutcome: "UNVERIFIED",
        criterionOutcomes: [],
      }),
    ).toBe("Eligibility requires manual confirmation");
  });

  it("parses and deduplicates CSV preference lists safely", () => {
    expect(parseCsvList("Python, SQL, python,  Public Policy , ")).toEqual([
      "Python",
      "SQL",
      "python",
      "Public Policy",
    ]);
    expect(parseCsvList("")).toEqual([]);
  });

  it("extracts clean HTML title/description hints and blocks boilerplate titles", () => {
    const parsed = parseHtmlContent(
      `<html><head><title>Chevening SIDS Scholarship | Chevening</title><meta name="description" content="Fully funded master degree scholarships for Commonwealth Small Island Developing States." /></head><body><nav>Home About Contact Skip to main content</nav><main><h1>Chevening SIDS Scholarship</h1><p>Applicants must hold an undergraduate degree and return home after graduation.</p></main><footer>All rights reserved</footer></body></html>`,
      "https://www.chevening.org/sids-chevening-scholarship/",
    );
    expect(parsed.titleHint).toBe("Chevening SIDS Scholarship");
    expect(parsed.descriptionHint).toContain("Fully funded master degree");
    expect(parsed.text).not.toContain("All rights reserved");

    expect(isBoilerplateOrNoiseTitle("Loading page…Still working")).toBe(true);
    expect(isBoilerplateOrNoiseTitle("Request Rejected")).toBe(true);
    expect(isBoilerplateOrNoiseTitle("INSTITUTE KYC")).toBe(true);
    expect(isBoilerplateOrNoiseTitle("Intra-Africa Academic Mobility Scheme")).toBe(false);
    expect(isBoilerplateOrNoiseTitle("The Rhodes Scholarship")).toBe(false);
  });

  it("keeps external paid AI providers disabled unless AI_ENABLE_EXTERNAL=true", () => {
    const prevProv = process.env.AI_PROVIDER;
    const prevKey = process.env.AI_API_KEY;
    const prevExt = process.env.AI_ENABLE_EXTERNAL;
    try {
      process.env.AI_PROVIDER = "openai-compatible";
      process.env.AI_API_KEY = "sk-test-never-used";
      delete process.env.AI_ENABLE_EXTERNAL;
      expect(isExternalAiExplicitlyEnabled()).toBe(false);
      expect(resolveAiProvider().isLlm).toBe(false);
      expect(resolveAiProvider().providerId).toBe("local-deterministic");
    } finally {
      if (prevProv === undefined) delete process.env.AI_PROVIDER;
      else process.env.AI_PROVIDER = prevProv;
      if (prevKey === undefined) delete process.env.AI_API_KEY;
      else process.env.AI_API_KEY = prevKey;
      if (prevExt === undefined) delete process.env.AI_ENABLE_EXTERNAL;
      else process.env.AI_ENABLE_EXTERNAL = prevExt;
    }
  });

  it("detects country mentions accurately for international routing", () => {
    expect(detectMentionedCountryCodes("Scholarships in Japan and Germany")).toEqual(
      expect.arrayContaining(["JP", "DE"]),
    );
    expect(detectMentionedCountryCodes("Tell me about Chevening UK")).toContain("GB");
  });

  it("recognizes official Grants.gov API endpoints and normalizes dates", () => {
    expect(
      isGrantsGovApiSource("https://api.grants.gov/v1/api/search2?keyword=fellowship"),
    ).toBe(true);
    expect(isGrantsGovApiSource("https://example.com/api/search")).toBe(false);
    expect(parseGrantsGovDate("02/01/2027")).toBe("2027-02-01");
    expect(parseGrantsGovDate("Oct 15, 2027 12:00:00 AM EDT")).toBe("2027-10-15");
    expect(parseGrantsGovDate("")).toBeNull();
  });
});
