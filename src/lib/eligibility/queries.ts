import type { RuleSetEvaluationInput } from "@/lib/eligibility/engine/evaluate";
import { prisma } from "@/lib/prisma";

export async function getActiveRuleSetsForOpportunity(
  opportunityId: string,
  now: Date = new Date(),
): Promise<RuleSetEvaluationInput[]> {
  const rows = await prisma.eligibilityRuleSet.findMany({
    where: {
      opportunityId,
      status: "APPROVED",
      effectiveFrom: { lte: now },
      OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }],
    },
    include: {
      sources: {
        include: {
          sourceDocumentVersion: {
            include: { sourceDocument: true },
          },
        },
        orderBy: { precedenceOrder: "asc" },
      },
      criteria: {
        include: {
          provenances: {
            include: {
              sourceDocumentVersion: {
                include: { sourceDocument: true },
              },
            },
          },
        },
        orderBy: { sortOrder: "asc" },
      },
    },
    orderBy: [{ scopeCode: "asc" }, { version: "desc" }],
  });

  return rows.map((rs) => ({
    id: rs.id,
    version: rs.version,
    status: rs.status,
    cycleLabel: rs.cycleLabel,
    scopeCode: rs.scopeCode,
    scopeName: rs.scopeName,
    adapterId: rs.adapterId,
    adapterVersion: rs.adapterVersion,
    applicationOpenAt: rs.applicationOpenAt,
    applicationOpenPrecision: rs.applicationOpenPrecision,
    applicationCloseAt: rs.applicationCloseAt,
    applicationClosePrecision: rs.applicationClosePrecision,
    sources: rs.sources.map((s) => ({
      sourceDocumentId: s.sourceDocumentVersion.sourceDocumentId,
      sourceDocumentVersionId: s.sourceDocumentVersionId,
      role: s.role,
      verificationStatus: s.sourceDocumentVersion.verificationStatus,
      contentHash: s.sourceDocumentVersion.contentHash,
      version: s.sourceDocumentVersion.version,
    })),
    criteria: rs.criteria.map((c) => ({
      id: c.id,
      type: c.type,
      label: c.label,
      mandatory: c.mandatory,
      sortOrder: c.sortOrder,
      config: c.config,
      provenances: c.provenances.map((p) => ({
        sourceDocumentId: p.sourceDocumentVersion.sourceDocumentId,
        sourceDocumentVersionId: p.sourceDocumentVersionId,
        documentTitle: p.sourceDocumentVersion.sourceDocument.title,
        documentVersion: p.sourceDocumentVersion.version,
        contentHash: p.sourceDocumentVersion.contentHash,
        verificationStatus: p.sourceDocumentVersion.verificationStatus,
        pageReference: p.pageReference,
        sectionReference: p.sectionReference,
        tableReference: p.tableReference,
        sourceNote: p.sourceNote,
      })),
    })),
  }));
}

export async function getAdminEligibilityData(opportunityId: string) {
  const [opportunity, sourceDocuments, ruleSets] = await Promise.all([
    prisma.opportunity.findUnique({
      where: { id: opportunityId },
      include: { category: true },
    }),
    prisma.sourceDocument.findMany({
      where: { opportunityId },
      include: {
        versions: {
          include: {
            verifiedByAdmin: { select: { name: true, email: true } },
          },
          orderBy: { version: "desc" },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.eligibilityRuleSet.findMany({
      where: { opportunityId },
      include: {
        sources: {
          include: {
            sourceDocumentVersion: { include: { sourceDocument: true } },
          },
        },
        criteria: {
          include: { provenances: true },
          orderBy: { sortOrder: "asc" },
        },
        approvedByAdmin: { select: { name: true, email: true } },
      },
      orderBy: [{ scopeCode: "asc" }, { version: "desc" }],
    }),
  ]);

  return { opportunity, sourceDocuments, ruleSets };
}
