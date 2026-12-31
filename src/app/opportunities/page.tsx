import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { TriggerSyncButton } from "@/components/admin/agent-dashboard-controls";
import { MagnifierDoodle } from "@/components/brand/doodles";
import { AppShell } from "@/components/layout/app-shell";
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
import { Input } from "@/components/ui/input";
import { APP_CONFIG } from "@/config/app";
import { getServerSession } from "@/lib/auth-guards";
import {
  formatISTDateTime,
  formatOptionalText,
} from "@/lib/dates";
import { groupByDeadlineUrgency } from "@/lib/deadlines";
import type { EligibilityEvaluationResult } from "@/lib/eligibility/engine/evaluate";
import {
  classifyOpportunityLifecycle,
  evaluatePublishedOpportunitiesForUser,
  getIntelligenceOverviewData,
  type AgentOperationalState,
  type OpportunityLifecycleBadge,
} from "@/lib/opportunity-intelligence-view";
import {
  getActiveCategories,
  getPublishedOpportunities,
  getSavedOpportunityIdsForUser,
} from "@/lib/opportunity-queries";

type SearchParams = {
  q?: string;
  category?: string;
  country?: string;
  qualification?: string;
  window?: string;
  sort?: string;
  saved?: string;
  view?: string;
};

function agentStatusBadgeStyle(state: AgentOperationalState) {
  switch (state) {
    case "OPERATIONAL":
    case "RUNNING":
      return "border-emerald-200 bg-emerald-50 text-emerald-800";
    case "DEGRADED":
      return "border-rose-200 bg-rose-50 text-rose-800";
    case "IDLE":
      return "border-slate-200 bg-slate-100 text-slate-700";
  }
}

function lifecycleBadgeStyle(badge: OpportunityLifecycleBadge) {
  switch (badge) {
    case "OPEN":
      return "border-emerald-200 bg-emerald-50 text-emerald-800";
    case "UPDATED":
      return "border-sky-200 bg-sky-50 text-sky-800";
    case "UPCOMING":
      return "border-amber-200 bg-amber-50 text-amber-800";
    case "CLOSED":
    case "EXPIRED":
    case "WITHDRAWN":
      return "border-slate-300 bg-slate-100 text-slate-700";
    case "NOT_STATED":
      return "border-slate-200 bg-white text-slate-600";
  }
}

function eligibilityBadgeStyle(outcome: string) {
  switch (outcome) {
    case "ELIGIBLE":
      return "border-emerald-200 bg-emerald-50 text-emerald-800";
    case "CONDITIONAL":
      return "border-amber-200 bg-amber-50 text-amber-800";
    case "NOT_ELIGIBLE":
      return "border-rose-200 bg-rose-50 text-rose-800";
    default:
      return "border-slate-200 bg-slate-100 text-slate-700";
  }
}

function OpportunityCard({
  opp,
  now,
  isAuthenticated,
  isSaved,
  eligibility,
}: {
  opp: Awaited<ReturnType<typeof getPublishedOpportunities>>[number];
  now: Date;
  isAuthenticated: boolean;
  isSaved: boolean;
  eligibility?: EligibilityEvaluationResult;
}) {
  const latestExt = opp.documentExtractions[0] ?? null;
  const lifecycle = classifyOpportunityLifecycle(
    {
      applicationOpenDate: opp.applicationOpenDate,
      applicationDeadline: opp.applicationDeadline,
      latestExtractionStatus: latestExt?.status ?? null,
    },
    now,
  );
  const extractedObj = (latestExt?.extractedPayload ?? null) as {
    officialApplicationUrl?: string | null;
  } | null;
  const applicationUrl =
    extractedObj?.officialApplicationUrl &&
    extractedObj.officialApplicationUrl !== opp.officialSourceUrl
      ? extractedObj.officialApplicationUrl
      : null;

  return (
    <Card className="border-slate-200 bg-white shadow-xs">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="text-lg text-slate-900">
              <Link
                href={`/opportunities/${opp.id}`}
                className="hover:underline"
              >
                {opp.title}
              </Link>
            </CardTitle>
            <CardDescription className="text-slate-600">
              {opp.organisation} • {opp.category.name} • {opp.countryCode}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${lifecycleBadgeStyle(lifecycle)}`}
            >
              {lifecycle.replace("_", " ")}
            </span>
            {opp.isTestData && <Badge variant="destructive">TEST DATA</Badge>}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="grid gap-3 rounded-md border border-slate-100 bg-slate-50/70 p-3 text-xs sm:grid-cols-2">
          <div>
            <span className="text-slate-500">Application Deadline (IST):</span>{" "}
            <span className="font-medium text-slate-900">
              {formatISTDateTime(opp.applicationDeadline)}
            </span>
          </div>
          <div>
            <span className="text-slate-500">Fee:</span>{" "}
            <span className="font-medium text-slate-900">
              {formatOptionalText(opp.fee)}
            </span>
          </div>
          <div>
            <span className="text-slate-500">Source Verified:</span>{" "}
            <span className="text-slate-800">
              {formatISTDateTime(opp.lastVerifiedAt)}
            </span>
          </div>
          <div>
            <span className="text-slate-500">Last Modified:</span>{" "}
            <span className="text-slate-800">
              {formatISTDateTime(opp.updatedAt)}
            </span>
          </div>
        </div>

        {eligibility && (
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-slate-700">
                Eligibility Match:
              </span>
              <span
                className={`inline-flex items-center rounded-md border px-2 py-0.5 font-medium ${eligibilityBadgeStyle(eligibility.overallOutcome)}`}
              >
                {eligibility.overallOutcome}
              </span>
            </div>
            <p className="mt-1 text-slate-600">{eligibility.summaryReason}</p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            {opp.officialSourceUrl && (
              <a
                href={opp.officialSourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-slate-700 underline hover:text-slate-900"
              >
                Official Notification
              </a>
            )}
            {applicationUrl && (
              <a
                href={applicationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-slate-700 underline hover:text-slate-900"
              >
                Official Application Portal
              </a>
            )}
          </div>
          <div className="flex items-center gap-2">
            {isAuthenticated && (
              <SaveOpportunityButton
                opportunityId={opp.id}
                initialSaved={isSaved}
              />
            )}
            <Link href={`/opportunities/${opp.id}`}>
              <Button variant="outline" size="sm">
                View details
              </Button>
            </Link>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

async function OpportunitiesContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<SearchParams>;
}) {
  await connection();
  const now = new Date();
  const sp = await searchParamsPromise;
  const session = await getServerSession();
  const view = sp.view === "deadlines" ? "deadlines" : "list";
  const q = sp.q?.trim() ?? "";
  const category = sp.category?.trim() || "all";
  const country = sp.country?.trim().toUpperCase() || "ALL";
  const qualification = sp.qualification?.trim() || "all";
  const windowFilter =
    sp.window === "open" ||
    sp.window === "upcoming" ||
    sp.window === "closed" ||
    sp.window === "expired" ||
    sp.window === "not_stated"
      ? sp.window
      : "all";
  const sort =
    sp.sort === "deadline" || sp.sort === "updated" ? sp.sort : "recent";
  const savedOnly = Boolean(session && sp.saved === "1");

  const [overview, categories, opportunities, savedIds] = await Promise.all([
    getIntelligenceOverviewData(now),
    getActiveCategories(),
    getPublishedOpportunities({
      q,
      category,
      country,
      qualification,
      window: windowFilter,
      sort,
      savedOnly,
      userId: session?.user.id,
      now,
    }),
    session
      ? getSavedOpportunityIdsForUser(session.user.id)
      : Promise.resolve(new Set<string>()),
  ]);

  const eligibilityMap = session
    ? await evaluatePublishedOpportunitiesForUser(
        session.user.id,
        opportunities.map((o) => o.id),
        now,
      )
    : new Map<string, EligibilityEvaluationResult>();

  // Exclude expired/closed/withdrawn opportunities from eligibility recommendations count
  const eligibleMatchesCount = opportunities.filter((opp) => {
    const lifecycle = classifyOpportunityLifecycle(
      {
        applicationOpenDate: opp.applicationOpenDate,
        applicationDeadline: opp.applicationDeadline,
        latestExtractionStatus: opp.documentExtractions[0]?.status ?? null,
      },
      now,
    );
    if (
      lifecycle === "CLOSED" ||
      lifecycle === "EXPIRED" ||
      lifecycle === "WITHDRAWN"
    ) {
      return false;
    }
    const ev = eligibilityMap.get(opp.id);
    return (
      ev?.overallOutcome === "ELIGIBLE" || ev?.overallOutcome === "CONDITIONAL"
    );
  }).length;

  const deadlineGroups =
    view === "deadlines" ? groupByDeadlineUrgency(opportunities, now) : null;

  return (
    <div className="space-y-8">
      {/* Opportunity Intelligence Overview */}
      <section aria-label="Opportunity Intelligence Overview" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">
                Intelligence Agent Status
              </h2>
              <span
                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${agentStatusBadgeStyle(overview.agentState)}`}
              >
                {overview.agentState}
              </span>
            </div>
            <p className="text-xs text-slate-600">
              Last synchronization:{" "}
              <span className="font-medium text-slate-900">
                {formatISTDateTime(overview.lastSyncAt)}
              </span>
            </p>
          </div>
          {session?.user.role === "ADMIN" && <TriggerSyncButton />}
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="border-slate-200 bg-white shadow-xs">
            <CardHeader className="pb-2">
              <CardDescription className="text-slate-500">
                Monitored Official Sources
              </CardDescription>
              <CardTitle className="text-2xl text-slate-900">
                {overview.activeSourcesCount}
                <span className="ml-1 text-sm font-normal text-slate-500">
                  / {overview.totalSourcesCount}
                </span>
              </CardTitle>
            </CardHeader>
          </Card>

          <Card className="border-slate-200 bg-white shadow-xs">
            <CardHeader className="pb-2">
              <CardDescription className="text-slate-500">
                Newly Discovered (7d)
              </CardDescription>
              <CardTitle className="text-2xl text-slate-900">
                {overview.newlyDiscoveredCount}
              </CardTitle>
            </CardHeader>
          </Card>

          <Card className="border-slate-200 bg-white shadow-xs">
            <CardHeader className="pb-2">
              <CardDescription className="text-slate-500">
                Matching Your Eligibility
              </CardDescription>
              <CardTitle className="text-2xl text-slate-900">
                {session ? eligibleMatchesCount : "—"}
              </CardTitle>
            </CardHeader>
            {!session && (
              <CardContent className="pt-0 text-xs text-slate-500">
                <Link href="/sign-in" className="underline hover:text-slate-800">
                  Sign in
                </Link>{" "}
                to evaluate matches
              </CardContent>
            )}
          </Card>

          <Card className="border-slate-200 bg-white shadow-xs">
            <CardHeader className="pb-2">
              <CardDescription className="text-slate-500">
                Upcoming Deadlines (7d)
              </CardDescription>
              <CardTitle className="text-2xl text-slate-900">
                {overview.upcomingDeadlinesCount}
              </CardTitle>
            </CardHeader>
          </Card>
        </div>
      </section>

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Main Opportunity Feed */}
        <div className="space-y-6 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/opportunities?${new URLSearchParams({
                  ...(q ? { q } : {}),
                  ...(category !== "all" ? { category } : {}),
                  ...(windowFilter !== "all" ? { window: windowFilter } : {}),
                  ...(sort !== "recent" ? { sort } : {}),
                  ...(savedOnly ? { saved: "1" } : {}),
                  view: "list",
                }).toString()}`}
              >
                <Button
                  variant={view === "list" ? "default" : "outline"}
                  size="sm"
                >
                  Discovery Feed
                </Button>
              </Link>
              <Link
                href={`/opportunities?${new URLSearchParams({
                  ...(q ? { q } : {}),
                  ...(category !== "all" ? { category } : {}),
                  ...(windowFilter !== "all" ? { window: windowFilter } : {}),
                  ...(sort !== "recent" ? { sort } : {}),
                  ...(savedOnly ? { saved: "1" } : {}),
                  view: "deadlines",
                }).toString()}`}
              >
                <Button
                  variant={view === "deadlines" ? "default" : "outline"}
                  size="sm"
                >
                  Deadlines View
                </Button>
              </Link>
            </div>
            <p className="text-xs text-slate-500">
              Showing {opportunities.length} verified record(s)
            </p>
          </div>

          <form
            method="GET"
            action="/opportunities"
            className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-xs sm:grid-cols-12"
          >
            <input type="hidden" name="view" value={view} />
            <div className="sm:col-span-4">
              <Input
                name="q"
                defaultValue={q}
                placeholder="Search title, organisation..."
                aria-label="Search opportunities"
              />
            </div>
            <div className="sm:col-span-3">
              <select
                name="category"
                defaultValue={category}
                aria-label="Filter by category"
                className="flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm"
              >
                <option value="all">All categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <select
                name="window"
                defaultValue={windowFilter}
                aria-label="Filter by status"
                className="flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm"
              >
                <option value="all">All statuses</option>
                <option value="open">Open (verified deadline)</option>
                <option value="upcoming">Upcoming</option>
                <option value="not_stated">Dates Not Stated</option>
                <option value="closed">Closed / Expired</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <select
                name="sort"
                defaultValue={sort}
                aria-label="Sort opportunities"
                className="flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm"
              >
                <option value="recent">Recently Discovered</option>
                <option value="deadline">Nearest Deadline</option>
                <option value="updated">Last Modified</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <select
                name="country"
                defaultValue={country}
                aria-label="Filter by country"
                className="flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm"
              >
                <option value="ALL">All countries</option>
                <option value="IN">India (IN)</option>
                <option value="US">United States (US)</option>
                <option value="GB">United Kingdom (GB)</option>
                <option value="DE">Germany (DE)</option>
                <option value="EU">European Union (EU)</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <select
                name="qualification"
                defaultValue={qualification}
                aria-label="Filter by qualification"
                className="flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm"
              >
                <option value="all">All qualifications</option>
                <option value="Bachelor">Bachelor / Graduate</option>
                <option value="B.Tech">B.Tech / Engineering</option>
                <option value="Master">Master / Postgraduate</option>
                <option value="PhD">PhD / Research</option>
                <option value="Diploma">Diploma</option>
              </select>
            </div>
            {session ? (
              <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-3">
                <input
                  type="checkbox"
                  name="saved"
                  value="1"
                  defaultChecked={savedOnly}
                  className="h-4 w-4 rounded border-input"
                />
                Saved only
              </label>
            ) : (
              <div className="sm:col-span-3" />
            )}
            <div className="flex items-center justify-end sm:col-span-3">
              <Button type="submit" size="sm" className="w-full bg-teal-700 text-white hover:bg-teal-800">
                Apply Filters
              </Button>
            </div>
          </form>

          {opportunities.length === 0 ? (
            <Card className="border-stone-200 bg-white">
              <CardContent className="flex flex-col items-center py-12 text-center">
                <MagnifierDoodle className="h-14 w-14" />
                <p className="mt-3 text-sm font-medium text-slate-800">
                  No published opportunities match your filters.
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Adjust your search criteria or check back after the next
                  official source synchronization.
                </p>
              </CardContent>
            </Card>
          ) : view === "deadlines" && deadlineGroups ? (
            <div className="space-y-6">
              {[
                {
                  title: "Closing Soon (Within 7 Days)",
                  items: deadlineGroups.closingSoon,
                },
                { title: "Upcoming Deadlines", items: deadlineGroups.upcoming },
                {
                  title: "Deadline Not Stated",
                  items: deadlineGroups.notStated,
                },
                { title: "Closed / Historical", items: deadlineGroups.closed },
              ].map(
                (group) =>
                  group.items.length > 0 && (
                    <section key={group.title} className="space-y-3">
                      <h3 className="text-sm font-semibold text-slate-800">
                        {group.title} ({group.items.length})
                      </h3>
                      <div className="space-y-3">
                        {group.items.map((opp) => (
                          <OpportunityCard
                            key={opp.id}
                            opp={opp}
                            now={now}
                            isAuthenticated={Boolean(session)}
                            isSaved={savedIds.has(opp.id)}
                            eligibility={eligibilityMap.get(opp.id)}
                          />
                        ))}
                      </div>
                    </section>
                  ),
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {opportunities.map((opp) => (
                <OpportunityCard
                  key={opp.id}
                  opp={opp}
                  now={now}
                  isAuthenticated={Boolean(session)}
                  isSaved={savedIds.has(opp.id)}
                  eligibility={eligibilityMap.get(opp.id)}
                />
              ))}
            </div>
          )}
        </div>

        {/* Discovery Activity Timeline */}
        <aside aria-label="Discovery Activity Timeline" className="lg:col-span-4">
          <Card className="border-slate-200 bg-white shadow-xs">
            <CardHeader>
              <CardTitle className="text-base text-slate-900">
                Discovery Activity Timeline
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Live agent executions and official source checks (IST).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              {overview.recentRuns.length === 0 &&
              overview.recentChecks.length === 0 ? (
                <p className="text-slate-500">
                  No discovery activity recorded yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {overview.recentRuns.map((run) => (
                    <div
                      key={run.id}
                      className="rounded-md border border-slate-100 bg-slate-50/70 p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-800">
                          {run.triggerType} Run
                        </span>
                        <span className="font-mono text-[11px] text-slate-600">
                          {run.status}
                        </span>
                      </div>
                      {run.summary && (
                        <p className="mt-1 text-slate-600">{run.summary}</p>
                      )}
                      <p className="mt-1 text-[11px] text-slate-400">
                        {formatISTDateTime(run.startedAt)}
                      </p>
                    </div>
                  ))}

                  {overview.recentChecks.map((chk) => (
                    <div
                      key={chk.id}
                      className="border-l-2 border-slate-200 pl-3"
                    >
                      <p className="font-medium text-slate-800">
                        {chk.sourceRegistry.name}
                      </p>
                      <p className="text-slate-600">
                        Status: {chk.status} • Discovered:{" "}
                        {chk.discoveredUrlsCount}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {formatISTDateTime(chk.checkedAt)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}

export default function OpportunitiesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <AppShell activeNav="explore">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Explore Opportunities
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Verified opportunities discovered from official sources, evaluated
            against your profile, and tracked in IST.
          </p>
        </div>
        <Link href="/assistant">
          <Button variant="outline" size="sm">
            Ask {APP_CONFIG.name} Assistant
          </Button>
        </Link>
      </header>

      <Suspense
        fallback={
          <p className="text-sm text-slate-500">
            Loading opportunity intelligence...
          </p>
        }
      >
        <OpportunitiesContent searchParamsPromise={searchParams} />
      </Suspense>
    </AppShell>
  );
}
