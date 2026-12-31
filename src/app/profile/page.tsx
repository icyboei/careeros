import { Suspense } from "react";
import Link from "next/link";
import {
  ConsentForm,
  type ConsentSummaryItem,
} from "@/components/profile/consent-form";
import { DeleteAccountForm } from "@/components/profile/delete-account-form";
import { ProfileForm } from "@/components/profile/profile-form";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { APP_CONFIG } from "@/config/app";
import { PRIVACY_CONFIG, type ConsentPurpose } from "@/config/privacy";
import { requireAuthenticatedUser } from "@/lib/auth-guards";
import { formatISTDateTime } from "@/lib/dates";
import { hasActiveConsent } from "@/lib/privacy";
import { prisma } from "@/lib/prisma";

const CONSENT_COPY: Record<
  ConsentPurpose,
  { title: string; description: string }
> = {
  PROFILE_BASIC: {
    title: "Basic Profile & Account (Required to save profile)",
    description:
      "Store your education, marks/CGPA, graduation year, and state of domicile so we can show relevant eligibility criteria.",
  },
  ELIGIBILITY_OPTIONAL: {
    title: "Optional Eligibility Information (Optional)",
    description:
      "Store optional reservation category, gender, and disability (PwBD) status strictly to evaluate relaxations and reservations. Withdrawing stops future processing and clears these optional fields.",
  },
  PERSONALIZATION_FUTURE: {
    title: "Future Personalization (Optional)",
    description:
      "Allow future non-AI filtering preferences based on your saved profile.",
  },
  MARKETING_COMMUNICATIONS: {
    title: "Future Marketing Communications (Optional)",
    description:
      "Allow future optional product updates (no marketing emails or notifications are sent in the current version).",
  },
};

async function ProfileContent() {
  const session = await requireAuthenticatedUser();

  const [user, profile, consents, credentialAccount] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        dateOfBirth: true,
        countryCode: true,
        preferredLanguage: true,
      },
    }),
    prisma.userProfile.findUnique({
      where: { userId: session.user.id },
    }),
    prisma.consentRecord.findMany({
      where: { userId: session.user.id },
      orderBy: { consentedAt: "desc" },
    }),
    prisma.account.findFirst({
      where: { userId: session.user.id, providerId: "credential" },
      select: { password: true },
    }),
  ]);

  if (!user) {
    return null;
  }

  const hasBasicConsent = hasActiveConsent(
    consents,
    "PROFILE_BASIC",
    PRIVACY_CONFIG.noticeVersion,
  );
  const hasOptionalEligibilityConsent = hasActiveConsent(
    consents,
    "ELIGIBILITY_OPTIONAL",
    PRIVACY_CONFIG.noticeVersion,
  );

  const consentItems: ConsentSummaryItem[] = (
    Object.keys(CONSENT_COPY) as ConsentPurpose[]
  ).map((purpose) => {
    const active = hasActiveConsent(
      consents,
      purpose,
      PRIVACY_CONFIG.noticeVersion,
    );
    const latest = consents.find((c) => c.purpose === purpose);
    let lastUpdatedLabel = "Not granted";
    if (latest) {
      if (latest.withdrawnAt) {
        lastUpdatedLabel = `Withdrawn on ${formatISTDateTime(latest.withdrawnAt)}`;
      } else if (latest.granted) {
        lastUpdatedLabel = `Granted (${latest.noticeVersion}) on ${formatISTDateTime(latest.consentedAt)}`;
      }
    }
    return {
      purpose,
      title: CONSENT_COPY[purpose].title,
      description: CONSENT_COPY[purpose].description,
      active,
      lastUpdatedLabel,
    };
  });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Consent Management</CardTitle>
          <CardDescription>
            Review and manage explicit, versioned consent for each processing
            purpose.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ConsentForm
            noticeVersion={PRIVACY_CONFIG.noticeVersion}
            items={consentItems}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Education &amp; Eligibility Profile</CardTitle>
          <CardDescription>
            Keep your details accurate for eligibility checks. We do not collect
            identity numbers or uploaded documents.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ProfileForm
            hasBasicConsent={hasBasicConsent}
            hasOptionalEligibilityConsent={hasOptionalEligibilityConsent}
            initialValues={{
              name: user.name,
              dateOfBirth: user.dateOfBirth.toISOString().slice(0, 10),
              countryCode: user.countryCode,
              preferredLanguage: user.preferredLanguage,
              educationLevel: profile?.educationLevel ?? "UNDERGRADUATE",
              degree: profile?.degree ?? "",
              branch: profile?.branch ?? "",
              graduationYear: profile ? String(profile.graduationYear) : "",
              currentlyEnrolled: profile?.currentlyEnrolled ?? false,
              marksType: profile?.marksType ?? "PERCENTAGE",
              marksValue: profile ? profile.marksValue.toString() : "",
              stateOfDomicile: profile?.stateOfDomicile ?? "",
              reservationCategory: profile?.reservationCategory ?? "",
              gender: profile?.gender ?? "",
              disabilityStatus:
                profile?.disabilityStatus === true
                  ? "yes"
                  : profile?.disabilityStatus === false
                    ? "no"
                    : "",
            }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Portable Data Export</CardTitle>
          <CardDescription>
            Download a JSON copy of your account, profile, and consent records.
            Authentication secrets are never included.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-muted-foreground">
            Rate-limited to {PRIVACY_CONFIG.exportRateLimitMaxRequests} exports
            per {PRIVACY_CONFIG.exportRateLimitWindowSeconds} seconds.
          </p>
          <a href="/api/account/export" download="careeros-data-export.json">
            <Button variant="outline">Download My Data (JSON)</Button>
          </a>
        </CardContent>
      </Card>

      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="text-destructive">Delete Account</CardTitle>
          <CardDescription>
            Permanently erase your account and personal data from{" "}
            {APP_CONFIG.name}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DeleteAccountForm
            isAdmin={user.role === "ADMIN"}
            hasPasswordAccount={Boolean(credentialAccount?.password)}
          />
        </CardContent>
      </Card>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            My Profile &amp; Privacy
          </h1>
          <p className="text-sm text-muted-foreground">
            Manage your education profile, consent preferences, data export, and
            account deletion.
          </p>
        </div>
        <Link href="/">
          <Button variant="outline">Back to {APP_CONFIG.name}</Button>
        </Link>
      </div>

      <Suspense
        fallback={
          <p className="text-sm text-muted-foreground">Loading profile...</p>
        }
      >
        <ProfileContent />
      </Suspense>
    </main>
  );
}
