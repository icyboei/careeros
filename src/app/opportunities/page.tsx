import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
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
  formatISTDate,
  formatISTDateTime,
  formatOptionalText,
  isOpportunityClosed,
} from "@/lib/dates";
import { groupByDeadlineUrgency } from "@/lib/deadlines";
import {
  getActiveCategories,
  getPublishedOpportunities,
  getSavedOpportunityIdsForUser,
} from "@/lib/opportunity-queries";

type SearchParams = {
  q?: string;
  category?: string;
  window?: string;
  saved?: string;
  view?: string;
};

function OpportunityCard({
  opp,
  isAuthenticated,
  isSaved,
}: {
  opp: Awaited<ReturnType<typeof getPublishedOpportunities>>[number];
  isAuthenticated: boolean;
  isSaved: boolean;
}) {
  const closed = isOpportunityClosed(opp.applicationDeadline);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="text-lg">
              <Link
                href={`/opportunities/${opp.id}`}
                className="hover:underline"
              >
                {opp.title}
              </Link>
            </CardTitle>
            <CardDescription>
              {opp.organisation} • {opp.category.name}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {closed ? (
              <Badge variant="destructive">Closed</Badge>
            ) : (
              <Badge variant="secondary">Open / Upcoming</Badge>
            )}
            {opp.isTestData && <Badge variant="destructive">TEST DATA</Badge>}
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-wrap items-end justify-between gap-4 text-sm">
        <div className="space-y-1 text-muted-foreground">
          <p>
            Application deadline:{" "}
            <span className="font-medium text-foreground">
              {formatISTDateTime(opp.applicationDeadline)}
            </span>
          </p>
          <p>
            Fee:{" "}
            <span className="text-foreground">
              {formatOptionalText(opp.fee)}
            </span>
          </p>
          <p>
            Last verified:{" "}
            <span className="text-foreground">
              {formatISTDate(opp.lastVerifiedAt)}
            </span>
          </p>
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
  const sp = await searchParamsPromise;
  const session = await getServerSession();
  const view = sp.view === "deadlines" ? "deadlines" : "list";
  const q = sp.q?.trim() ?? "";
  const category = sp.category?.trim() || "all";
  const windowFilter =
    sp.window === "open" || sp.window === "closed" ? sp.window : "all";
  const savedOnly = Boolean(session && sp.saved === "1");

  const [categories, opportunities, savedIds] = await Promise.all([
    getActiveCategories(),
    getPublishedOpportunities({
      q,
      category,
      window: windowFilter,
      savedOnly,
      userId: session?.user.id,
    }),
    session
      ? getSavedOpportunityIdsForUser(session.user.id)
      : Promise.resolve(new Set<string>()),
  ]);

  const deadlineGroups =
    view === "deadlines" ? groupByDeadlineUrgency(opportunities) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={`/opportunities?${new URLSearchParams({
            ...(q ? { q } : {}),
            ...(category !== "all" ? { category } : {}),
            ...(windowFilter !== "all" ? { window: windowFilter } : {}),
            ...(savedOnly ? { saved: "1" } : {}),
            view: "list",
          }).toString()}`}
        >
          <Button variant={view === "list" ? "default" : "outline"} size="sm">
            List &amp; Search
          </Button>
        </Link>
        <Link
          href={`/opportunities?${new URLSearchParams({
            ...(q ? { q } : {}),
            ...(category !== "all" ? { category } : {}),
            ...(windowFilter !== "all" ? { window: windowFilter } : {}),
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

      <form
        method="GET"
        action="/opportunities"
        className="grid gap-3 rounded-md border p-4 sm:grid-cols-12"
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
            className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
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
            className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
          >
            <option value="all">All statuses</option>
            <option value="open">Open / Upcoming</option>
            <option value="closed">Closed</option>
          </select>
        </div>
        {session && (
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input
              type="checkbox"
              name="saved"
              value="1"
              defaultChecked={savedOnly}
              className="h-4 w-4 rounded border-input"
            />
            Saved only
          </label>
        )}
        <div className="flex items-center gap-2 sm:col-span-1">
          <Button type="submit" size="sm" className="w-full">
            Filter
          </Button>
        </div>
      </form>

      {opportunities.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center">
            <p className="text-sm text-muted-foreground">
              No published opportunities match your current filters.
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
            { title: "Closed", items: deadlineGroups.closed },
          ].map(
            (group) =>
              group.items.length > 0 && (
                <section key={group.title} className="space-y-3">
                  <h2 className="text-base font-semibold">
                    {group.title} ({group.items.length})
                  </h2>
                  <div className="space-y-3">
                    {group.items.map((opp) => (
                      <OpportunityCard
                        key={opp.id}
                        opp={opp}
                        isAuthenticated={Boolean(session)}
                        isSaved={savedIds.has(opp.id)}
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
              isAuthenticated={Boolean(session)}
              isSaved={savedIds.has(opp.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function OpportunitiesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Verified Opportunities
          </h1>
          <p className="text-sm text-muted-foreground">
            Search, filter, save opportunities, and track deadlines in IST.
          </p>
        </div>
        <Link href="/">
          <Button variant="outline">Back to {APP_CONFIG.name}</Button>
        </Link>
      </div>

      <Suspense
        fallback={
          <p className="text-sm text-muted-foreground">
            Loading published opportunities...
          </p>
        }
      >
        <OpportunitiesContent searchParamsPromise={searchParams} />
      </Suspense>
    </main>
  );
}
