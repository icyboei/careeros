import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { GraduationCapDoodle } from "@/components/brand/doodles";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getServerSession } from "@/lib/auth-guards";
import { formatISTDateTime } from "@/lib/dates";
import {
  classifyOpportunityLifecycle,
  evaluatePublishedOpportunitiesForUser,
  mapOutcomeToDisplayLabel,
} from "@/lib/opportunity-intelligence-view";
import { getPublishedOpportunities } from "@/lib/opportunity-queries";
import { prisma } from "@/lib/prisma";

function labelBadgeClass(label: string) {
  switch (label) {
    case "Eligible":
      return "border-emerald-200 bg-emerald-50 text-emerald-800";
    case "Not eligible":
      return "border-rose-200 bg-rose-50 text-rose-800";
    case "Potentially eligible":
    case "Insufficient information":
      return "border-amber-200 bg-amber-50 text-amber-800";
    default:
      return "border-slate-200 bg-slate-100 text-slate-700";
  }
}

async function EligibilityContent() {
  await connection();
  const now = new Date();
  const session = await getServerSession();

  if (!session) {
    return (
      <Card className="border-stone-200 bg-white shadow-xs">
        <CardContent className="flex flex-col items-center py-12 text-center">
          <GraduationCapDoodle className="h-16 w-16" />
          <h2 className="mt-4 text-lg font-semibold text-slate-900">
            Sign in to check your personal eligibility
          </h2>
          <p className="mt-1 max-w-md text-sm text-slate-600">
            Our deterministic engine matches your qualifications, date of birth,
            experience, and preferences against verified official rule sets —
            never guessing from an examination name alone.
          </p>
          <div className="mt-5 flex gap-3">
            <Link href="/sign-in">
              <Button className="bg-teal-700 text-white hover:bg-teal-800">
                Sign in
              </Button>
            </Link>
            <Link href="/opportunities">
              <Button variant="outline">Browse without profile</Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  const [profile, opportunities] = await Promise.all([
    prisma.userProfile.findUnique({ where: { userId: session.user.id } }),
    getPublishedOpportunities({ sort: "recent", now }),
  ]);

  const evalMap = await evaluatePublishedOpportunitiesForUser(
    session.user.id,
    opportunities.map((o) => o.id),
    now,
  );

  const missingProfileItems: string[] = [];
  if (!profile) {
    missingProfileItems.push(
      "Education level, degree, branch, marks, and location",
    );
  } else {
    if (!profile.nationality) missingProfileItems.push("Nationality");
    if (profile.workExperienceMonths === null) {
      missingProfileItems.push("Work experience");
    }
    if (profile.skills.length === 0) missingProfileItems.push("Skills");
    if (profile.preferredCountries.length === 0) {
      missingProfileItems.push("Preferred countries");
    }
  }

  return (
    <div className="space-y-6">
      <Card className="border-stone-200 bg-white shadow-xs">
        <CardHeader className="flex flex-wrap items-start justify-between gap-4 sm:flex-row">
          <div className="space-y-1">
            <CardTitle className="text-lg">Your Profile Summary</CardTitle>
            <CardDescription>
              {profile
                ? `${profile.educationLevel} • ${profile.degree} (${profile.branch}) • Class of ${profile.graduationYear}`
                : "No education profile saved yet."}
            </CardDescription>
          </div>
          <Link href="/profile">
            <Button variant="outline" size="sm">
              {profile ? "Edit profile & consent" : "Complete profile"}
            </Button>
          </Link>
        </CardHeader>
        {missingProfileItems.length > 0 && (
          <CardContent className="pt-0">
            <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
              <strong>Missing optional/helpful details:</strong>{" "}
              {missingProfileItems.join(", ")}. Complete them to reduce{" "}
              <em>Insufficient information</em> results.
            </div>
          </CardContent>
        )}
      </Card>

      <div className="space-y-4">
        {opportunities.length === 0 ? (
          <Card className="border-stone-200 bg-white shadow-xs">
            <CardContent className="flex flex-col items-center py-10 text-center">
              <GraduationCapDoodle className="h-14 w-14" />
              <p className="mt-2 text-sm font-medium text-slate-900">
                No published opportunities to evaluate yet
              </p>
            </CardContent>
          </Card>
        ) : (
          opportunities.map((opp) => {
            const ev = evalMap.get(opp.id);
            const displayLabel = ev
              ? mapOutcomeToDisplayLabel(ev)
              : "Eligibility requires manual confirmation";
            const lifecycle = classifyOpportunityLifecycle(
              {
                applicationOpenDate: opp.applicationOpenDate,
                applicationDeadline: opp.applicationDeadline,
                latestExtractionStatus:
                  opp.documentExtractions[0]?.status ?? null,
              },
              now,
            );
            return (
              <Card
                key={opp.id}
                className="border-stone-200 bg-white shadow-xs"
              >
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">
                        <Link
                          href={`/opportunities/${opp.id}`}
                          className="hover:underline"
                        >
                          {opp.title}
                        </Link>
                      </CardTitle>
                      <CardDescription>
                        {opp.organisation} • {opp.category.name} •{" "}
                        {opp.countryCode} • Deadline (IST):{" "}
                        {formatISTDateTime(opp.applicationDeadline)}
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">
                        {lifecycle.replace("_", " ")}
                      </Badge>
                      <span
                        className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-medium ${labelBadgeClass(displayLabel)}`}
                      >
                        {displayLabel}
                      </span>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2 text-xs text-slate-600">
                  <p>
                    {ev
                      ? ev.summaryReason
                      : "No approved structured rule set is published for this opportunity yet; review the official notification directly."}
                  </p>
                  {ev && ev.criterionOutcomes.length > 0 && (
                    <div className="grid gap-1.5 pt-1 sm:grid-cols-2">
                      {ev.criterionOutcomes.map((c) => (
                        <div
                          key={c.criterionId}
                          className="rounded-md border border-stone-100 bg-stone-50/70 px-2.5 py-1.5"
                        >
                          <span className="font-medium text-slate-800">
                            {c.label}:
                          </span>{" "}
                          <span>{c.status}</span> — {c.explanation}
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    {opp.officialSourceUrl && (
                      <a
                        href={opp.officialSourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-teal-800 underline hover:text-teal-950"
                      >
                        Official Source
                      </a>
                    )}
                    <Link
                      href={`/assistant?opportunityId=${opp.id}`}
                      className="font-medium text-slate-700 underline hover:text-slate-900"
                    >
                      Ask Assistant to explain
                    </Link>
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}

export default function EligibilityPage() {
  return (
    <AppShell activeNav="eligibility">
      <div className="space-y-6">
        <header className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            My Eligibility
          </h1>
          <p className="text-sm text-slate-600">
            Deterministic, rule-by-rule eligibility checks with transparent
            explanations and missing-information prompts.
          </p>
        </header>
        <Suspense
          fallback={
            <p className="py-12 text-center text-sm text-slate-500">
              Evaluating eligibility...
            </p>
          }
        >
          <EligibilityContent />
        </Suspense>
      </div>
    </AppShell>
  );
}
