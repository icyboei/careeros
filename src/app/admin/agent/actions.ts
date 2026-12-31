"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/app/admin/opportunities/actions";
import { recordAdminAuditLog } from "@/lib/audit";
import { requireAdminSession } from "@/lib/auth-guards";
import { assertSafePublicHttpUrl } from "@/lib/intelligence/document-understanding";
import { runDiscoveryPipeline } from "@/lib/intelligence/orchestrator";
import { prisma } from "@/lib/prisma";

const registerSourceSchema = z.object({
  name: z.string().trim().min(3).max(200),
  officialUrl: z
    .string()
    .trim()
    .url()
    .refine(
      (u) => u.startsWith("https://") || u.startsWith("http://"),
      "Official URL must use http:// or https://",
    ),
  organisation: z.string().trim().min(2).max(200),
  countryCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/),
  categoryId: z.string().trim().min(1),
  sourceType: z.enum([
    "OFFICIAL_PDF_NOTICE",
    "OFFICIAL_WEBPAGE",
    "NOTICE_AMENDMENT",
    "JOB_POSTING",
    "PROGRAM_HANDBOOK",
    "API_FEED",
  ]),
  monitoringFrequencyMinutes: z.coerce.number().int().min(15).max(43200),
});

export async function registerSourceAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdminSession();

  const parsed = registerSourceSchema.safeParse({
    name: formData.get("name")?.toString() ?? "",
    officialUrl: formData.get("officialUrl")?.toString() ?? "",
    organisation: formData.get("organisation")?.toString() ?? "",
    countryCode: formData.get("countryCode")?.toString() || "IN",
    categoryId: formData.get("categoryId")?.toString() ?? "",
    sourceType: formData.get("sourceType")?.toString() ?? "OFFICIAL_PDF_NOTICE",
    monitoringFrequencyMinutes:
      formData.get("monitoringFrequencyMinutes")?.toString() ?? "1440",
  });

  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid source details.",
      success: null,
    };
  }

  try {
    await assertSafePublicHttpUrl(parsed.data.officialUrl, false);
    await prisma.sourceRegistry.create({
      data: parsed.data,
    });
  } catch (err) {
    return {
      error:
        err instanceof Error && err.message.startsWith("Blocked")
          ? err.message
          : "A source with this official URL is already registered or URL is invalid.",
      success: null,
    };
  }

  revalidatePath("/admin/agent");
  return { error: null, success: "Official source registered." };
}

export async function toggleSourceActiveAction(
  sourceId: string,
): Promise<ActionState> {
  await requireAdminSession();
  const src = await prisma.sourceRegistry.findUnique({
    where: { id: sourceId },
    select: { isActive: true },
  });
  if (!src) {
    return { error: "Source not found.", success: null };
  }

  await prisma.sourceRegistry.update({
    where: { id: sourceId },
    data: { isActive: !src.isActive, nextRetryAt: null },
  });

  revalidatePath("/admin/agent");
  return {
    error: null,
    success: src.isActive ? "Source disabled." : "Source enabled.",
  };
}

export async function triggerManualSyncAction(): Promise<ActionState> {
  const session = await requireAdminSession();

  const run = await runDiscoveryPipeline({
    adminUserId: session.user.id,
    triggerType: "MANUAL",
    autoPublishVerified: true,
    forceCheck: true,
  });

  revalidatePath("/admin/agent");
  revalidatePath("/admin/opportunities");
  revalidatePath("/opportunities");

  return {
    error: null,
    success: run.summary ?? "Agent synchronization completed.",
  };
}

export async function reviewExtractionAction(
  extractionId: string,
  decision: "APPROVE" | "REJECT",
): Promise<ActionState> {
  const session = await requireAdminSession();

  const extraction = await prisma.documentExtraction.findUnique({
    where: { id: extractionId },
    include: { sourceDocumentVersion: true },
  });

  if (!extraction) {
    return { error: "Extraction not found.", success: null };
  }

  const now = new Date();

  await prisma.$transaction(async (tx) => {
    if (decision === "APPROVE") {
      await tx.sourceDocumentVersion.update({
        where: { id: extraction.sourceDocumentVersionId },
        data: {
          verificationStatus: "VERIFIED",
          verificationEvidence: "Approved by admin via Intelligence Dashboard.",
          verifiedByAdminId: session.user.id,
          verifiedAt: now,
        },
      });

      if (extraction.opportunityId) {
        await tx.opportunity.update({
          where: { id: extraction.opportunityId },
          data: {
            status: "PUBLISHED",
            verifiedByAdminId: session.user.id,
            lastVerifiedAt: now,
          },
        });

        await recordAdminAuditLog(tx, {
          adminUserId: session.user.id,
          action: "PUBLISH_OPPORTUNITY",
          entityType: "OPPORTUNITY",
          entityId: extraction.opportunityId,
          details: { extractionId, approvedFromDashboard: true },
        });
      }

      await tx.documentExtraction.update({
        where: { id: extraction.id },
        data: {
          status: "PUBLISHED",
          reviewedByAdminId: session.user.id,
          reviewedAt: now,
        },
      });
    } else {
      await tx.documentExtraction.update({
        where: { id: extraction.id },
        data: {
          status: "REJECTED",
          reviewedByAdminId: session.user.id,
          reviewedAt: now,
        },
      });
    }
  });

  revalidatePath("/admin/agent");
  revalidatePath("/admin/opportunities");
  revalidatePath("/opportunities");

  return {
    error: null,
    success:
      decision === "APPROVE"
        ? "Extraction approved and opportunity published."
        : "Extraction rejected.",
  };
}
