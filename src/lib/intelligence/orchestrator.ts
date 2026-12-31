import { recordAdminAuditLog } from "@/lib/audit";
import { parseISTDateTimeInput } from "@/lib/dates";
import { resolveAiProvider } from "@/lib/intelligence/ai-provider";
import {
  fetchOfficialDocument,
  parseRetrievedDocument,
  type OcrProvider,
} from "@/lib/intelligence/document-understanding";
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

function buildDeadlineDate(
  dateStr: string | null,
  timeIST: string | null,
): Date | null {
  if (!dateStr) return null;
  const hhmm = timeIST && /^\d{2}:\d{2}$/.test(timeIST) ? timeIST : "23:59";
  try {
    return parseISTDateTimeInput(`${dateStr}T${hhmm}`);
  } catch {
    return null;
  }
}

function buildOpenDate(dateStr: string | null): Date | null {
  if (!dateStr) return null;
  try {
    return parseISTDateTimeInput(`${dateStr}T00:00`);
  } catch {
    return null;
  }
}

export async function ingestDocumentUrlForSource(
  sourceRegistryId: string,
  documentUrl: string,
  options: PipelineOptions & { agentRunId?: string },
) {
  const source = await prisma.sourceRegistry.findUniqueOrThrow({
    where: { id: sourceRegistryId },
    include: { category: true },
  });

  const retrieved = await fetchOfficialDocument(documentUrl);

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

  const parsed = await parseRetrievedDocument(retrieved, options.ocrProvider);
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
          const looksRelevant =
            parsed.kind === "RSS" ||
            link.url.toLowerCase().endsWith(".pdf") ||
            /exam|recruit|notice|notification|advert|scholarship|fellowship|competition|admission|intern|job|career/i.test(
              `${link.url} ${link.label}`,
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

    if (
      parsed.kind === "RSS" ||
      parsed.kind === "SITEMAP" ||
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
  const extracted = await aiProvider.extractStructuredOpportunity({
    sourceUrl: retrieved.finalUrl,
    organisationHint: source.organisation,
    categorySlugHint: source.category.slug,
    text: parsed.text,
  });

  const verification = await runFiveStageVerification({
    registeredOriginUrl: source.officialUrl,
    retrievedUrl: retrieved.finalUrl,
    contentHash: retrieved.contentHash,
    rawText: parsed.text,
    needsOcr: parsed.needsOcr,
    payload: extracted,
  });

  const recommended = verification.stage5ConfidenceAssessment.recommendedStatus;
  const newConfidence = verification.stage5ConfidenceAssessment.confidenceScore;

  const openDate = buildOpenDate(extracted.applicationOpenDate);
  const closeDate = buildDeadlineDate(
    extracted.applicationCloseDate,
    extracted.applicationCloseTimeIST,
  );

  const result = await prisma.$transaction(async (tx) => {
    const matchedOppId =
      verification.stage4DuplicateDetection.matchedOpportunityId;
    let opportunityId = matchedOppId;
    let isRevision = false;
    let eligibilityChanged = false;
    let shouldPublish =
      Boolean(options.autoPublishVerified) && recommended === "VERIFIED";

    if (!opportunityId && extracted.title) {
      const opp = await tx.opportunity.create({
        data: {
          title: extracted.title,
          organisation: extracted.organisation ?? source.organisation,
          countryCode: source.countryCode,
          categoryId: source.categoryId,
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
      const prevConfidence = previousExtraction
        ? Number(previousExtraction.confidenceScore)
        : 0;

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
              description: extracted.description ?? existingOpp.description,
              applicationOpenDate: openDate ?? existingOpp.applicationOpenDate,
              applicationDeadline:
                closeDate ?? existingOpp.applicationDeadline,
              fee: extracted.fee ?? existingOpp.fee,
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

    if (previousVersion) {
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
        extractedPayload: JSON.parse(JSON.stringify(extracted)),
        confidenceScore: newConfidence.toFixed(3),
        verificationStages: JSON.parse(JSON.stringify(verification)),
        status: extractionStatus,
        reviewNotes: eligibilityChanged
          ? "Eligibility criteria changed in revised notification; admin review required."
          : null,
      },
    });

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
              .filter((l) => l.url.toLowerCase().endsWith(".pdf"))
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

    const aiProvider = resolveAiProvider();
    const run = await prisma.agentExecutionLog.create({
      data: {
        agentName: "OpportunityIntelligencePipeline",
        triggerType: options.triggerType ?? "MANUAL",
        status: "RUNNING",
        aiProvider: `${aiProvider.providerId}:${aiProvider.modelId}`,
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

        if (outcome.status === "CREATED") {
          documentsRetrieved += 1;
          extractionsCreated += 1;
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
              },
            );
            if (child.status === "CREATED") {
              documentsRetrieved += 1;
              extractionsCreated += 1;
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
              status: outcome.status === "NO_CHANGE" ? "NO_CHANGE" : "SUCCESS",
              httpStatus: 200,
              discoveredUrlsCount: outcome.status === "CREATED" ? 1 : 0,
            },
          }),
          prisma.sourceRegistry.update({
            where: { id: source.id },
            data: {
              lastCheckedAt: now,
              lastSuccessAt: now,
              lastDiscoveredAt:
                outcome.status === "CREATED" ? now : source.lastDiscoveredAt,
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

        await prisma.$transaction([
          prisma.sourceCheckLog.create({
            data: {
              sourceRegistryId: source.id,
              agentRunId: run.id,
              status: "FAILED",
              errorMessage:
                err instanceof Error ? err.message : "Unknown source error",
            },
          }),
          prisma.sourceRegistry.update({
            where: { id: source.id },
            data: {
              lastCheckedAt: now,
              consecutiveFailures: failures,
              nextRetryAt,
              reliability: failures >= 3 ? "LOW" : source.reliability,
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
