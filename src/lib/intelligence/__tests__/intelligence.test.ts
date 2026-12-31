import { describe, expect, it } from "vitest";
import { localDeterministicProvider } from "@/lib/intelligence/ai-provider";
import { parseHtmlContent } from "@/lib/intelligence/document-understanding";
import { runFiveStageVerification } from "@/lib/intelligence/verification";

describe("opportunity intelligence engine", () => {
  it("parses HTML announcements and discovers official links", () => {
    const parsed = parseHtmlContent(
      `<html><body><h1>UPSC CSE 2026</h1><a href="/notices/cse-2026.pdf">Download Notice</a></body></html>`,
      "https://upsc.gov.in/examinations",
    );

    expect(parsed.kind).toBe("HTML");
    expect(parsed.text).toContain("UPSC CSE 2026");
    expect(parsed.discoveredLinks).toEqual([
      {
        url: "https://upsc.gov.in/notices/cse-2026.pdf",
        label: "Download Notice",
      },
    ]);
  });

  it("extracts structured fields deterministically without inventing missing fields", async () => {
    const sampleText = `
      F. No. HQ-C11018/1/2026-C-1
      NOTICE
      Combined Graduate Level Examination, 2026
      Dates for submission of online applications 21.05.2026 to 22.06.2026
      Last date and time for receipt of online applications 22.06.2026 (23:00 hours)
      Age limit (As on 01-08-2026): 20-30 years
      Essential Educational Qualifications (As on 01.08.2026): Bachelor's Degree from a recognized University or equivalent.
      Fee payable: ₹100/- (Rs one hundred only).
    `;

    const extracted =
      await localDeterministicProvider.extractStructuredOpportunity({
        sourceUrl:
          "https://ssc.gov.in/api/attachment/uploads/masterData/NoticeBoards/Notice_of_adv_cgl_2026.pdf",
        organisationHint: "Staff Selection Commission (SSC)",
        categorySlugHint: "government-exams",
        text: sampleText,
      });

    expect(extracted.title).toBe("Combined Graduate Level Examination, 2026");
    expect(extracted.advertisementNumber).toBe("F. No. HQ-C11018/1/2026-C-1");
    expect(extracted.applicationOpenDate).toBe("2026-05-21");
    expect(extracted.applicationCloseDate).toBe("2026-06-22");
    expect(extracted.applicationCloseTimeIST).toBe("23:00");
    expect(extracted.ageLimits?.cutoffDate).toBe("2026-08-01");
    expect(extracted.experienceRequirements).toBeNull();
  });

  it("rejects mismatched domains and contradictory dates in 5-stage verification", async () => {
    const extracted =
      await localDeterministicProvider.extractStructuredOpportunity({
        sourceUrl: "https://unofficial-blog.example.com/ssc",
        organisationHint: "SSC",
        categorySlugHint: "government-exams",
        text: "Combined Graduate Level Examination, 2026",
      });

    const noDup = async () => null;
    const badDomain = await runFiveStageVerification(
      {
        registeredOriginUrl: "https://ssc.gov.in",
        retrievedUrl: "https://unofficial-blog.example.com/ssc",
        contentHash: "a".repeat(64),
        rawText: "Combined Graduate Level Examination, 2026",
        needsOcr: false,
        payload: extracted,
      },
      noDup,
    );
    expect(badDomain.stage1SourceVerification.passed).toBe(false);
    expect(badDomain.stage5ConfidenceAssessment.recommendedStatus).toBe(
      "REJECTED",
    );

    const badDates = await runFiveStageVerification(
      {
        registeredOriginUrl: "https://ssc.gov.in",
        retrievedUrl: "https://ssc.gov.in/notice.pdf",
        contentHash: "a".repeat(64),
        rawText: "Combined Graduate Level Examination, 2026",
        needsOcr: false,
        payload: {
          ...extracted,
          applicationOpenDate: "2026-06-22",
          applicationCloseDate: "2026-05-21",
        },
      },
      noDup,
    );
    expect(badDates.stage3ConsistencyValidation.passed).toBe(false);
    expect(badDates.stage5ConfidenceAssessment.recommendedStatus).toBe(
      "REJECTED",
    );
  });
});
