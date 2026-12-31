"use server";

import { revalidatePath } from "next/cache";
import { CONSENT_PURPOSES, PRIVACY_CONFIG } from "@/config/privacy";
import { toUTCDateOnly } from "@/lib/age";
import { requireAuthenticatedSession } from "@/lib/auth-guards";
import { hasActiveConsent } from "@/lib/privacy";
import { prisma } from "@/lib/prisma";
import {
  applyOptionalEligibilityConsent,
  parseCsvList,
  profileInputSchema,
} from "@/lib/profile";

export interface ProfileActionState {
  error: string | null;
  success: string | null;
}

export async function updateConsentPreferencesAction(
  _prevState: ProfileActionState,
  formData: FormData,
): Promise<ProfileActionState> {
  const session = await requireAuthenticatedSession();
  const now = new Date();

  const desired: Record<(typeof CONSENT_PURPOSES)[number], boolean> = {
    PROFILE_BASIC: formData.get("consent_PROFILE_BASIC") === "on",
    ELIGIBILITY_OPTIONAL: formData.get("consent_ELIGIBILITY_OPTIONAL") === "on",
    PERSONALIZATION_FUTURE:
      formData.get("consent_PERSONALIZATION_FUTURE") === "on",
    MARKETING_COMMUNICATIONS:
      formData.get("consent_MARKETING_COMMUNICATIONS") === "on",
  };

  await prisma.$transaction(async (tx) => {
    const existingRecords = await tx.consentRecord.findMany({
      where: { userId: session.user.id },
      orderBy: { consentedAt: "desc" },
    });

    for (const purpose of CONSENT_PURPOSES) {
      const currentlyActive = hasActiveConsent(
        existingRecords,
        purpose,
        PRIVACY_CONFIG.noticeVersion,
      );
      const wantGranted = desired[purpose];

      if (wantGranted && !currentlyActive) {
        await tx.consentRecord.create({
          data: {
            userId: session.user.id,
            purpose,
            noticeVersion: PRIVACY_CONFIG.noticeVersion,
            granted: true,
            consentedAt: now,
            withdrawnAt: null,
          },
        });
      } else if (!wantGranted && currentlyActive) {
        await tx.consentRecord.updateMany({
          where: {
            userId: session.user.id,
            purpose,
            granted: true,
            withdrawnAt: null,
          },
          data: {
            withdrawnAt: now,
          },
        });
      }
    }

    if (!desired.ELIGIBILITY_OPTIONAL) {
      await tx.userProfile.updateMany({
        where: { userId: session.user.id },
        data: {
          reservationCategory: null,
          gender: null,
          disabilityStatus: null,
        },
      });
    }
  });

  revalidatePath("/profile");
  return {
    error: null,
    success: "Consent preferences updated.",
  };
}

export async function saveProfileAction(
  _prevState: ProfileActionState,
  formData: FormData,
): Promise<ProfileActionState> {
  const session = await requireAuthenticatedSession();

  const consents = await prisma.consentRecord.findMany({
    where: { userId: session.user.id },
    orderBy: { consentedAt: "desc" },
  });

  const hasBasicConsent = hasActiveConsent(
    consents,
    "PROFILE_BASIC",
    PRIVACY_CONFIG.noticeVersion,
  );
  if (!hasBasicConsent) {
    return {
      error:
        "Please grant Basic Profile consent (current privacy notice) before saving your profile.",
      success: null,
    };
  }

  const hasOptionalEligibilityConsent = hasActiveConsent(
    consents,
    "ELIGIBILITY_OPTIONAL",
    PRIVACY_CONFIG.noticeVersion,
  );

  const rawDisability = formData.get("disabilityStatus")?.toString() ?? "";
  const disabilityStatus =
    rawDisability === "yes" ? true : rawDisability === "no" ? false : null;

  const rawReservation =
    formData.get("reservationCategory")?.toString().trim() || null;
  const rawGender = formData.get("gender")?.toString().trim() || null;

  if (
    !hasOptionalEligibilityConsent &&
    (rawReservation !== null || rawGender !== null || disabilityStatus !== null)
  ) {
    return {
      error:
        "Optional eligibility consent is not active. Grant Optional Eligibility consent or leave those fields blank.",
      success: null,
    };
  }

  const rawExp = formData.get("workExperienceMonths")?.toString().trim() ?? "";

  const parsed = profileInputSchema.safeParse({
    name: formData.get("name")?.toString() ?? "",
    dateOfBirth: formData.get("dateOfBirth")?.toString() ?? "",
    educationLevel: formData.get("educationLevel")?.toString() ?? "",
    degree: formData.get("degree")?.toString() ?? "",
    branch: formData.get("branch")?.toString() ?? "",
    graduationYear: formData.get("graduationYear")?.toString() ?? "",
    currentlyEnrolled: formData.get("currentlyEnrolled") === "on",
    marksType: formData.get("marksType")?.toString() ?? "",
    marksValue: formData.get("marksValue")?.toString() ?? "",
    stateOfDomicile: formData.get("stateOfDomicile")?.toString() ?? "",
    reservationCategory: rawReservation,
    gender: rawGender,
    disabilityStatus,
    nationality: formData.get("nationality")?.toString() ?? null,
    workExperienceMonths: rawExp === "" ? null : Number(rawExp),
    skills: parseCsvList(formData.get("skills")?.toString()),
    preferredCountries: parseCsvList(
      formData.get("preferredCountries")?.toString(),
    ).map((c) => c.toUpperCase()),
    preferredSectors: parseCsvList(
      formData.get("preferredSectors")?.toString(),
    ),
    careerInterests: parseCsvList(formData.get("careerInterests")?.toString()),
  });

  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid profile details.",
      success: null,
    };
  }

  const dobDate = toUTCDateOnly(parsed.data.dateOfBirth);
  if (!dobDate) {
    return { error: "Invalid date of birth.", success: null };
  }

  const optionalFields = applyOptionalEligibilityConsent(
    {
      reservationCategory: parsed.data.reservationCategory,
      gender: parsed.data.gender,
      disabilityStatus: parsed.data.disabilityStatus,
    },
    hasOptionalEligibilityConsent,
  );

  const marksDecimalString = parsed.data.marksValue.toFixed(2);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: session.user.id },
      data: {
        name: parsed.data.name,
        dateOfBirth: dobDate,
      },
    });

    await tx.userProfile.upsert({
      where: { userId: session.user.id },
      create: {
        userId: session.user.id,
        educationLevel: parsed.data.educationLevel,
        degree: parsed.data.degree,
        branch: parsed.data.branch,
        graduationYear: parsed.data.graduationYear,
        currentlyEnrolled: parsed.data.currentlyEnrolled,
        marksType: parsed.data.marksType,
        marksValue: marksDecimalString,
        stateOfDomicile: parsed.data.stateOfDomicile,
        nationality: parsed.data.nationality,
        workExperienceMonths: parsed.data.workExperienceMonths,
        skills: parsed.data.skills,
        preferredCountries: parsed.data.preferredCountries,
        preferredSectors: parsed.data.preferredSectors,
        careerInterests: parsed.data.careerInterests,
        ...optionalFields,
      },
      update: {
        educationLevel: parsed.data.educationLevel,
        degree: parsed.data.degree,
        branch: parsed.data.branch,
        graduationYear: parsed.data.graduationYear,
        currentlyEnrolled: parsed.data.currentlyEnrolled,
        marksType: parsed.data.marksType,
        marksValue: marksDecimalString,
        stateOfDomicile: parsed.data.stateOfDomicile,
        nationality: parsed.data.nationality,
        workExperienceMonths: parsed.data.workExperienceMonths,
        skills: parsed.data.skills,
        preferredCountries: parsed.data.preferredCountries,
        preferredSectors: parsed.data.preferredSectors,
        careerInterests: parsed.data.careerInterests,
        ...optionalFields,
      },
    });
  });

  revalidatePath("/profile");
  revalidatePath("/");
  return {
    error: null,
    success: "Profile saved.",
  };
}
