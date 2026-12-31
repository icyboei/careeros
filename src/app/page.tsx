import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import {
  AssistantBotDoodle,
  CalendarDoodle,
  LightbulbDoodle,
  RoadmapDoodle,
  TargetDoodle,
} from "@/components/brand/doodles";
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
import { APP_CONFIG } from "@/config/app";
import { getServerSession } from "@/lib/auth-guards";
import { formatISTDateTime } from "@/lib/dates";
import {
  classifyOpportunityLifecycle,
  evaluatePublishedOpportunitiesForUser,
  getIntelligenceOverviewData,
  mapOutcomeToDisplayLabel,
} from "@/lib/opportunity-intelligence-view";
import { getPublishedOpportunities } from "@/lib/opportunity-queries";

async function DashboardContent() {
  await connection();
  const now = new Date();
  const [session, overview, opportunities] = await Promise.all([
    getServerSession(),
    getIntelligenceOverviewData(now),
    getPublishedOpportunities({ sort: "recent", now }),
  ]);

  const eligibilityMap = session
    ? await evaluatePublishedOpportunitiesForUser(
        session.user.id,
        opportunities.slice(0, 6).map((o) => o.id),
        now,
      )
    : new Map();

  const openOrUpcoming = opportunities.filter((o) => {
    const lifecycle = classifyOpportunityLifecycle(
      {
        applicationOpenDate: o.applicationOpenDate,
        applicationDeadline: o.applicationDeadline,
        latestExtractionStatus: o.documentExtractions[0]?.status ?? null,
      },
      now,
    );
    return lifecycle === "OPEN" || lifecycle === "UPCOMING";
  });

  const upcomingDeadlines = [...openOrUpcoming]
    .filter((o) => o.applicationDeadline !== null)
    .sort(
      (a, b) =>
        (a.applicationDeadline?.getTime() ?? 0) -
        (b.applicationDeadline?.getTime() ?? 0),
    )
    .slice(0, 4);

  return (
    <div className="space-y-8">
      {/* Friendly Hero */}
      <section className="flex flex-col justify-between gap-6 rounded-2xl border border-stone-200 bg-white p-6 shadow-xs sm:flex-row sm:items-center sm:p-8">
        <div className="max-w-2xl space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-teal-200/80 bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800">
            Official-source verified intelligence
          </div>
          <h1 className="text-3xl font-semibold tracking-tight text-slate-900">
            {session
              ? `Welcome back, ${session.user.name.split(" ")[0]}`
              : `Discover verified opportunities across the world with ${APP_CONFIG.name}`}
          </h1>
          <p className="text-sm leading-relaxed text-slate-600">
            Continuously monitoring official portals for examinations,
            scholarships, fellowships, university admissions, internships, and
            career programmes — with deterministic eligibility explanations and
            a source-cited assistant.
          </p>
          <div className="flex flex-wrap gap-2.5 pt-1">
            <Link href="/opportunities">
              <Button className="bg-teal-700 text-white hover:bg-teal-800">
                Explore opportunities
              </Button>
            </Link>
            <Link href="/assistant">
              <Button variant="outline">Ask AI Assistant</Button>
            </Link>
            <Link href="/eligibility">
              <Button variant="ghost" className="text-slate-700">
                Check my eligibility
              </Button>
            </Link>
          </div>
        </div>
        <div className="hidden shrink-0 items-center gap-2 sm:flex">
          <TargetDoodle className="h-24 w-24" />
        </div>
      </section>

      {/* Compact Snapshot */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-stone-200 bg-white shadow-xs">
          <CardHeader className="pb-2">
            <CardDescription>Verified Open / Upcoming</CardDescription>
            <CardTitle className="text-2xl text-slate-900">
              {openOrUpcoming.length}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-slate-500">
            Total published: {opportunities.length}
          </CardContent>
        </Card>
        <Card className="border-stone-200 bg-white shadow-xs">
          <CardHeader className="pb-2">
            <CardDescription>Upcoming Deadlines (7d)</CardDescription>
            <CardTitle className="text-2xl text-slate-900">
              {overview.upcomingDeadlinesCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-slate-500">
            Shown in IST
          </CardContent>
        </Card>
        <Card className="border-stone-200 bg-white shadow-xs">
          <CardHeader className="pb-2">
            <CardDescription>Newly Discovered (7d)</CardDescription>
            <CardTitle className="text-2xl text-slate-900">
              {overview.newlyDiscoveredCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-slate-500">
            Verified records only
          </CardContent>
        </Card>
        <Card className="border-stone-200 bg-white shadow-xs">
          <CardHeader className="pb-2">
            <CardDescription>Monitored Official Sources</CardDescription>
            <CardTitle className="text-2xl text-slate-900">
              {overview.activeSourcesCount}
              <span className="ml-1 text-sm font-normal text-slate-500">
                / {overview.totalSourcesCount}
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-slate-500">
            Agent state: {overview.agentState}
          </CardContent>
        </Card>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Recently Discovered / Recommendations */}
        <Card className="border-stone-200 bg-white shadow-xs lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
            <div>
              <CardTitle className="text-lg">
                Recently Discovered Verified Opportunities
              </CardTitle>
              <CardDescription>
                Closed records are clearly marked and never shown as open.
              </CardDescription>
            </div>
            <Link href="/opportunities">
              <Button variant="ghost" size="sm">
                View all
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {opportunities.length === 0 ? (
              <div className="flex flex-col items-center py-8 text-center">
                <RoadmapDoodle className="h-14 w-14" />
                <p className="mt-2 text-sm font-medium text-slate-800">
                  No verified opportunities published yet
                </p>
                <p className="mt-1 max-w-sm text-xs text-slate-500">
                  The discovery agent is monitoring registered official portals
                  and holds incomplete extractions for review.
                </p>
              </div>
            ) : (
              opportunities.slice(0, 5).map((opp) => {
                const lifecycle = classifyOpportunityLifecycle(
                  {
                    applicationOpenDate: opp.applicationOpenDate,
                    applicationDeadline: opp.applicationDeadline,
                    latestExtractionStatus:
                      opp.documentExtractions[0]?.status ?? null,
                  },
                  now,
                );
                const ev = eligibilityMap.get(opp.id);
                return (
                  <Link
                    key={opp.id}
                    href={`/opportunities/${opp.id}`}
                    className="block rounded-xl border border-stone-200 bg-stone-50/40 p-4 transition-colors hover:border-teal-300 hover:bg-teal-50/30"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <p className="font-medium text-slate-900">
                          {opp.title}
                        </p>
                        <p className="text-xs text-slate-600">
                          {opp.organisation} • {opp.category.name} •{" "}
                          {opp.countryCode}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className="text-xs">
                          {lifecycle.replace("_", " ")}
                        </Badge>
                        {ev && (
                          <Badge variant="secondary" className="text-xs">
                            {mapOutcomeToDisplayLabel(ev)}
                          </Badge>
                        )}
                      </div>
                    </div>
                    <p className="mt-2 text-xs text-slate-500">
                      Deadline (IST): {formatISTDateTime(opp.applicationDeadline)}{" "}
                      • Verified: {formatISTDateTime(opp.lastVerifiedAt)}
                    </p>
                  </Link>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Deadlines + Updates + Companion */}
        <div className="space-y-6">
          <Card className="border-stone-200 bg-white shadow-xs">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">Important Deadlines</CardTitle>
                <CalendarDoodle className="h-9 w-9" />
              </div>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {upcomingDeadlines.length === 0 ? (
                <p className="text-slate-500">
                  No verified open deadlines right now.
                </p>
              ) : (
                upcomingDeadlines.map((o) => (
                  <Link
                    key={o.id}
                    href={`/opportunities/${o.id}`}
                    className="block rounded-lg border border-stone-100 p-2.5 hover:bg-stone-50"
                  >
                    <p className="font-medium text-slate-800">{o.title}</p>
                    <p className="text-slate-500">
                      {formatISTDateTime(o.applicationDeadline)}
                    </p>
                  </Link>
                ))
              )}
            </CardContent>
          </Card>

          <Card className="border-stone-200 bg-white shadow-xs">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">Recent Updates</CardTitle>
                <LightbulbDoodle className="h-9 w-9" />
              </div>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {overview.recentChangeEvents.length === 0 ? (
                <p className="text-slate-500">
                  No revision or deadline updates detected yet.
                </p>
              ) : (
                overview.recentChangeEvents.slice(0, 4).map((evt) => (
                  <div
                    key={evt.id}
                    className="rounded-lg border border-stone-100 p-2.5"
                  >
                    <p className="font-medium text-slate-800">
                      {evt.opportunity.title}
                    </p>
                    <p className="text-slate-600">{evt.summary}</p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card className="border-teal-200/80 bg-teal-50/50 shadow-xs">
            <CardContent className="flex items-start gap-3 pt-5">
              <AssistantBotDoodle className="h-12 w-12 shrink-0" />
              <div className="space-y-1.5">
                <p className="text-sm font-semibold text-teal-950">
                  Need help deciding?
                </p>
                <p className="text-xs text-teal-900/80">
                  Ask our source-cited assistant about eligibility, deadlines,
                  fees, or comparisons.
                </p>
                <Link href="/assistant">
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-1 border-teal-300 bg-white text-teal-900 hover:bg-teal-50"
                  >
                    Open Assistant
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <AppShell activeNav="home">
      <Suspense
        fallback={
          <p className="py-12 text-center text-sm text-slate-500">
            Loading your dashboard...
          </p>
        }
      >
        <DashboardContent />
      </Suspense>
    </AppShell>
  );
}
