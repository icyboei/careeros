import { describe, expect, it } from "vitest";
import {
  getAiProviderStatus,
  localDeterministicProvider,
} from "@/lib/intelligence/ai-provider";
import {
  assertSafePublicHttpUrl,
  createPinnedDnsLookup,
  isAllowedContentType,
  isPrivateOrReservedIp,
  parseFeedOrSitemapXml,
  parseHtmlContent,
} from "@/lib/intelligence/document-understanding";
import {
  detectEligibilityChanges,
  isNonOpportunityNoiseLink,
  isOpportunityRelevantLink,
  isSourceDue,
} from "@/lib/intelligence/orchestrator";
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

  it("parses HTML announcements, pagination links, RSS, Atom, and XML sitemaps", () => {
    const parsed = parseHtmlContent(
      `<html><body><h1>UPSC CSE 2026</h1><a href="/notices/cse-2026.pdf">Download Notice</a><a rel="next" href="/examinations?page=2">Next</a></body></html>`,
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
    expect(parsed.paginationLinks).toEqual([
      "https://upsc.gov.in/examinations?page=2",
    ]);

    const rss = parseFeedOrSitemapXml(
      `<rss><channel><title>Official Notices</title><item><title>Exam 2026</title><link>/exam.pdf</link></item></channel></rss>`,
      "https://ssc.gov.in/feed.xml",
    );
    expect(rss.kind).toBe("RSS");
    expect(rss.discoveredLinks[0]?.url).toBe("https://ssc.gov.in/exam.pdf");

    const sitemap = parseFeedOrSitemapXml(
      `<urlset><url><loc>https://ssc.gov.in/notices/cgl-2026.pdf</loc></url></urlset>`,
      "https://ssc.gov.in/sitemap.xml",
    );
    expect(sitemap.kind).toBe("SITEMAP");
    expect(sitemap.discoveredLinks[0]?.url).toBe(
      "https://ssc.gov.in/notices/cgl-2026.pdf",
    );
  });

  it("validates allowed content types and extracts scholarship and internship categories", async () => {
    expect(isAllowedContentType("application/pdf", "https://ssc.gov.in/a.pdf")).toBe(true);
    expect(isAllowedContentType("application/rss+xml", "https://ssc.gov.in/rss")).toBe(true);
    expect(isAllowedContentType("application/x-msdownload", "https://ssc.gov.in/a.exe")).toBe(false);

    const scholarship =
      await localDeterministicProvider.extractStructuredOpportunity({
        sourceUrl: "https://scholarships.gov.in/scheme-1",
        organisationHint: "NSP",
        categorySlugHint: "scholarships",
        text: "National Means Scholarship 2026\nEligibility: Students enrolled in undergraduate courses.\nClosing Date: 31.10.2026",
      });
    expect(scholarship.categorySlug).toBe("scholarships");
    expect(scholarship.applicationCloseDate).toBe("2026-10-31");

    const internship =
      await localDeterministicProvider.extractStructuredOpportunity({
        sourceUrl: "https://careers.example.org/intern",
        organisationHint: "Example Research Lab",
        categorySlugHint: "internships",
        text: "Role: Backend Software Engineering Intern\nExperience: 6+ months of experience in TypeScript\nApplication Deadline: 2026-09-15",
      });
    expect(internship.categorySlug).toBe("internships");
    expect(internship.experienceRequirements).toContain("6+ months");
    expect(internship.applicationCloseDate).toBe("2026-09-15");

    expect(detectEligibilityChanges(scholarship, internship)).toBe(true);
    expect(detectEligibilityChanges(scholarship, scholarship)).toBe(false);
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

  it("filters out administrative noise PDFs/pages while retaining opportunity notifications", () => {
    expect(
      isNonOpportunityNoiseLink(
        "https://scholarships.gov.in/public/FAQ/DNO_SNO_FAQs_21122023_updated.pdf",
        "DNO SNO FAQs",
      ),
    ).toBe(true);
    expect(
      isNonOpportunityNoiseLink(
        "https://scholarships.gov.in/public/userManual/NSPInstituteKYCRegistrationUserManualV1.2.pdf",
        "Institute KYC",
      ),
    ).toBe(true);
    expect(
      isOpportunityRelevantLink(
        "HTML",
        "https://scholarships.gov.in/public/nodalOfficersList/grievance_redressal_officer1.pdf",
        "Grievance Redressal Officers",
      ),
    ).toBe(false);
    expect(
      isOpportunityRelevantLink(
        "HTML",
        "https://www.sih.gov.in/letters/Guidelines-how-to-apply-college.pdf",
        "How to apply",
      ),
    ).toBe(false);
    expect(
      isOpportunityRelevantLink(
        "HTML",
        "https://www.sih.gov.in/letters/2026/SIH%202026%20Guidelines.pdf",
        "SIH 2026 Guidelines",
      ),
    ).toBe(true);
    expect(
      isOpportunityRelevantLink(
        "HTML",
        "https://ssc.gov.in/api/attachment/uploads/masterData/NoticeBoards/Notice_of_adv_cgl_2026.pdf",
        "Notice of CGL Examination 2026",
      ),
    ).toBe(true);
  });

  it("blocks private/loopback IPs at socket connect time via pinned DNS lookup", async () => {
    const blockedLookup = createPinnedDnsLookup((_host, _opts, cb) => {
      cb(null, [{ address: "127.0.0.1", family: 4 }]);
    });
    const blockedErr = await new Promise<NodeJS.ErrnoException | null>((resolve) => {
      blockedLookup("rebind.example.org", {}, (err) => resolve(err));
    });
    expect(blockedErr?.code).toBe("ERR_SSRF_BLOCKED");

    const allowedLookup = createPinnedDnsLookup((_host, _opts, cb) => {
      cb(null, [{ address: "93.184.216.34", family: 4 }]);
    });
    const allowedRes = await new Promise<{
      err: NodeJS.ErrnoException | null;
      address: string | unknown[];
      family?: number;
    }>((resolve) => {
      allowedLookup("public.example.org", {}, (err, address, family) =>
        resolve({ err, address, family }),
      );
    });
    expect(allowedRes.err).toBeNull();
    expect(allowedRes.address).toBe("93.184.216.34");
    expect(allowedRes.family).toBe(4);
  });
});
