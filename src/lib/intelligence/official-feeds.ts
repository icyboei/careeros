import { createHash } from "node:crypto";
import * as cheerio from "cheerio";
import { assertSafePublicHttpUrl } from "@/lib/intelligence/document-understanding";
import {
  ExtractedOpportunitySchema,
  type ExtractedOpportunityPayload,
} from "@/lib/intelligence/types";

const GRANTS_GOV_SEARCH_URL = "https://api.grants.gov/v1/api/search2";
const GRANTS_GOV_DETAIL_URL = "https://api.grants.gov/v1/api/fetchOpportunity";
const API_TIMEOUT_MS = 20_000;

interface GrantsGovHit {
  id: string;
  number: string;
  title: string;
  agency: string;
  openDate: string;
  closeDate: string;
}

export function isGrantsGovApiSource(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.hostname.toLowerCase() === "api.grants.gov";
  } catch {
    return false;
  }
}

export function parseGrantsGovDate(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const trimmed = raw.trim();
  // MM/DD/YYYY
  const mdy = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (mdy) return `${mdy[3]}-${mdy[1]}-${mdy[2]}`;
  // "Oct 15, 2027 12:00:00 AM EDT"
  const d = new Date(trimmed);
  if (!Number.isNaN(d.getTime())) {
    return d.toISOString().slice(0, 10);
  }
  return null;
}

function decodeAndStripHtml(raw: string): string {
  const $ = cheerio.load(raw);
  return $.text().replace(/\s+/g, " ").trim();
}

export async function fetchGrantsGovSearchLinks(
  sourceUrl: string,
  maxRows = 5,
): Promise<Array<{ url: string; label: string; opportunityId: number }>> {
  const parsedUrl = await assertSafePublicHttpUrl(sourceUrl);
  const keyword = parsedUrl.searchParams.get("keyword")?.trim() || "fellowship";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  try {
    const res = await fetch(GRANTS_GOV_SEARCH_URL, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "CareerOS-Intelligence-Bot/1.0 (official-source-monitor)",
      },
      body: JSON.stringify({
        rows: Math.min(10, Math.max(1, maxRows)),
        oppStatuses: "posted",
        keyword,
      }),
    });
    if (!res.ok) {
      throw new Error(`Grants.gov search API returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as { data?: { oppHits?: GrantsGovHit[] } };
    const hits = json.data?.oppHits ?? [];
    return hits
      .map((h) => ({
        url: `https://www.grants.gov/search-results-detail/${h.id}`,
        label: decodeAndStripHtml(h.title ?? ""),
        opportunityId: Number(h.id),
      }))
      .filter((item) => Number.isFinite(item.opportunityId) && item.opportunityId > 0);
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchGrantsGovOpportunityRecord(params: {
  opportunityId: number;
  categorySlugHint: string;
}): Promise<{
  finalUrl: string;
  contentHash: string;
  retrievedAt: Date;
  rawText: string;
  payload: ExtractedOpportunityPayload;
}> {
  await assertSafePublicHttpUrl(GRANTS_GOV_DETAIL_URL);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  try {
    const res = await fetch(GRANTS_GOV_DETAIL_URL, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "CareerOS-Intelligence-Bot/1.0 (official-source-monitor)",
      },
      body: JSON.stringify({ opportunityId: params.opportunityId }),
    });
    if (!res.ok) {
      throw new Error(
        `Grants.gov detail API returned HTTP ${res.status} for ${params.opportunityId}`,
      );
    }
    const rawBody = await res.text();
    const json = JSON.parse(rawBody) as {
      data?: {
        opportunityTitle?: string;
        opportunityNumber?: string;
        owningAgencyCode?: string;
        synopsis?: {
          agencyName?: string;
          postingDate?: string;
          responseDate?: string;
          synopsisDesc?: string;
          applicantEligibilityDesc?: string;
          applicantTypes?: Array<{ description?: string }>;
        };
      };
    };

    const data = json.data;
    const syn = data?.synopsis;
    const title = data?.opportunityTitle
      ? decodeAndStripHtml(data.opportunityTitle)
      : null;
    const organisation =
      (syn?.agencyName ? decodeAndStripHtml(syn.agencyName) : null) ??
      data?.owningAgencyCode ??
      "U.S. Federal Agency (Grants.gov)";
    const advNo = data?.opportunityNumber?.trim() || null;
    const openDate = parseGrantsGovDate(syn?.postingDate);
    const closeDate = parseGrantsGovDate(syn?.responseDate);
    const description = syn?.synopsisDesc
      ? decodeAndStripHtml(syn.synopsisDesc).slice(0, 1200)
      : null;
    const eligText = syn?.applicantEligibilityDesc
      ? decodeAndStripHtml(syn.applicantEligibilityDesc).slice(0, 500)
      : syn?.applicantTypes?.map((a) => a.description).filter(Boolean).join("; ") ||
        null;

    const finalUrl = `https://www.grants.gov/search-results-detail/${params.opportunityId}`;
    const rawText = [
      title,
      organisation,
      advNo,
      syn?.postingDate,
      syn?.responseDate,
      description,
      eligText,
    ]
      .filter((x): x is string => Boolean(x))
      .join("\n");

    const fieldProvenances: Record<string, string> = {};
    if (title) fieldProvenances.title = title.slice(0, 120);
    if (organisation) fieldProvenances.organisation = organisation.slice(0, 120);
    if (description) fieldProvenances.description = description.slice(0, 120);
    if (advNo) fieldProvenances.advertisementNumber = advNo;
    if (syn?.postingDate && openDate) {
      fieldProvenances.applicationOpenDate = syn.postingDate;
    }
    if (syn?.responseDate && closeDate) {
      fieldProvenances.applicationCloseDate = syn.responseDate;
    }
    if (eligText) {
      fieldProvenances.educationalQualifications = eligText.slice(0, 120);
    }

    const payload = ExtractedOpportunitySchema.parse({
      title,
      organisation,
      countryCode: "US",
      region: null,
      categorySlug: params.categorySlugHint,
      noticeKind: "NOTIFICATION",
      examinationOrRecruitmentName: title,
      advertisementNumber: advNo,
      description,
      vacancies: null,
      eligibilityCriteriaSummary: eligText,
      educationalQualifications: eligText,
      ageLimits: null,
      ageRelaxation: null,
      nationalityRequirements: null,
      experienceRequirements: null,
      physicalOrMedicalRequirements: null,
      applicationOpenDate: openDate,
      applicationCloseDate: closeDate,
      applicationCloseTimeIST: null,
      examinationDates: null,
      admitCardDate: null,
      resultDate: null,
      fee: null,
      selectionProcedure: null,
      syllabusSummary: null,
      requiredDocuments: null,
      correctionOrRevisionNotes: null,
      officialApplicationUrl: finalUrl,
      officialNotificationUrl: finalUrl,
      importantInstructions: null,
      fieldProvenances,
    });

    const contentHash = createHash("sha256").update(rawText).digest("hex");

    return {
      finalUrl,
      contentHash,
      retrievedAt: new Date(),
      rawText,
      payload,
    };
  } finally {
    clearTimeout(timer);
  }
}
