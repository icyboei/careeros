import { describe, expect, it } from "vitest";
import {
  detectAssistantIntent,
  tokenizeQuery,
} from "@/lib/assistant/retrieval";
import { parseJsonFeedContent } from "@/lib/intelligence/document-understanding";
import {
  classifyOpportunityCategory,
  detectNoticeKind,
  normalizeDateString,
} from "@/lib/intelligence/extraction-strategies";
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
      expect.arrayContaining(["fee", "ssc", "cgl", "2026"]),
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
});
