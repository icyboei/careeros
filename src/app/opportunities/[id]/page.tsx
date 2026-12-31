import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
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
  isOpportunityClosed,
} from "@/lib/dates";
import { getActiveRuleSetsForOpportunity } from "@/lib/eligibility/queries";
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

  const closed = isOpportunityClosed(opportunity.applicationDeadline);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="text-2xl">{opportunity.title}</CardTitle>
              <CardDescription className="mt-1">
                {opportunity.organisation} • {opportunity.category.name}
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {session && (
                <SaveOpportunityButton
                  opportunityId={opportunity.id}
                  initialSaved={savedIds.has(opportunity.id)}
                />
              )}
              {closed ? (
                <Badge variant="destructive">Closed</Badge>
              ) : (
                <Badge variant="secondary">Open / Upcoming</Badge>
              )}
              {opportunity.isTestData && (
                <Badge variant="destructive">TEST DATA</Badge>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-4 rounded-md border p-4 text-sm sm:grid-cols-2">
            <div>
              <p className="text-muted-foreground">Application open date</p>
              <p className="font-medium">
                {formatISTDateTime(opportunity.applicationOpenDate)}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Application deadline</p>
              <p className="font-medium">
                {formatISTDateTime(opportunity.applicationDeadline)}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Fee</p>
              <p className="font-medium">
                {formatOptionalText(opportunity.fee)}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Last verified</p>
              <p className="font-medium">
                {formatISTDate(opportunity.lastVerifiedAt)}
                {opportunity.verifiedByAdmin
                  ? ` by ${opportunity.verifiedByAdmin.name}`
                  : ""}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <h2 className="text-base font-semibold">Description</h2>
            <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
              {opportunity.description}
            </p>
          </div>

          <div className="rounded-md border bg-muted/40 p-4 text-sm">
            <p className="font-medium">Official Source</p>
            {opportunity.officialSourceUrl ? (
              <p className="mt-1 break-all">
                <a
                  href={opportunity.officialSourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary underline"
                >
                  {opportunity.officialSourceUrl}
                </a>
              </p>
            ) : (
              <p className="mt-1 text-muted-foreground">Not stated</p>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              Always confirm all dates, fees, and eligibility details on the
              official source before applying.
            </p>
          </div>

          <EligibilityChecker
            opportunityId={opportunity.id}
            isAuthenticated={Boolean(session)}
            officialSourceUrl={opportunity.officialSourceUrl}
            scopes={activeRuleSets.map((rs) => ({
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
            }))}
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
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-10">
      <div className="mb-6">
        <Link href="/opportunities">
          <Button variant="outline">Back to opportunities</Button>
        </Link>
      </div>

      <Suspense
        fallback={
          <p className="text-sm text-muted-foreground">
            Loading opportunity details...
          </p>
        }
      >
        <OpportunityDetailContent paramsPromise={params} />
      </Suspense>
    </main>
  );
}
