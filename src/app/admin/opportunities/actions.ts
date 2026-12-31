"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { APP_CONFIG } from "@/config/app";
import { recordAdminAuditLog } from "@/lib/audit";
import { requireAdminSession } from "@/lib/auth-guards";
import { parseISTDateTimeInput } from "@/lib/dates";
import {
  canPublishOpportunity,
  hasMaterialChanges,
  opportunityInputSchema,
} from "@/lib/opportunities";
import { prisma } from "@/lib/prisma";

export interface ActionState {
  error: string | null;
  success: string | null;
}

function parseFormToOpportunityInput(formData: FormData) {
  let openDate: Date | null = null;
  let deadlineDate: Date | null = null;

  try {
    openDate = parseISTDateTimeInput(
      formData.get("applicationOpenDate")?.toString(),
    );
    deadlineDate = parseISTDateTimeInput(
      formData.get("applicationDeadline")?.toString(),
    );
  } catch (err) {
    return {
      success: false as const,
      error: err instanceof Error ? err.message : "Invalid date format.",
    };
  }

  const parsed = opportunityInputSchema.safeParse({
    title: formData.get("title")?.toString() ?? "",
    organisation: formData.get("organisation")?.toString() ?? "",
    countryCode:
      formData.get("countryCode")?.toString() || APP_CONFIG.defaultCountryCode,
    categoryId: formData.get("categoryId")?.toString() ?? "",
    description: formData.get("description")?.toString() ?? "",
    officialSourceUrl: formData.get("officialSourceUrl")?.toString() ?? "",
    applicationOpenDate: openDate,
    applicationDeadline: deadlineDate,
    fee: formData.get("fee")?.toString() ?? "",
  });

  if (!parsed.success) {
    return {
      success: false as const,
      error: parsed.error.issues[0]?.message ?? "Invalid opportunity details.",
    };
  }

  return { success: true as const, data: parsed.data };
}

export async function createOpportunityAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const session = await requireAdminSession();

  const parsed = parseFormToOpportunityInput(formData);
  if (!parsed.success) {
    return { error: parsed.error, success: null };
  }

  const category = await prisma.category.findFirst({
    where: { id: parsed.data.categoryId, isActive: true },
    select: { id: true },
  });
  if (!category) {
    return { error: "Selected category is invalid or inactive.", success: null };
  }

  const created = await prisma.$transaction(async (tx) => {
    const opp = await tx.opportunity.create({
      data: {
        ...parsed.data,
        status: "DRAFT",
        createdByAdminId: session.user.id,
      },
    });

    await recordAdminAuditLog(tx, {
      adminUserId: session.user.id,
      action: "CREATE_OPPORTUNITY",
      entityType: "OPPORTUNITY",
      entityId: opp.id,
      details: {
        title: opp.title,
        organisation: opp.organisation,
        countryCode: opp.countryCode,
        categoryId: opp.categoryId,
      },
    });

    return opp;
  });

  revalidatePath("/admin/opportunities");
  redirect(`/admin/opportunities/${created.id}`);
}

export async function updateOpportunityAction(
  id: string,
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const session = await requireAdminSession();

  const existing = await prisma.opportunity.findUnique({ where: { id } });
  if (!existing) {
    return { error: "Opportunity not found.", success: null };
  }

  const parsed = parseFormToOpportunityInput(formData);
  if (!parsed.success) {
    return { error: parsed.error, success: null };
  }

  const category = await prisma.category.findFirst({
    where: { id: parsed.data.categoryId, isActive: true },
    select: { id: true },
  });
  if (!category) {
    return { error: "Selected category is invalid or inactive.", success: null };
  }

  const materialChanged = hasMaterialChanges(existing, parsed.data);
  if (!materialChanged) {
    return { error: null, success: "No changes detected." };
  }

  const wasPublished = existing.status === "PUBLISHED";
  const hadVerification = Boolean(
    existing.verifiedByAdminId || existing.lastVerifiedAt,
  );

  await prisma.$transaction(async (tx) => {
    await tx.opportunity.update({
      where: { id },
      data: {
        ...parsed.data,
        verifiedByAdminId: null,
        lastVerifiedAt: null,
        status: wasPublished ? "DRAFT" : existing.status,
      },
    });

    await recordAdminAuditLog(tx, {
      adminUserId: session.user.id,
      action: "UPDATE_OPPORTUNITY",
      entityType: "OPPORTUNITY",
      entityId: id,
      details: {
        verificationInvalidated: hadVerification,
        revertedToDraftFromPublished: wasPublished,
      },
    });
  });

  revalidatePath("/admin/opportunities");
  revalidatePath(`/admin/opportunities/${id}`);
  revalidatePath("/opportunities");
  revalidatePath(`/opportunities/${id}`);

  if (wasPublished) {
    return {
      error: null,
      success:
        "Changes saved. Previous verification was cleared and status reverted to Draft; re-verify and publish to make it public again.",
    };
  }

  return {
    error: null,
    success: hadVerification
      ? "Changes saved. Previous verification was cleared because material fields changed."
      : "Draft updated.",
  };
}

export async function verifyOpportunityAction(
  id: string,
): Promise<ActionState> {
  const session = await requireAdminSession();

  const existing = await prisma.opportunity.findUnique({ where: { id } });
  if (!existing) {
    return { error: "Opportunity not found.", success: null };
  }
  if (existing.status === "ARCHIVED") {
    return {
      error: "Restore an archived opportunity to draft before verifying.",
      success: null,
    };
  }
  if (
    !existing.officialSourceUrl ||
    existing.officialSourceUrl.trim().length === 0
  ) {
    return {
      error:
        "Cannot mark as verified without an official source URL. Save an official source URL first.",
      success: null,
    };
  }

  const verifiedAt = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.opportunity.update({
      where: { id },
      data: {
        verifiedByAdminId: session.user.id,
        lastVerifiedAt: verifiedAt,
      },
    });

    await recordAdminAuditLog(tx, {
      adminUserId: session.user.id,
      action: "VERIFY_OPPORTUNITY",
      entityType: "OPPORTUNITY",
      entityId: id,
      details: {
        officialSourceUrl: existing.officialSourceUrl,
        verifiedAt: verifiedAt.toISOString(),
      },
    });
  });

  revalidatePath("/admin/opportunities");
  revalidatePath(`/admin/opportunities/${id}`);
  revalidatePath(`/opportunities/${id}`);

  return {
    error: null,
    success: "Opportunity marked as verified against the official source.",
  };
}

export async function publishOpportunityAction(
  id: string,
): Promise<ActionState> {
  const session = await requireAdminSession();

  const existing = await prisma.opportunity.findUnique({ where: { id } });
  if (!existing) {
    return { error: "Opportunity not found.", success: null };
  }

  const check = canPublishOpportunity(existing);
  if (!check.ok) {
    return { error: check.reason, success: null };
  }

  await prisma.$transaction(async (tx) => {
    await tx.opportunity.update({
      where: { id },
      data: { status: "PUBLISHED" },
    });

    await recordAdminAuditLog(tx, {
      adminUserId: session.user.id,
      action: "PUBLISH_OPPORTUNITY",
      entityType: "OPPORTUNITY",
      entityId: id,
      details: {
        verifiedByAdminId: existing.verifiedByAdminId,
        lastVerifiedAt: existing.lastVerifiedAt?.toISOString() ?? null,
      },
    });
  });

  revalidatePath("/admin/opportunities");
  revalidatePath(`/admin/opportunities/${id}`);
  revalidatePath("/opportunities");
  revalidatePath(`/opportunities/${id}`);

  return { error: null, success: "Opportunity published." };
}

export async function archiveOpportunityAction(
  id: string,
): Promise<ActionState> {
  const session = await requireAdminSession();

  const existing = await prisma.opportunity.findUnique({ where: { id } });
  if (!existing) {
    return { error: "Opportunity not found.", success: null };
  }

  await prisma.$transaction(async (tx) => {
    await tx.opportunity.update({
      where: { id },
      data: { status: "ARCHIVED" },
    });

    await recordAdminAuditLog(tx, {
      adminUserId: session.user.id,
      action: "ARCHIVE_OPPORTUNITY",
      entityType: "OPPORTUNITY",
      entityId: id,
      details: { previousStatus: existing.status },
    });
  });

  revalidatePath("/admin/opportunities");
  revalidatePath(`/admin/opportunities/${id}`);
  revalidatePath("/opportunities");
  revalidatePath(`/opportunities/${id}`);

  return { error: null, success: "Opportunity archived." };
}

export async function restoreDraftOpportunityAction(
  id: string,
): Promise<ActionState> {
  const session = await requireAdminSession();

  const existing = await prisma.opportunity.findUnique({ where: { id } });
  if (!existing) {
    return { error: "Opportunity not found.", success: null };
  }

  await prisma.$transaction(async (tx) => {
    await tx.opportunity.update({
      where: { id },
      data: { status: "DRAFT" },
    });

    await recordAdminAuditLog(tx, {
      adminUserId: session.user.id,
      action: "RESTORE_OPPORTUNITY_TO_DRAFT",
      entityType: "OPPORTUNITY",
      entityId: id,
      details: { previousStatus: existing.status },
    });
  });

  revalidatePath("/admin/opportunities");
  revalidatePath(`/admin/opportunities/${id}`);
  revalidatePath("/opportunities");
  revalidatePath(`/opportunities/${id}`);

  return { error: null, success: "Opportunity restored to draft." };
}
