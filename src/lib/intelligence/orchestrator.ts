import { recordAdminAuditLog } from "@/lib/audit";
import {
  defaultTimezoneForCountry,
  parseDateInTimezone,
} from "@/lib/dates";
import { resolveAiProvider } from "@/lib/intelligence/ai-provider";
import {
  fetchOfficialDocument,
  parseRetrievedDocument,
  type OcrProvider,
} from "@/lib/intelligence/document-understanding";
import { isBoilerplateOrNoiseTitle } from "@/lib/intelligence/extraction-strategies";
import {
  fetchGrantsGovOpportunityRecord,
  fetchGrantsGovSearchLinks,
  isGrantsGovApiSource,
} from "@/lib/intelligence/official-feeds";
import type { ExtractedOpportunityPayload } from "@/lib/intelligence/types";
import { runFiveStageVerification } from "@/lib/intelligence/verification";
import { prisma } from "@/lib/prisma";

const PIPELINE_ADVISORY_LOCK_KEY = 94827163;

export interface PipelineOptions {
  adminUserId: string;
  triggerType?: "MANUAL" | "SCHEDULED";
  autoPublishVerified?: boolean;
  ocrProvider?: OcrProvider;
  now?: Date;
}

export interface SchedulableSource {
  isActive: boolean;
  monitoringFrequencyMinutes: number;
  lastSuccessAt: Date | null;
  nextRetryAt: Date | null;
}

/**
 * Determines if an active SourceRegistry entry is due for checking,
 * respecting both nextRetryAt (backoff on failure) and monitoringFrequencyMinutes.
 */
export function isSourceDue(
  source: SchedulableSource,
  now: Date = new Date(),
): boolean {
  if (!source.isActive) {
    return false;
  }
  if (source.nextRetryAt !== null) {
    return source.nextRetryAt.getTime() <= now.getTime();
  }
  if (source.lastSuccessAt === null) {
    return true;
  }
  const intervalMs = source.monitoringFrequencyMinutes * 60_000;
  return now.getTime() - source.lastSuccessAt.getTime() >= intervalMs;
}

export function detectEligibilityChanges(
  prev: ExtractedOpportunityPayload | null,
  next: ExtractedOpportunityPayload,
): boolean {
  if (!prev) return false;
  return (
    prev.educationalQualifications !== next.educationalQualifications ||
    prev.ageRelaxation !== next.ageRelaxation ||
    prev.nationalityRequirements !== next.nationalityRequirements ||
    JSON.stringify(prev.ageLimits) !== JSON.stringify(next.ageLimits)
  );
}

/**
 * Merges a newly extracted payload with a previously verified payload without
 * overwriting populated verified fields with null/empty or lower-confidence values.
 */
export function mergeVerifiedPayload(
  prev: ExtractedOpportunityPayload | null,
  next: ExtractedOpportunityPayload,
  prevConfidence: number,
  nextConfidence: number,
): ExtractedOpportunityPayload {
  if (!prev) return next;
  const preferNext = nextConfidence >= prevConfidence;
  const mergedProvenances = {
    ...prev.fieldProvenances,
    ...(preferNext ? next.fieldProvenances : {}),
  };

  function pick<K extends keyof ExtractedOpportunityPayload>(
    key: K,
  ): ExtractedOpportunityPayload[K] {
    const nextVal = next[key];
    const prevVal = prev![key];
    if (preferNext) {
      return (nextVal !== null && nextVal !== undefined && nextVal !== ""
        ? nextVal
        : prevVal) as ExtractedOpportunityPayload[K];
    }
    return (prevVal !== null && prevVal !== undefined && prevVal !== ""
      ? prevVal
      : nextVal) as ExtractedOpportunityPayload[K];
  }

  return {
    ...prev,
    ...next,
    title: pick("title"),
    organisation: pick("organisation"),
    description: pick("description"),
    applicationOpenDate: pick("applicationOpenDate"),
    applicationCloseDate: pick("applicationCloseDate"),
    applicationCloseTimeIST: pick("applicationCloseTimeIST"),
    fee: pick("fee"),
    vacancies: pick("vacancies"),
    educationalQualifications: pick("educationalQualifications"),
    ageLimits: pick("ageLimits"),
    ageRelaxation: pick("ageRelaxation"),
    nationalityRequirements: pick("nationalityRequirements"),
    experienceRequirements: pick("experienceRequirements"),
    selectionProcedure: pick("selectionProcedure"),
    requiredDocuments: pick("requiredDocuments"),
    examinationDates: pick("examinationDates"),
    fieldProvenances: mergedProvenances,
  };
}

function classifyChangeEvents(
  prev: ExtractedOpportunityPayload | null,
  next: ExtractedOpportunityPayload,
  eligibilityChanged: boolean,
): Array<{
  changeType:
    | "NEW_DISCOVERY"
    | "REVISION"
    | "DEADLINE_UPDATE"
    | "ELIGIBILITY_CHANGE"
    | "CORRECTION_NOTICE"
    | "ADMIT_CARD_UPDATE"
    | "EXAM_SCHEDULE_UPDATE"
    | "RESULT_ANNOUNCEMENT"
    | "FEE_UPDATE"
    | "WITHDRAWAL";
  summary: string;
}> {
  if (!prev) {
    return [
      {
        changeType: "NEW_DISCOVERY",
        summary: `Discovered ${next.title ?? "opportunity"}.`,
      },
    ];
  }
  const events: ReturnType<typeof classifyChangeEvents> = [];
  if (next.noticeKind === "WITHDRAWAL") {
    events.push({
      changeType: "WITHDRAWAL",
      summary: "Official withdrawal or cancellation notice detected.",
    });
  }
  if (next.noticeKind === "CORRECTION") {
    events.push({
      changeType: "CORRECTION_NOTICE",
      summary:
        next.correctionOrRevisionNotes ??
        "Correction / corrigendum notice detected.",
    });
  }
  if (
    next.applicationCloseDate &&
    next.applicationCloseDate !== prev.applicationCloseDate
  ) {
    events.push({
      changeType: "DEADLINE_UPDATE",
      summary: `Deadline changed from ${prev.applicationCloseDate ?? "Not stated"} to ${next.applicationCloseDate}.`,
    });
  }
  if (eligibilityChanged) {
    events.push({
      changeType: "ELIGIBILITY_CHANGE",
      summary:
        "Eligibility requirements changed in revised notice; flagged for review.",
    });
  }
  if (next.admitCardDate && next.admitCardDate !== prev.admitCardDate) {
    events.push({
      changeType: "ADMIT_CARD_UPDATE",
      summary: `Admit card date updated to ${next.admitCardDate}.`,
    });
  }
  if (
    next.examinationDates &&
    next.examinationDates !== prev.examinationDates
  ) {
    events.push({
      changeType: "EXAM_SCHEDULE_UPDATE",
      summary: `Examination schedule updated: ${next.examinationDates.slice(0, 120)}.`,
    });
  }
  if (next.resultDate && next.resultDate !== prev.resultDate) {
    events.push({
      changeType: "RESULT_ANNOUNCEMENT",
      summary: `Result date/announcement detected: ${next.resultDate}.`,
    });
  }
  if (next.fee && next.fee !== prev.fee) {
    events.push({
      changeType: "FEE_UPDATE",
      summary: `Fee updated from ${prev.fee ?? "Not stated"} to ${next.fee}.`,
    });
  }
  if (events.length === 0) {
    events.push({
      changeType: "REVISION",
      summary: "Updated official document version retrieved.",
    });
  }
  return events;
}

function buildDeadlineDate(
  dateStr: string | null,
  timeStr: string | null,
  timeZone: string,
): Date | null {
  if (!dateStr) return null;
  const hhmm = timeStr && /^\d{2}:\d{2}$/.test(timeStr) ? timeStr : "23:59";
  try {
    return parseDateInTimezone(dateStr, hhmm, timeZone);
  } catch {
    return null;
  }
}

function buildOpenDate(dateStr: string | null, timeZone: string): Date | null {
  if (!dateStr) return null;
  try {
    return parseDateInTimezone(dateStr, "00:00", timeZone);
  } catch {
    return null;
  }
}

const NON_OPPORTUNITY_NOISE_RE =
  /\b(faq|faqs|kyc|user.?manual|grievance|nodal.?officer|npci|aadhaar|how.?to.?(apply|register)|how-get-grant|managing-your-grant|visual-identity|host-a-fellowship|find-a-programme|placement-information|job-opportunities_en|erasmus-mundus-catalogue|apply-for-funding|before-you-apply|funding-finder|cyberangriff|daad-interim|teaser|cookie|spoc|contact.?us|privacy|policy|policies|terms|tender|sitemap|login|about.?us|help.?desk|accessibility|alumni)\b/i;

const OPPORTUNITY_LINK_KEYWORD_RE =
  /\b(exam|examination|recruit|recruitment|notice|notification|advert|advertisement|corrigendum|amendment|addendum|admit|schedule|result|scholarship|bursary|fellowship|competition|hackathon|challenge|research|admission|intern|internship|apprenticeship|job|career|guidelines|scheme|grant|programme|program|funding)\b/i;

export function isNonOpportunityNoiseLink(url: string, label: string): boolean {
  return NON_OPPORTUNITY_NOISE_RE.test(`${url} ${label}`);
}

export function isOpportunityRelevantLink(
  kind: "PDF" | "HTML" | "RSS" | "SITEMAP" | "TEXT",
  url: string,
  label: string,
): boolean {
  if (isNonOpportunityNoiseLink(url, label)) {
    return false;
  }
  if (kind === "RSS") {
    return true;
  }
  return OPPORTUNITY_LINK_KEYWORD_RE.test(`${url} ${label}`);
}

export async function ingestDocumentUrlForSource(
  sourceRegistryId: string,
  documentUrl: string,
  options: PipelineOptions & { agentRunId?: string; isChildDocument?: boolean },
) {
  const source = await prisma.sourceRegistry.findUniqueOrThrow({
    where: { id: sourceRegistryId },
    include: { category: true },
  });

  // Official Grants.gov REST API handling (structured JSON with real dates & provenance)
  if (!options.isChildDocument && isGrantsGovApiSource(documentUrl)) {
    const links = await fetchGrantsGovSearchLinks(documentUrl, 4);
    return {
      status: "NO_CHANGE" as const,
      sourceDocumentId: null,
      extractionId: null,
      opportunityId: null,
      published: false,
      discoveredLinks: links.map((l) => ({ url: l.url, label: l.label })),
    };
  }

  let preFetchedGrantsGov: Awaited<
    ReturnType<typeof fetchGrantsGovOpportunityRecord>
  > | null = null;
  if (
    options.isChildDocument &&
    isGrantsGovApiSource(source.officialUrl) &&
    /search-results-detail\/(\d+)/.exec(documentUrl)
  ) {
    const oppIdNum = Number(
      /search-results-detail\/(\d+)/.exec(documentUrl)![1],
    );
    preFetchedGrantsGov = await fetchGrantsGovOpportunityRecord({
      opportunityId: oppIdNum,
      categorySlugHint: source.category.slug,
    });
  }

  const retrieved = preFetchedGrantsGov
    ? {
        url: documentUrl,
        finalUrl: preFetchedGrantsGov.finalUrl,
        contentType: "application/json",
        buffer: Buffer.from(preFetchedGrantsGov.rawText, "utf8"),
        contentHash: preFetchedGrantsGov.contentHash,
        httpStatus: 200,
        retrievedAt: preFetchedGrantsGov.retrievedAt,
      }
    : await fetchOfficialDocument(documentUrl);

  // Deduplicate exact document bytes already retrieved for this source
  const existingVersion = await prisma.sourceDocumentVersion.findFirst({
    where: {
      contentHash: retrieved.contentHash,
      sourceDocument: { sourceRegistryId: source.id },
    },
    select: { id: true, sourceDocumentId: true },
  });

  if (existingVersion) {
    return {
      status: "NO_CHANGE" as const,
      sourceDocumentId: existingVersion.sourceDocumentId,
      extractionId: null,
      opportunityId: null,
      published: false,
      discoveredLinks: [] as Array<{ url: string; label: string }>,
    };
  }

  const parsed = preFetchedGrantsGov
    ? {
        kind: "TEXT" as const,
        text: preFetchedGrantsGov.rawText,
        pages: [preFetchedGrantsGov.rawText],
        titleHint: preFetchedGrantsGov.payload.title,
        descriptionHint: preFetchedGrantsGov.payload.description,
        discoveredLinks: [] as Array<{ url: string; label: string }>,
        paginationLinks: [] as string[],
        needsOcr: false,
      }
    : await parseRetrievedDocument(retrieved, options.ocrProvider);

  // Detect soft-WAF / cyberattack incident / 404 HTML pages returned with HTTP 200
  if (
    parsed.kind === "HTML" &&
    !options.isChildDocument &&
    isBoilerplateOrNoiseTitle(parsed.titleHint) &&
    /cyberangriff|datenschutzvorfall|request rejected|access denied|404:|can't find what you're looking for/i.test(
      `${parsed.titleHint ?? ""} ${parsed.text.slice(0, 600)}`,
    )
  ) {
    throw new Error(
      `Portal returned incident/error/WAF page: ${parsed.titleHint ?? "unrecognized error page"}`,
    );
  }

  if (
    (parsed.kind === "RSS" ||
      parsed.kind === "SITEMAP" ||
      parsed.kind === "HTML") &&
    parsed.discoveredLinks.length > 0
  ) {
    const baseHost = new URL(source.officialUrl).hostname.toLowerCase();
    const relevantLinks = parsed.discoveredLinks
      .filter((link) => {
        try {
          const h = new URL(link.url).hostname.toLowerCase();
          const sameDomain = h === baseHost || h.endsWith(`.${baseHost}`);
          const looksRelevant = isOpportunityRelevantLink(
            parsed.kind,
            link.url,
            link.label,
          );
          return sameDomain && looksRelevant;
        } catch {
          return false;
        }
      })
      .slice(0, 5);

    const extraPagination = parsed.paginationLinks.slice(0, 1).map((u) => ({
      url: u,
      label: "Next Page",
    }));

    const finalPathname = new URL(retrieved.finalUrl).pathname;
    const isPortalHomepage = finalPathname === "/" || finalPathname === "";
    const isListingRoot =
      !options.isChildDocument &&
      (source.discoveryStrategy === "HTML_LISTING" ||
        source.discoveryStrategy === "RSS_ATOM" ||
        source.discoveryStrategy === "SITEMAP" ||
        source.discoveryStrategy === "API_JSON" ||
        ((source.sourceType === "OFFICIAL_WEBPAGE" ||
          source.sourceType === "API_FEED") &&
          source.discoveryStrategy !== "DIRECT_DOCUMENT")) &&
      (relevantLinks.length > 0 || isPortalHomepage);

    if (
      parsed.kind === "RSS" ||
      parsed.kind === "SITEMAP" ||
      isListingRoot ||
      (relevantLinks.length > 0 && parsed.text.length < 400)
    ) {
      return {
        status: "NO_CHANGE" as const,
        sourceDocumentId: null,
        extractionId: null,
        opportunityId: null,
        published: false,
        discoveredLinks: [...relevantLinks, ...extraPagination],
      };
    }
  }

  const aiProvider = resolveAiProvider();
  const extracted = preFetchedGrantsGov
    ? preFetchedGrantsGov.payload
    : await aiProvider.extractStructuredOpportunity({
        sourceUrl: retrieved.finalUrl,
        organisationHint: source.organisation,
        categorySlugHint: source.category.slug,
        titleHint: parsed.titleHint ?? null,
        descriptionHint: parsed.descriptionHint ?? null,
        docKind: parsed.kind,
        text: parsed.text,
      });

  const groundingText = preFetchedGrantsGov
    ? preFetchedGrantsGov.rawText
    : [parsed.titleHint, parsed.descriptionHint, parsed.text]
        .filter((s): s is string => typeof s === "string" && s.length > 0)
        .join("\n");

  const verification = await runFiveStageVerification({
    registeredOriginUrl: preFetchedGrantsGov
      ? "https://www.grants.gov"
      : source.officialUrl,
    retrievedUrl: retrieved.finalUrl,
    contentHash: retrieved.contentHash,
    rawText: groundingText,
    needsOcr: parsed.needsOcr,
    payload: extracted,
  });

  const recommended = verification.stage5ConfidenceAssessment.recommendedStatus;
  const newConfidence = verification.stage5ConfidenceAssessment.confidenceScore;

  // Phase 1 will store sourceTimezone directly on SourceRegistry;
  // derive safely from source country until then.
  const sourceTimeZone = defaultTimezoneForCountry(source.countryCode);
  const closeTimeZone = extracted.applicationCloseTimeIST
    ? "Asia/Kolkata"
    : sourceTimeZone;
  const openDate = buildOpenDate(extracted.applicationOpenDate, sourceTimeZone);
  const closeDate = buildDeadlineDate(
    extracted.applicationCloseDate,
    extracted.applicationCloseTimeIST,
    closeTimeZone,
  );

  const result = await prisma.$transaction(async (tx) => {
    const matchedOppId =
      verification.stage4DuplicateDetection.matchedOpportunityId;
    let opportunityId = matchedOppId;
    let isRevision = false;
    let eligibilityChanged = false;
    const isPrimaryOfficial = source.authorityTier === "OFFICIAL_PRIMARY";
    let shouldPublish =
      Boolean(options.autoPublishVerified) &&
      recommended === "VERIFIED" &&
      isPrimaryOfficial;
    let prevPayloadForEvents: ExtractedOpportunityPayload | null = null;
    let effectivePayload: ExtractedOpportunityPayload = extracted;

    // Resolve category dynamically when classification yields a known active category
    let resolvedCategoryId = source.categoryId;
    if (extracted.categorySlug && extracted.categorySlug !== source.category.slug) {
      const classifiedCat = await tx.category.findFirst({
        where: { slug: extracted.categorySlug, isActive: true },
        select: { id: true },
      });
      if (classifiedCat) {
        resolvedCategoryId = classifiedCat.id;
      }
    }

    if (!opportunityId && extracted.title) {
      const opp = await tx.opportunity.create({
        data: {
          title: extracted.title,
          organisation: extracted.organisation ?? source.organisation,
          countryCode: extracted.countryCode ?? source.countryCode,
          categoryId: resolvedCategoryId,
          description:
            extracted.description ??
            `Discovered from official source: ${source.name}`,
          officialSourceUrl:
            extracted.officialNotificationUrl ?? retrieved.finalUrl,
          applicationOpenDate: openDate,
          applicationDeadline: closeDate,
          fee: extracted.fee,
          status: shouldPublish ? "PUBLISHED" : "DRAFT",
          lastVerifiedAt: shouldPublish ? new Date() : null,
          verifiedByAdminId: shouldPublish ? options.adminUserId : null,
          createdByAdminId: options.adminUserId,
        },
      });
      opportunityId = opp.id;

      await recordAdminAuditLog(tx, {
        adminUserId: options.adminUserId,
        action: shouldPublish ? "PUBLISH_OPPORTUNITY" : "CREATE_OPPORTUNITY",
        entityType: "OPPORTUNITY",
        entityId: opp.id,
        details: {
          discoveredByAgent: true,
          sourceRegistryId: source.id,
          authorityTier: source.authorityTier,
          confidenceScore: newConfidence,
        },
      });
    } else if (opportunityId) {
      isRevision = true;
      const previousExtraction = await tx.documentExtraction.findFirst({
        where: { opportunityId },
        orderBy: { createdAt: "desc" },
      });
      const prevPayload = previousExtraction
        ? (previousExtraction.extractedPayload as ExtractedOpportunityPayload)
        : null;
      prevPayloadForEvents = prevPayload;
      const prevConfidence = previousExtraction
        ? Number(previousExtraction.confidenceScore)
        : 0;

      effectivePayload = mergeVerifiedPayload(
        prevPayload,
        extracted,
        prevConfidence,
        newConfidence,
      );

      eligibilityChanged = detectEligibilityChanges(prevPayload, extracted);
      if (eligibilityChanged) {
        // Flag eligibility changes for admin review rather than silently auto-publishing
        shouldPublish = false;
      }

      // Never overwrite verified fields with missing or lower-confidence extraction
      if (shouldPublish && newConfidence >= prevConfidence) {
        const existingOpp = await tx.opportunity.findUnique({
          where: { id: opportunityId },
        });
        if (existingOpp) {
          await tx.opportunity.update({
            where: { id: opportunityId },
            data: {
              description:
                effectivePayload.description ?? existingOpp.description,
              applicationOpenDate: openDate ?? existingOpp.applicationOpenDate,
              applicationDeadline:
                closeDate ?? existingOpp.applicationDeadline,
              fee: effectivePayload.fee ?? existingOpp.fee,
              lastVerifiedAt: new Date(),
              verifiedByAdminId: options.adminUserId,
              status: "PUBLISHED",
            },
          });

          await recordAdminAuditLog(tx, {
            adminUserId: options.adminUserId,
            action: "UPDATE_OPPORTUNITY",
            entityType: "OPPORTUNITY",
            entityId: opportunityId,
            details: {
              revisedByAgent: true,
              sourceRegistryId: source.id,
              contentHash: retrieved.contentHash,
              eligibilityChanged,
            },
          });
        }
      }
    }

    if (!opportunityId) {
      throw new Error(
        "Extraction did not produce a valid title to create an Opportunity record.",
      );
    }

    let sourceDoc = await tx.sourceDocument.findFirst({
      where: {
        opportunityId,
        sourceUrl: retrieved.finalUrl,
      },
      include: {
        versions: {
          orderBy: { version: "desc" },
          take: 1,
        },
      },
    });

    if (!sourceDoc) {
      sourceDoc = await tx.sourceDocument.create({
        data: {
          opportunityId,
          sourceRegistryId: source.id,
          sourceType: retrieved.finalUrl.toLowerCase().endsWith(".pdf")
            ? "OFFICIAL_PDF_NOTICE"
            : source.sourceType,
          title: extracted.title ?? source.name,
          referenceCode: extracted.advertisementNumber,
          sourceUrl: retrieved.finalUrl,
        },
        include: {
          versions: {
            orderBy: { version: "desc" },
            take: 1,
          },
        },
      });
    }

    const previousVersion = sourceDoc.versions[0] ?? null;
    const nextVersionNumber = previousVersion ? previousVersion.version + 1 : 1;

    // Only supersede/outdate a previous version when content bytes actually changed;
    // never break approved RuleSetSource links with identical SHA-256 content.
    if (previousVersion && previousVersion.contentHash !== retrieved.contentHash) {
      await tx.sourceDocumentVersion.update({
        where: { id: previousVersion.id },
        data: { verificationStatus: "OUTDATED" },
      });
    }

    const docVersion = await tx.sourceDocumentVersion.create({
      data: {
        sourceDocumentId: sourceDoc.id,
        version: nextVersionNumber,
        publishedAt: openDate,
        retrievedAt: retrieved.retrievedAt,
        contentHash: retrieved.contentHash,
        archiveRef: retrieved.finalUrl,
        supersedesVersionId: previousVersion?.id ?? null,
        verificationStatus:
          recommended === "VERIFIED" && !eligibilityChanged
            ? "VERIFIED"
            : recommended === "REJECTED"
              ? "CONFLICTING"
              : "PENDING_VERIFICATION",
        verificationEvidence:
          recommended === "VERIFIED" && !eligibilityChanged
            ? `Auto-verified via 5-stage engine (confidence ${newConfidence})`
            : null,
        verifiedByAdminId:
          recommended === "VERIFIED" && !eligibilityChanged
            ? options.adminUserId
            : null,
        verifiedAt:
          recommended === "VERIFIED" && !eligibilityChanged ? new Date() : null,
      },
    });

    const extractionStatus = eligibilityChanged
      ? "NEEDS_REVIEW"
      : shouldPublish
        ? isRevision
          ? "UPDATED"
          : "PUBLISHED"
        : recommended === "REJECTED"
          ? "REJECTED"
          : recommended === "VERIFIED"
            ? isRevision
              ? "UPDATED"
              : "VERIFIED"
            : "NEEDS_REVIEW";

    const extraction = await tx.documentExtraction.create({
      data: {
        sourceDocumentVersionId: docVersion.id,
        opportunityId,
        agentRunId: options.agentRunId ?? null,
        aiProvider: aiProvider.providerId,
        aiModel: aiProvider.modelId,
        extractedPayload: JSON.parse(JSON.stringify(effectivePayload)),
        confidenceScore: newConfidence.toFixed(3),
        verificationStages: JSON.parse(JSON.stringify(verification)),
        status: extractionStatus,
        reviewNotes: eligibilityChanged
          ? "Eligibility criteria changed in revised notification; admin review required."
          : !isPrimaryOfficial
            ? "Discovered via secondary source; official primary verification required before publishing."
            : null,
      },
    });

    const changeEvents = classifyChangeEvents(
      prevPayloadForEvents,
      extracted,
      eligibilityChanged,
    );
    for (const evt of changeEvents) {
      await tx.opportunityChangeEvent.create({
        data: {
          opportunityId,
          sourceDocumentVersionId: docVersion.id,
          changeType: evt.changeType,
          summary: evt.summary,
          details: {
            sourceRegistryId: source.id,
            noticeKind: extracted.noticeKind ?? "NOTIFICATION",
            contentHash: retrieved.contentHash,
            confidenceScore: newConfidence,
          },
        },
      });
    }

    return {
      status: "CREATED" as const,
      sourceDocumentId: sourceDoc.id,
      sourceVersionNumber: nextVersionNumber,
      extractionId: extraction.id,
      opportunityId,
      isRevision,
      published: shouldPublish,
      discoveredLinks:
        parsed.kind === "HTML"
          ? parsed.discoveredLinks
              .filter((l) => isOpportunityRelevantLink("HTML", l.url, l.label))
              .slice(0, 5)
          : ([] as Array<{ url: string; label: string }>),
    };
  });

  return result;
}

/**
 * Runs the autonomous Opportunity Discovery & Monitoring pipeline across active due sources.
 * Uses a PostgreSQL advisory lock to prevent overlapping concurrent workers.
 */
export async function runDiscoveryPipeline(
  options: PipelineOptions & {
    sourceRegistryIds?: string[];
    forceCheck?: boolean;
  },
) {
  const lockRows = await prisma.$queryRaw<Array<{ acquired: boolean }>>`
    SELECT pg_try_advisory_lock(${PIPELINE_ADVISORY_LOCK_KEY}) AS "acquired"
  `;
  if (!lockRows[0]?.acquired) {
    return {
      id: "skipped-locked",
      agentName: "OpportunityIntelligencePipeline",
      triggerType: options.triggerType ?? "MANUAL",
      status: "PARTIAL" as const,
      aiProvider: "skipped",
      sourcesChecked: 0,
      documentsRetrieved: 0,
      extractionsCreated: 0,
      opportunitiesPublished: 0,
      errorsCount: 0,
      summary:
        "Skipped: another intelligence worker already holds the advisory lock.",
      startedAt: new Date(),
      finishedAt: new Date(),
    };
  }

  try {
    const now = options.now ?? new Date();

    const staleCutoff = new Date(now.getTime() - 15 * 60_000);
    await prisma.agentExecutionLog.updateMany({
      where: {
        status: "RUNNING",
        startedAt: { lt: staleCutoff },
      },
      data: {
        status: "FAILED",
        summary: "Marked FAILED after exceeding 15-minute execution timeout.",
        finishedAt: now,
      },
    });

    const activeSources = await prisma.sourceRegistry.findMany({
      where: {
        isActive: true,
        ...(options.sourceRegistryIds
          ? { id: { in: options.sourceRegistryIds } }
          : {}),
      },
      orderBy: { lastCheckedAt: "asc" },
    });

    const dueSources = options.forceCheck
      ? activeSources
      : activeSources.filter((s) => isSourceDue(s, now));

    // Avoid flooding AgentExecutionLog with empty 0-source rows during idle scheduler polls
    if (dueSources.length === 0 && !options.forceCheck) {
      return {
        id: "skipped-no-due-sources",
        agentName: "OpportunityIntelligencePipeline",
        triggerType: options.triggerType ?? "MANUAL",
        status: "SUCCEEDED" as const,
        aiProvider: "idle",
        sourcesChecked: 0,
        documentsRetrieved: 0,
        extractionsCreated: 0,
        opportunitiesPublished: 0,
        errorsCount: 0,
        summary: `No due sources (of ${activeSources.length} active).`,
        startedAt: now,
        finishedAt: now,
      };
    }

    const aiProvider = resolveAiProvider();
    const run = await prisma.agentExecutionLog.create({
      data: {
        agentName: "OpportunityIntelligencePipeline",
        triggerType: options.triggerType ?? "MANUAL",
        status: "RUNNING",
        aiProvider: `${aiProvider.providerId}:${aiProvider.modelId}`,
      },
    });

    let sourcesChecked = 0;
    let documentsRetrieved = 0;
    let extractionsCreated = 0;
    let opportunitiesPublished = 0;
    let errorsCount = 0;

    for (const source of dueSources) {
      sourcesChecked += 1;
      try {
        const outcome = await ingestDocumentUrlForSource(
          source.id,
          source.officialUrl,
          {
            ...options,
            agentRunId: run.id,
          },
        );

        let sourceDocsCreated = 0;

        if (outcome.status === "CREATED") {
          documentsRetrieved += 1;
          extractionsCreated += 1;
          sourceDocsCreated += 1;
          if (outcome.published) {
            opportunitiesPublished += 1;
          }
        }

        for (const link of outcome.discoveredLinks ?? []) {
          try {
            const child = await ingestDocumentUrlForSource(
              source.id,
              link.url,
              {
                ...options,
                agentRunId: run.id,
                isChildDocument: true,
              },
            );
            if (child.status === "CREATED") {
              documentsRetrieved += 1;
              extractionsCreated += 1;
              sourceDocsCreated += 1;
              if (child.published) {
                opportunitiesPublished += 1;
              }
            }
          } catch {
            // Individual linked document failure does not abort portal monitoring
          }
        }

        await prisma.$transaction([
          prisma.sourceCheckLog.create({
            data: {
              sourceRegistryId: source.id,
              agentRunId: run.id,
              status: sourceDocsCreated > 0 ? "SUCCESS" : "NO_CHANGE",
              httpStatus: 200,
              discoveredUrlsCount: sourceDocsCreated,
            },
          }),
          prisma.sourceRegistry.update({
            where: { id: source.id },
            data: {
              lastCheckedAt: now,
              lastSuccessAt: now,
              lastDiscoveredAt:
                sourceDocsCreated > 0 ? now : source.lastDiscoveredAt,
              lastError: null,
              consecutiveFailures: 0,
              nextRetryAt: null,
              reliability: "HIGH",
            },
          }),
        ]);
      } catch (err) {
        errorsCount += 1;
        const failures = source.consecutiveFailures + 1;
        const backoffMinutes = Math.min(24 * 60, 15 * 2 ** (failures - 1));
        const nextRetryAt = new Date(
          now.getTime() + backoffMinutes * 60 * 1000,
        );

        const errMessage =
          err instanceof Error ? err.message : "Unknown source error";
        await prisma.$transaction([
          prisma.sourceCheckLog.create({
            data: {
              sourceRegistryId: source.id,
              agentRunId: run.id,
              status: "FAILED",
              errorMessage: errMessage,
            },
          }),
          prisma.sourceRegistry.update({
            where: { id: source.id },
            data: {
              lastCheckedAt: now,
              lastError: errMessage.slice(0, 500),
              consecutiveFailures: failures,
              nextRetryAt,
              reliability:
                failures >= 5
                  ? "UNRELIABLE"
                  : failures >= 3
                    ? "LOW"
                    : source.reliability,
            },
          }),
        ]);
      }
    }

    await prisma.documentExtraction.updateMany({
      where: {
        status: { in: ["VERIFIED", "PUBLISHED"] },
        opportunity: {
          applicationDeadline: { lt: now },
        },
      },
      data: { status: "EXPIRED" },
    });

    const finalStatus =
      errorsCount === 0
        ? "SUCCEEDED"
        : sourcesChecked === errorsCount && sourcesChecked > 0
          ? "FAILED"
          : "PARTIAL";

    return prisma.agentExecutionLog.update({
      where: { id: run.id },
      data: {
        status: finalStatus,
        sourcesChecked,
        documentsRetrieved,
        extractionsCreated,
        opportunitiesPublished,
        errorsCount,
        summary: `Checked ${sourcesChecked} due source(s) (of ${activeSources.length} active), retrieved ${documentsRetrieved} new doc(s), created ${extractionsCreated} extraction(s), published ${opportunitiesPublished}, errors ${errorsCount}.`,
        finishedAt: new Date(),
      },
    });
  } finally {
    await prisma.$queryRaw`
      SELECT pg_advisory_unlock(${PIPELINE_ADVISORY_LOCK_KEY})
    `;
  }
}
