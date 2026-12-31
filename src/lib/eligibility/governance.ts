import { Prisma } from "@/generated/prisma/client";
import { recordAdminAuditLog } from "@/lib/audit";
import { resolveAdapter } from "@/lib/eligibility/adapters/registry";
import { prisma } from "@/lib/prisma";

export class RuleGovernanceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RuleGovernanceError";
  }
}

export async function verifySourceDocumentVersionInDb(
  versionId: string,
  adminUserId: string,
  verificationEvidence: string,
) {
  const evidence = verificationEvidence.trim();
  if (evidence.length < 10) {
    throw new RuleGovernanceError(
      "Verification evidence (at least 10 characters, e.g. checksum/portal check note) is required.",
    );
  }

  return prisma.$transaction(async (tx) => {
    const version = await tx.sourceDocumentVersion.findUnique({
      where: { id: versionId },
    });
    if (!version) {
      throw new RuleGovernanceError("Source document version not found.");
    }
    if (!/^[a-f0-9]{64}$/i.test(version.contentHash)) {
      throw new RuleGovernanceError(
        "Source document version must have a valid SHA-256 contentHash before verification.",
      );
    }

    const updated = await tx.sourceDocumentVersion.update({
      where: { id: versionId },
      data: {
        verificationStatus: "VERIFIED",
        verificationEvidence: evidence,
        verifiedByAdminId: adminUserId,
        verifiedAt: new Date(),
      },
    });

    await recordAdminAuditLog(tx, {
      adminUserId,
      action: "VERIFY_SOURCE_VERSION",
      entityType: "SOURCE_DOCUMENT",
      entityId: version.sourceDocumentId,
      details: {
        versionId,
        version: version.version,
        contentHash: version.contentHash,
        verificationEvidence: evidence,
      },
    });

    return updated;
  });
}

export async function updateSourceVerificationStatusInDb(
  versionId: string,
  adminUserId: string,
  status: "OUTDATED" | "CONFLICTING" | "REVOKED",
  note: string,
) {
  return prisma.$transaction(async (tx) => {
    const version = await tx.sourceDocumentVersion.findUnique({
      where: { id: versionId },
    });
    if (!version) {
      throw new RuleGovernanceError("Source document version not found.");
    }

    const updated = await tx.sourceDocumentVersion.update({
      where: { id: versionId },
      data: { verificationStatus: status },
    });

    await recordAdminAuditLog(tx, {
      adminUserId,
      action: "UPDATE_SOURCE_STATUS",
      entityType: "SOURCE_DOCUMENT",
      entityId: version.sourceDocumentId,
      details: { versionId, status, note: note.trim() },
    });

    return updated;
  });
}

/**
 * Transactionally approves a DRAFT EligibilityRuleSet using Serializable isolation
 * and a row lock on the parent Opportunity to prevent concurrent overlapping approvals.
 */
export async function approveRuleSetInDb(
  ruleSetId: string,
  adminUserId: string,
) {
  const now = new Date();

  return prisma.$transaction(
    async (tx) => {
      const ruleSet = await tx.eligibilityRuleSet.findUnique({
        where: { id: ruleSetId },
        include: {
          sources: {
            include: { sourceDocumentVersion: true },
          },
          criteria: {
            include: { provenances: true },
          },
        },
      });

      if (!ruleSet) {
        throw new RuleGovernanceError("Rule set not found.");
      }

      // Row-level lock on parent opportunity to serialize concurrent scope approvals
      await tx.$executeRaw`SELECT id FROM "opportunity" WHERE id = ${ruleSet.opportunityId} FOR UPDATE`;

      if (ruleSet.status !== "DRAFT") {
        throw new RuleGovernanceError(
          `Only DRAFT rule sets can be approved (current status: ${ruleSet.status}).`,
        );
      }

      if (ruleSet.criteria.length === 0) {
        throw new RuleGovernanceError(
          "Add at least one criterion before approving a rule set.",
        );
      }

      const missingProvenance = ruleSet.criteria.find(
        (c) => c.provenances.length === 0,
      );
      if (missingProvenance) {
        throw new RuleGovernanceError(
          `Criterion "${missingProvenance.label}" is missing source provenance.`,
        );
      }

      if (ruleSet.sources.length === 0) {
        throw new RuleGovernanceError(
          "Link at least one verified source document version before approving.",
        );
      }

      const unverifiedGoverning = ruleSet.sources.find(
        (s) =>
          s.role !== "SUPPLEMENTARY" &&
          s.sourceDocumentVersion.verificationStatus !== "VERIFIED",
      );
      if (unverifiedGoverning) {
        throw new RuleGovernanceError(
          `Governing source version is ${unverifiedGoverning.sourceDocumentVersion.verificationStatus}. All PRIMARY and AMENDMENT sources must be VERIFIED.`,
        );
      }

      const adapter = resolveAdapter(
        ruleSet.adapterId,
        ruleSet.adapterVersion,
      );
      if (!adapter) {
        throw new RuleGovernanceError(
          `Unknown adapter ${ruleSet.adapterId}@${ruleSet.adapterVersion}.`,
        );
      }

      const validation = adapter.validateRuleSetConfig({
        scopeCode: ruleSet.scopeCode,
        criteria: ruleSet.criteria,
      });
      if (!validation.ok) {
        throw new RuleGovernanceError(
          validation.error ?? "Rule set failed adapter validation.",
        );
      }

      // Supersede any existing APPROVED rule sets for the same (opportunityId, scopeCode)
      await tx.eligibilityRuleSet.updateMany({
        where: {
          opportunityId: ruleSet.opportunityId,
          scopeCode: ruleSet.scopeCode,
          status: "APPROVED",
          id: { not: ruleSet.id },
        },
        data: {
          status: "SUPERSEDED",
          effectiveTo: ruleSet.effectiveFrom,
        },
      });

      const approved = await tx.eligibilityRuleSet.update({
        where: { id: ruleSet.id },
        data: {
          status: "APPROVED",
          approvedByAdminId: adminUserId,
          approvedAt: now,
        },
      });

      await recordAdminAuditLog(tx, {
        adminUserId,
        action: "APPROVE_RULE_SET",
        entityType: "ELIGIBILITY_RULE_SET",
        entityId: ruleSet.id,
        details: {
          opportunityId: ruleSet.opportunityId,
          scopeCode: ruleSet.scopeCode,
          version: ruleSet.version,
          adapterId: ruleSet.adapterId,
          adapterVersion: ruleSet.adapterVersion,
        },
      });

      return approved;
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    },
  );
}
