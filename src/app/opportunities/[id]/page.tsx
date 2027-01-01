import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { DocumentDoodle } from "@/components/brand/doodles";
import { AppShell } from "@/components/layout/app-shell";
import { EligibilityChecker } from "@/components/opportunities/eligibility-checker";
import { SaveOpportunityButton } from "@/components/opportunities/save-opportunity-button";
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
import {
  formatISTDate,
  formatISTDateTime,
  formatOptionalText,
} from "@/lib/dates";
import { getActiveRuleSetsForOpportunity } from "@/lib/eligibility/queries";
import { classifyOpportunityLifecycle } from "@/lib/opportunity-intelligence-view";
import {
  getPublishedOpportunityById,
  getSavedOpportunityIdsForUser,
} from "@/lib/opportunity-queries";

async function OpportunityDetailContent({
  paramsPromise,
}: {
  paramsPromise: Promise<{ id: string }>;
}) {
  await connection();
  const { id } = await paramsPromise;
  const [opportunity, session, activeRuleSets] = await Promise.all([
    getPublishedOpportunityById(id),
    getServerSession(),
    getActiveRuleSetsForOpportunity(id),
  ]);
  const savedIds = session
    ? await getSavedOpportunityIdsForUser(session.user.id)
    : new Set<string>();

  if (!opportunity) {
    notFound();
  }

  const now = new Date();
  const latestExt = opportunity.documentExtractions[0] ?? null;
  const lifecycle = classifyOpportunityLifecycle(
    {
      applicationOpenDate: opportunity.applicationOpenDate,
      applicationDeadline: opportunity.applicationDeadline,
      latestExtractionStatus: latestExt?.status ?? null,
    },
    now,
  );
  const payload = (latestExt?.extractedPayload ?? null) as Record<
    string,
    unknown
  > | null;

  const extraFacts = [
    ["Vacancies", payload?.vacancies],
    ["Advertisement No.", payload?.advertisementNumber],
    ["Educational Qualifications", payload?.educationalQualifications],
    ["Age Relaxation", payload?.ageRelaxation],
    ["Nationality Requirements", payload?.nationalityRequirements],
    ["Experience Requirements", payload?.experienceRequirements],
    ["Physical / Medical Standards", payload?.physicalOrMedicalRequirements],
    ["Examination Dates", payload?.examinationDates],
    ["Admit Card Date", payload?.admitCardDate],
    ["Result Date", payload?.resultDate],
    ["Selection Procedure", payload?.selectionProcedure],
    ["Syllabus Summary", payload?.syllabusSummary],
    ["Required Documents", payload?.requiredDocuments],
  ].filter(
    (entry): entry is [string, string] =>
      typeof entry[1] === "string" && entry[1].trim().length > 0,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/opportunities">
          <Button variant="outline" size="sm">
            Back to Explore
          </Button>
        </Link>
        <Link href={`/assistant?opportunityId=${opportunity.id}`}>
          <Button
            size="sm"
            variant="outline"
            className="border-teal-300 bg-teal-50/60 text-teal-900 hover:bg-teal-50"
          >
            Ask Assistant about this opportunity
          </Button>
        </Link>
      </div>

      <Card className="border-stone-200 bg-white shadow-xs">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <DocumentDoodle className="hidden h-12 w-12 shrink-0 sm:block" />
              <div>
                <CardTitle className="text-2xl text-slate-900">
                  {opportunity.title}
                </CardTitle>
                <CardDescription className="mt-1">
                  {opportunity.organisation} • {opportunity.category.name} •{" "}
                  {opportunity.countryCode}
                </CardDescription>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {session && (
                <SaveOpportunityButton
                  opportunityId={opportunity.id}
                  initialSaved={savedIds.has(opportunity.id)}
                />
              )}
              {lifecycle === "CLOSED" ||
              lifecycle === "EXPIRED" ||
              lifecycle === "WITHDRAWN" ? (
                <Badge variant="destructive">
                  {lifecycle.replace("_", " ")}
                </Badge>
              ) : lifecycle === "OPEN" ? (
                <Badge variant="secondary">Open</Badge>
              ) : lifecycle === "UPCOMING" ? (
                <Badge variant="outline">Upcoming</Badge>
              ) : (
                <Badge variant="outline">Dates Not Stated</Badge>
              )}
              {opportunity.isTestData && (
                <Badge variant="destructive">TEST DATA</Badge>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-4 rounded-xl border border-stone-200 bg-stone-50/70 p-4 text-sm sm:grid-cols-2">
            <div>
              <p className="text-xs text-slate-500">Application open date</p>
              <p className="font-medium text-slate-900">
                {formatISTDateTime(opportunity.applicationOpenDate)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Application deadline</p>
              <p className="font-medium text-slate-900">
                {formatISTDateTime(opportunity.applicationDeadline)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Fee</p>
              <p className="font-medium text-slate-900">
                {formatOptionalText(opportunity.fee)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Last verified</p>
              <p className="font-medium text-slate-900">
                {formatISTDate(opportunity.lastVerifiedAt)}
                {opportunity.verifiedByAdmin
                  ? ` by ${opportunity.verifiedByAdmin.name}`
                  : ""}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">
              Description
            </h2>
            <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600">
              {opportunity.description}
            </p>
          </div>

          {extraFacts.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-base font-semibold text-slate-900">
                Extracted Notification Details
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {extraFacts.map(([label, val]) => (
                  <div
                    key={label}
                    className="rounded-lg border border-stone-200 bg-white p-3 text-xs"
                  >
                    <p className="font-medium text-slate-500">{label}</p>
                    <p className="mt-1 whitespace-pre-line text-slate-800">
                      {val}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {opportunity.changeEvents.length > 0 && (
            <div className="space-y-2">
              <h2 className="text-base font-semibold text-slate-900">
                Revision &amp; Update History
              </h2>
              <div className="space-y-2">
                {opportunity.changeEvents.map((evt) => (
                  <div
                    key={evt.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 bg-stone-50/50 px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-medium text-slate-900">
                        {evt.changeType.replace(/_/g, " ")}
                      </span>{" "}
                      — <span className="text-slate-600">{evt.summary}</span>
                    </div>
                    <span className="text-slate-500">
                      {formatISTDateTime(evt.detectedAt)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4 text-sm">
            <p className="font-medium text-slate-900">Official Source</p>
            {opportunity.officialSourceUrl ? (
              <p className="mt-1 break-all">
                <a
                  href={opportunity.officialSourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-teal-800 underline hover:text-teal-950"
                >
                  {opportunity.officialSourceUrl}
                </a>
              </p>
            ) : (
              <p className="mt-1 text-slate-500">Not stated</p>
            )}
            <p className="mt-2 text-xs text-slate-500">
              Always confirm all dates, fees, and eligibility details on the
              official source before applying.
            </p>
          </div>

          <EligibilityChecker
            opportunityId={opportunity.id}
            isAuthenticated={Boolean(session)}
            officialSourceUrl={opportunity.officialSourceUrl}
            scopes={activeRuleSets.map((rs) => {
              const seenKeys = new Set<string>();
              const confirmationOptions: Array<{
                key: string;
                label: string;
                prompt: string;
              }> = [];
              for (const c of rs.criteria) {
                const cfg = c.config as {
                  modifiers?: Array<{
                    label?: string;
                    requiresConfirmation?: boolean;
                    confirmationKey?: string;
                    confirmationPrompt?: string;
                  }>;
                };
                for (const mod of cfg.modifiers ?? []) {
                  if (
                    mod.requiresConfirmation &&
                    mod.confirmationKey &&
                    !seenKeys.has(mod.confirmationKey)
                  ) {
                    seenKeys.add(mod.confirmationKey);
                    confirmationOptions.push({
                      key: mod.confirmationKey,
                      label: mod.label ?? mod.confirmationKey,
                      prompt:
                        mod.confirmationPrompt ??
                        "Confirm you hold valid supporting documentation for this modifier.",
                    });
                  }
                }
              }

              return {
                scopeCode: rs.scopeCode,
                scopeName: rs.scopeName,
                cycleLabel: rs.cycleLabel,
                version: rs.version,
                hasCitizenshipCriterion: rs.criteria.some(
                  (c) => c.type === "CITIZENSHIP",
                ),
                hasAttemptLimit: rs.criteria.some(
                  (c) => c.type === "ATTEMPT_LIMIT",
                ),
                requiresCompletionEvidence: rs.criteria.some(
                  (c) =>
                    c.type === "EDUCATION_LEVEL" &&
                    Boolean(
                      (c.config as { requireCompletionEvidence?: boolean })
                        ?.requireCompletionEvidence,
                    ),
                ),
                confirmationOptions,
              };
            })}
          />
        </CardContent>
      </Card>
    </div>
  );
}

export default function OpportunityDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <AppShell activeNav="explore">
      <Suspense
        fallback={
          <p className="py-12 text-center text-sm text-slate-500">
            Loading opportunity details...
          </p>
        }
      >
        <OpportunityDetailContent paramsPromise={params} />
      </Suspense>
    </AppShell>
  );
}
