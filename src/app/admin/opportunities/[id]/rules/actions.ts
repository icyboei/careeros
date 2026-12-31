"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/app/admin/opportunities/actions";
import { recordAdminAuditLog } from "@/lib/audit";
import { requireAdminSession } from "@/lib/auth-guards";
import {
  approveRuleSetInDb,
  RuleGovernanceError,
  updateSourceVerificationStatusInDb,
  verifySourceDocumentVersionInDb,
} from "@/lib/eligibility/governance";
import { prisma } from "@/lib/prisma";

const createSourceSchema = z.object({
  sourceType: z.enum([
    "OFFICIAL_PDF_NOTICE",
    "OFFICIAL_WEBPAGE",
    "NOTICE_AMENDMENT",
    "JOB_POSTING",
    "PROGRAM_HANDBOOK",
    "API_FEED",
  ]),
  title: z.string().trim().min(3).max(300),
  referenceCode: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .nullable(),
  sourceUrl: z
    .string()
    .trim()
    .url()
    .refine(
      (u) => u.startsWith("https://") || u.startsWith("http://"),
      "URL must use http:// or https://",
    ),
  contentHash: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-f0-9]{64}$/, "SHA-256 content hash must be 64 hex characters."),
  archiveRef: z.string().trim().min(2).max(300),
});

export async function createSourceDocumentAction(
  opportunityId: string,
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdminSession();
  const session = await requireAdminSession();

  const parsed = createSourceSchema.safeParse({
    sourceType: formData.get("sourceType")?.toString() ?? "",
    title: formData.get("title")?.toString() ?? "",
    referenceCode: formData.get("referenceCode")?.toString() ?? "",
    sourceUrl: formData.get("sourceUrl")?.toString() ?? "",
    contentHash: formData.get("contentHash")?.toString() ?? "",
    archiveRef: formData.get("archiveRef")?.toString() ?? "",
  });

  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid source document.",
      success: null,
    };
  }

  await prisma.$transaction(async (tx) => {
    const doc = await tx.sourceDocument.create({
      data: {
        opportunityId,
        sourceType: parsed.data.sourceType,
        title: parsed.data.title,
        referenceCode: parsed.data.referenceCode,
        sourceUrl: parsed.data.sourceUrl,
      },
    });

    await tx.sourceDocumentVersion.create({
      data: {
        sourceDocumentId: doc.id,
        version: 1,
        retrievedAt: new Date(),
        contentHash: parsed.data.contentHash,
        archiveRef: parsed.data.archiveRef,
        verificationStatus: "PENDING_VERIFICATION",
      },
    });

    await recordAdminAuditLog(tx, {
      adminUserId: session.user.id,
      action: "CREATE_SOURCE_DOCUMENT",
      entityType: "SOURCE_DOCUMENT",
      entityId: doc.id,
      details: {
        opportunityId,
        title: doc.title,
        contentHash: parsed.data.contentHash,
      },
    });
  });

  revalidatePath(`/admin/opportunities/${opportunityId}/rules`);
  return {
    error: null,
    success: "Source document registered in PENDING_VERIFICATION status.",
  };
}

export async function verifySourceVersionAction(
  opportunityId: string,
  versionId: string,
  evidence: string,
): Promise<ActionState> {
  const session = await requireAdminSession();
  try {
    await verifySourceDocumentVersionInDb(
      versionId,
      session.user.id,
      evidence,
    );
    revalidatePath(`/admin/opportunities/${opportunityId}/rules`);
    return { error: null, success: "Source document version verified." };
  } catch (err) {
    return {
      error:
        err instanceof RuleGovernanceError
          ? err.message
          : "Could not verify source version.",
      success: null,
    };
  }
}

export async function markSourceStatusAction(
  opportunityId: string,
  versionId: string,
  status: "OUTDATED" | "CONFLICTING" | "REVOKED",
): Promise<ActionState> {
  const session = await requireAdminSession();
  try {
    await updateSourceVerificationStatusInDb(
      versionId,
      session.user.id,
      status,
      `Marked ${status} via admin governance UI`,
    );
    revalidatePath(`/admin/opportunities/${opportunityId}/rules`);
    revalidatePath(`/opportunities/${opportunityId}`);
    return { error: null, success: `Source status updated to ${status}.` };
  } catch (err) {
    return {
      error:
        err instanceof RuleGovernanceError
          ? err.message
          : "Could not update source status.",
      success: null,
    };
  }
}

export async function approveRuleSetAction(
  opportunityId: string,
  ruleSetId: string,
): Promise<ActionState> {
  const session = await requireAdminSession();
  try {
    await approveRuleSetInDb(ruleSetId, session.user.id);
    revalidatePath(`/admin/opportunities/${opportunityId}/rules`);
    revalidatePath(`/opportunities/${opportunityId}`);
    return { error: null, success: "Rule set approved and published." };
  } catch (err) {
    return {
      error:
        err instanceof RuleGovernanceError
          ? err.message
          : "Could not approve rule set.",
      success: null,
    };
  }
}
