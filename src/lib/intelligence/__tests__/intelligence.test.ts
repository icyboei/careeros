import { describe, expect, it } from "vitest";
import {
  getAiProviderStatus,
  localDeterministicProvider,
} from "@/lib/intelligence/ai-provider";
import {
  assertSafePublicHttpUrl,
  isPrivateOrReservedIp,
  parseHtmlContent,
} from "@/lib/intelligence/document-understanding";
import { isSourceDue } from "@/lib/intelligence/orchestrator";
import { runFiveStageVerification } from "@/lib/intelligence/verification";

describe("opportunity intelligence engine", () => {
  it("reports deterministic fallback honestly when no LLM key is configured", () => {
    const status = getAiProviderStatus();
    expect(status.llmConfigured).toBe(false);
    expect(status.mode).toBe("DETERMINISTIC_FALLBACK");
  });

  it("enforces monitoringFrequencyMinutes and nextRetryAt scheduling", () => {
    const now = new Date("2026-12-31T12:00:00.000Z");

    expect(
      isSourceDue(
        {
          isActive: false,
          monitoringFrequencyMinutes: 60,
          lastSuccessAt: null,
          nextRetryAt: null,
        },
        now,
      ),
    ).toBe(false);

    expect(
      isSourceDue(
        {
          isActive: true,
          monitoringFrequencyMinutes: 60,
          lastSuccessAt: new Date("2026-12-31T11:30:00.000Z"),
          nextRetryAt: null,
        },
        now,
      ),
    ).toBe(false);

    expect(
      isSourceDue(
        {
          isActive: true,
          monitoringFrequencyMinutes: 60,
          lastSuccessAt: new Date("2026-12-31T10:59:59.000Z"),
          nextRetryAt: null,
        },
        now,
      ),
    ).toBe(true);

    expect(
      isSourceDue(
        {
          isActive: true,
          monitoringFrequencyMinutes: 60,
          lastSuccessAt: new Date("2026-12-31T10:00:00.000Z"),
          nextRetryAt: new Date("2026-12-31T12:15:00.000Z"),
        },
        now,
      ),
    ).toBe(false);
  });

  it("blocks private/loopback/metadata IPs and internal hostnames (SSRF protection)", async () => {
    expect(isPrivateOrReservedIp("127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("10.0.0.5")).toBe(true);
    expect(isPrivateOrReservedIp("169.254.169.254")).toBe(true);
    expect(isPrivateOrReservedIp("192.168.1.10")).toBe(true);
    expect(isPrivateOrReservedIp("::1")).toBe(true);
    expect(isPrivateOrReservedIp("8.8.8.8")).toBe(false);

    await expect(
      assertSafePublicHttpUrl("http://localhost:3000/admin", false),
    ).rejects.toThrow();
    await expect(
      assertSafePublicHttpUrl("http://169.254.169.254/latest/meta-data", false),
    ).rejects.toThrow();
    await expect(
      assertSafePublicHttpUrl("file:///etc/passwd", false),
    ).rejects.toThrow();
  });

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

  it("extracts structured fields with provenance and without inventing missing fields", async () => {
    const sampleText = `
      F. No. HQ-C11018/1/2026-C-1
      NOTICE
      Combined Graduate Level Examination, 2026
      Dates for submission of online applications 21.05.2026 to 22.06.2026
      Last date and time for receipt of online applications 22.06.2026 (23:00 hours)
      Age limit (As on 01-08-2026): 20-30 years
      Essential Educational Qualifications (As on 01.08.2026): Bachelor's Degree from a recognized University or equivalent.
      Fee payable: ₹100/- (Rs one hundred only).
      Tier-I (Computer Based Examination) and Tier-II (Computer Based Examination).
      Document Verification: Matriculation/Secondary Examination Certificate and degree mark sheets.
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
    expect(extracted.selectionProcedure).toContain("Tier-I");
    expect(extracted.requiredDocuments).toContain("Document Verification");
    expect(extracted.fieldProvenances.title).toBeDefined();
    expect(extracted.fieldProvenances.fee).toBeDefined();
    expect(extracted.experienceRequirements).toBeNull();
  });

  it("never grants VERIFIED based on official domain alone when grounded evidence is insufficient", async () => {
    const noDup = async () => null;
    const minimalText = "SSC Notice";
    const extracted =
      await localDeterministicProvider.extractStructuredOpportunity({
        sourceUrl: "https://ssc.gov.in/notice.html",
        organisationHint: "SSC",
        categorySlugHint: "government-exams",
        text: minimalText,
      });

    const result = await runFiveStageVerification(
      {
        registeredOriginUrl: "https://ssc.gov.in",
        retrievedUrl: "https://ssc.gov.in/notice.html",
        contentHash: "a".repeat(64),
        rawText: minimalText,
        needsOcr: false,
        payload: extracted,
      },
      noDup,
    );

    expect(result.stage1SourceVerification.passed).toBe(true);
    expect(result.stage2ExtractionValidation.passed).toBe(false);
    expect(result.stage5ConfidenceAssessment.recommendedStatus).toBe(
      "NEEDS_REVIEW",
    );
    expect(result.stage5ConfidenceAssessment.confidenceScore).toBeLessThan(0.5);
  });

  it("rejects mismatched domains and contradictory dates in 5-stage verification", async () => {
    const noDup = async () => null;
    const extracted =
      await localDeterministicProvider.extractStructuredOpportunity({
        sourceUrl: "https://unofficial-blog.example.com/ssc",
        organisationHint: "SSC",
        categorySlugHint: "government-exams",
        text: "Combined Graduate Level Examination, 2026",
      });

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
