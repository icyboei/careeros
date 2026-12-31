import { isBoilerplateOrNoiseTitle } from "@/lib/intelligence/extraction-strategies";
import type {
  ExtractedOpportunityPayload,
  VerificationStagesResult,
} from "@/lib/intelligence/types";
import { prisma } from "@/lib/prisma";

export interface VerificationInput {
  registeredOriginUrl: string;
  retrievedUrl: string;
  contentHash: string;
  rawText: string;
  needsOcr: boolean;
  payload: ExtractedOpportunityPayload;
}

export type DuplicateLookupFn = (
  title: string,
  organisation: string,
  retrievedUrl: string,
) => Promise<string | null>;

async function defaultDuplicateLookup(
  title: string,
  organisation: string,
  retrievedUrl: string,
): Promise<string | null> {
  const existing = await prisma.opportunity.findFirst({
    where: {
      OR: [
        { officialSourceUrl: retrievedUrl },
        {
          title: { equals: title, mode: "insensitive" },
          organisation: {
            equals: organisation,
            mode: "insensitive",
          },
        },
      ],
    },
    select: { id: true },
  });
  return existing?.id ?? null;
}

function isValidIsoDate(val: string | null): boolean {
  if (!val) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const d = new Date(`${val}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === val;
}

/**
 * 5-Stage Evidence-Based Verification & Reliability Engine.
 * An official domain alone never establishes VERIFIED status;
 * grounded field provenance and structured extraction evidence are required.
 */
export async function runFiveStageVerification(
  input: VerificationInput,
  findDuplicate: DuplicateLookupFn = defaultDuplicateLookup,
): Promise<VerificationStagesResult> {
  // Stage 1: Source Verification
  let stage1Passed = false;
  let stage1Details = "";
  try {
    const regHost = new URL(input.registeredOriginUrl).hostname.toLowerCase();
    const docUrl = new URL(input.retrievedUrl);
    const docHost = docUrl.hostname.toLowerCase();
    const sameDomain =
      docHost === regHost || docHost.endsWith(`.${regHost}`);
    const validHash = /^[a-f0-9]{64}$/i.test(input.contentHash);
    stage1Passed =
      (docUrl.protocol === "https:" || docUrl.protocol === "http:") &&
      sameDomain &&
      validHash;
    stage1Details = stage1Passed
      ? `Verified official domain (${docHost}) and SHA-256 hash.`
      : `Domain mismatch or invalid hash (expected ${regHost}, got ${docHost}).`;
  } catch {
    stage1Passed = false;
    stage1Details = "Invalid source URL format.";
  }

  // Stage 2: Extraction Validation & Grounded Provenance
  const missingCore: string[] = [];
  if (!input.payload.title) missingCore.push("title");
  if (!input.payload.organisation) missingCore.push("organisation");
  if (!input.payload.description) missingCore.push("description");

  const normalizedRaw = input.rawText.replace(/\s+/g, " ").toLowerCase();
  const provenanceEntries = Object.entries(input.payload.fieldProvenances);
  const groundedCount = provenanceEntries.filter(
    ([, snippet]) =>
      snippet.length > 3 &&
      normalizedRaw.includes(snippet.replace(/\s+/g, " ").toLowerCase()),
  ).length;
  const ungroundedProvenances = provenanceEntries.filter(
    ([, snippet]) =>
      snippet.length > 3 &&
      !normalizedRaw.includes(snippet.replace(/\s+/g, " ").toLowerCase()),
  );

  const boilerplateTitle = isBoilerplateOrNoiseTitle(input.payload.title);

  const stage2Passed =
    missingCore.length === 0 &&
    !boilerplateTitle &&
    !input.needsOcr &&
    ungroundedProvenances.length === 0 &&
    groundedCount >= 2;
  const stage2Details = stage2Passed
    ? `Core fields extracted with ${groundedCount} grounded provenance excerpt(s).`
    : [
        missingCore.length > 0
          ? `Missing core fields: ${missingCore.join(", ")}.`
          : null,
        boilerplateTitle
          ? "Title appears to be boilerplate, navigation, loading text, or a non-opportunity document."
          : null,
        input.needsOcr ? "Document requires OCR (insufficient text)." : null,
        groundedCount < 2
          ? `Insufficient grounded field provenance (${groundedCount} < 2).`
          : null,
        ungroundedProvenances.length > 0
          ? `Ungrounded provenance for: ${ungroundedProvenances.map(([k]) => k).join(", ")}.`
          : null,
      ]
        .filter(Boolean)
        .join(" ");

  // Stage 3: Consistency Validation
  const consistencyIssues: string[] = [];
  if (!isValidIsoDate(input.payload.applicationOpenDate)) {
    consistencyIssues.push("Invalid applicationOpenDate format.");
  }
  if (!isValidIsoDate(input.payload.applicationCloseDate)) {
    consistencyIssues.push("Invalid applicationCloseDate format.");
  }
  if (
    input.payload.applicationOpenDate &&
    input.payload.applicationCloseDate &&
    isValidIsoDate(input.payload.applicationOpenDate) &&
    isValidIsoDate(input.payload.applicationCloseDate) &&
    input.payload.applicationCloseDate < input.payload.applicationOpenDate
  ) {
    consistencyIssues.push(
      "applicationCloseDate is earlier than applicationOpenDate.",
    );
  }
  if (
    input.payload.ageLimits &&
    input.payload.ageLimits.minAgeYears !== null &&
    input.payload.ageLimits.maxAgeYears !== null &&
    input.payload.ageLimits.minAgeYears > input.payload.ageLimits.maxAgeYears
  ) {
    consistencyIssues.push("minAgeYears exceeds maxAgeYears.");
  }

  const stage3Passed = consistencyIssues.length === 0;
  const stage3Details = stage3Passed
    ? "No date or numeric contradictions detected."
    : consistencyIssues.join(" ");

  // Stage 4: Duplicate Detection
  let matchedOpportunityId: string | null = null;
  if (input.payload.title && input.payload.organisation) {
    matchedOpportunityId = await findDuplicate(
      input.payload.title,
      input.payload.organisation,
      input.retrievedUrl,
    );
  }

  const stage4Passed = true;
  const stage4Details = matchedOpportunityId
    ? `Matched existing opportunity (${matchedOpportunityId}) for revision/deduplication.`
    : "No duplicate opportunity found; new record.";

  // Stage 5: Evidence-Based Confidence Assessment
  // Domain alone contributes only 0.15; extracted & grounded evidence is required for VERIFIED.
  const reasons: string[] = [];
  let score = 0;
  if (stage1Passed) score += 0.15;
  else reasons.push("Failed Stage 1 source verification.");

  if (stage2Passed) score += 0.35;
  else reasons.push("Insufficient grounded extraction evidence.");

  if (stage3Passed) score += 0.15;
  else reasons.push("Failed Stage 3 consistency validation.");

  if (input.payload.applicationCloseDate) score += 0.15;
  else reasons.push("Closing date not stated.");

  if (input.payload.educationalQualifications) score += 0.1;
  else reasons.push("Educational qualification not extracted.");

  if (input.payload.advertisementNumber || input.payload.fee) score += 0.1;

  const confidenceScore = Number(Math.min(1, score).toFixed(3));

  let recommendedStatus: "VERIFIED" | "NEEDS_REVIEW" | "REJECTED" =
    "NEEDS_REVIEW";
  if (!stage1Passed || !stage3Passed) {
    recommendedStatus = "REJECTED";
  } else if (stage2Passed && confidenceScore >= 0.75) {
    recommendedStatus = "VERIFIED";
  }

  return {
    stage1SourceVerification: {
      passed: stage1Passed,
      details: stage1Details,
    },
    stage2ExtractionValidation: {
      passed: stage2Passed,
      details: stage2Details,
    },
    stage3ConsistencyValidation: {
      passed: stage3Passed,
      details: stage3Details,
    },
    stage4DuplicateDetection: {
      passed: stage4Passed,
      details: stage4Details,
      matchedOpportunityId,
    },
    stage5ConfidenceAssessment: {
      confidenceScore,
      recommendedStatus,
      reasons,
    },
  };
}
