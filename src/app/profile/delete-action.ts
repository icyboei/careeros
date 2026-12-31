"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { verifyPassword } from "better-auth/crypto";
import type { ProfileActionState } from "@/app/profile/actions";
import { auth } from "@/lib/auth";
import { requireAuthenticatedSession } from "@/lib/auth-guards";
import {
  computeDeletionRetainUntil,
  computeDeletionUserHmac,
  isSessionRecentlyAuthenticated,
} from "@/lib/privacy";
import { prisma } from "@/lib/prisma";

export async function deleteAccountAction(
  _prevState: ProfileActionState,
  formData: FormData,
): Promise<ProfileActionState> {
  const session = await requireAuthenticatedSession();

  if (session.user.role === "ADMIN") {
    return {
      error:
        "Admin accounts cannot be deleted via self-service in this milestone.",
      success: null,
    };
  }

  const confirmation = formData.get("confirmation")?.toString().trim() ?? "";
  if (confirmation !== "DELETE") {
    return {
      error: 'Type "DELETE" exactly to confirm permanent account deletion.',
      success: null,
    };
  }

  const credentialAccount = await prisma.account.findFirst({
    where: {
      userId: session.user.id,
      providerId: "credential",
    },
    select: { password: true },
  });

  if (credentialAccount?.password) {
    const currentPassword = formData.get("currentPassword")?.toString() ?? "";
    if (!currentPassword) {
      return {
        error: "Enter your current password to confirm account deletion.",
        success: null,
      };
    }

    const valid = await verifyPassword({
      hash: credentialAccount.password,
      password: currentPassword,
    });
    if (!valid) {
      return {
        error: "Current password is incorrect.",
        success: null,
      };
    }
  } else if (!isSessionRecentlyAuthenticated(session.session.createdAt)) {
    return {
      error: "Please sign in again recently before deleting your account.",
      success: null,
    };
  }

  const now = new Date();
  const userIdHmac = computeDeletionUserHmac(session.user.id);
  const retainUntil = computeDeletionRetainUntil(now);

  try {
    await prisma.$transaction(async (tx) => {
      await tx.privacyDeletionLog.create({
        data: {
          userIdHmac,
          deletedRole: "USER",
          deletedAt: now,
          retainUntil,
        },
      });

      await tx.user.delete({
        where: { id: session.user.id },
      });
    });
  } catch {
    return {
      error: "Account could not be deleted or was already deleted.",
      success: null,
    };
  }

  try {
    await auth.api.signOut({
      headers: await headers(),
    });
  } catch {
    // Session row is already cascade-deleted; ignore signOut cookie cleanup errors.
  }

  redirect("/");
}
