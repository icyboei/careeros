"use server";

import { revalidatePath } from "next/cache";
import { requireAuthenticatedSession } from "@/lib/auth-guards";
import { prisma } from "@/lib/prisma";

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
  revalidatePath("/opportunities");
  revalidatePath(`/opportunities/${opportunityId}`);
  return { saved: true, error: null };
}
