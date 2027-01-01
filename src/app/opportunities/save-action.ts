"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/lib/auth-guards";
import { prisma } from "@/lib/prisma";

const updateSavedSchema = z.object({
  opportunityId: z.string().trim().min(1),
  progressStatus: z.enum([
    "SAVED",
    "PLANNING",
    "PREPARING",
    "APPLIED",
    "SUBMITTED",
    "RESULT_AWAITED",
    "COMPLETED",
    "ARCHIVED",
  ]),
  personalNotes: z.string().trim().max(2000).optional(),
});

export async function updateSavedOpportunityAction(
  _prevState: { error: string | null; success: string | null },
  formData: FormData,
): Promise<{ error: string | null; success: string | null }> {
  const session = await requireAuthenticatedSession();
  const parsed = updateSavedSchema.safeParse({
    opportunityId: formData.get("opportunityId")?.toString() ?? "",
    progressStatus: formData.get("progressStatus")?.toString() ?? "SAVED",
    personalNotes: formData.get("personalNotes")?.toString() ?? "",
  });

  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid saved entry update.",
      success: null,
    };
  }

  const existing = await prisma.savedOpportunity.findUnique({
    where: {
      userId_opportunityId: {
        userId: session.user.id,
        opportunityId: parsed.data.opportunityId,
      },
    },
    select: { id: true },
  });

  if (!existing) {
    return { error: "Saved opportunity not found.", success: null };
  }

  await prisma.savedOpportunity.update({
    where: { id: existing.id },
    data: {
      progressStatus: parsed.data.progressStatus,
      personalNotes: parsed.data.personalNotes || null,
    },
  });

  revalidatePath("/saved");
  revalidatePath("/opportunities");
  return { error: null, success: "Progress and notes saved." };
}

export async function toggleSaveOpportunityAction(
  opportunityId: string,
): Promise<{ saved: boolean; error: string | null }> {
  const session = await requireAuthenticatedSession();

  const published = await prisma.opportunity.findFirst({
    where: {
      id: opportunityId,
      status: "PUBLISHED",
      ...(process.env.NODE_ENV === "production" ? { isTestData: false } : {}),
    },
    select: { id: true },
  });

  if (!published) {
    return { saved: false, error: "Published opportunity not found." };
  }

  const existing = await prisma.savedOpportunity.findUnique({
    where: {
      userId_opportunityId: {
        userId: session.user.id,
        opportunityId,
      },
    },
    select: { id: true },
  });

  if (existing) {
    await prisma.savedOpportunity.delete({
      where: { id: existing.id },
    });
    revalidatePath("/saved");
    revalidatePath("/opportunities");
    revalidatePath(`/opportunities/${opportunityId}`);
    return { saved: false, error: null };
  }

  await prisma.savedOpportunity.create({
    data: {
      userId: session.user.id,
      opportunityId,
    },
  });
  revalidatePath("/saved");
  revalidatePath("/opportunities");
  revalidatePath(`/opportunities/${opportunityId}`);
  return { saved: true, error: null };
}
