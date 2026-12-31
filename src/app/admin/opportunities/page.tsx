import { Suspense } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requireAdminUser } from "@/lib/auth-guards";
import { formatISTDateTime, isOpportunityClosed } from "@/lib/dates";
import { getAdminOpportunities } from "@/lib/opportunity-queries";

async function AdminOpportunitiesList() {
  await requireAdminUser();
  const opportunities = await getAdminOpportunities();

  if (opportunities.length === 0) {
    return (
      <div className="rounded-md border border-dashed p-8 text-center">
        <p className="text-sm text-muted-foreground">
          No opportunities yet. Create a draft opportunity from an official
          source document.
        </p>
        <div className="mt-4">
          <Link href="/admin/opportunities/new">
            <Button>Create Opportunity</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {opportunities.map((opp) => {
        const closed = isOpportunityClosed(opp.applicationDeadline);
        const isVerified = Boolean(opp.verifiedByAdminId && opp.lastVerifiedAt);

        return (
          <Card key={opp.id}>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <CardTitle className="text-lg">{opp.title}</CardTitle>
                  <CardDescription>
                    {opp.organisation} • {opp.category.name} ({opp.countryCode})
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={
                      opp.status === "PUBLISHED"
                        ? "default"
                        : opp.status === "ARCHIVED"
                          ? "secondary"
                          : "outline"
                    }
                  >
                    {opp.status}
                  </Badge>
                  {isVerified ? (
                    <Badge variant="secondary">Verified</Badge>
                  ) : (
                    <Badge variant="destructive">Unverified</Badge>
                  )}
                  {closed && <Badge variant="outline">Closed</Badge>}
                  {opp.isTestData && (
                    <Badge variant="destructive">TEST DATA</Badge>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center justify-between gap-4 text-sm">
              <div className="space-y-1 text-muted-foreground">
                <p>
                  Deadline:{" "}
                  <span className="text-foreground">
                    {formatISTDateTime(opp.applicationDeadline)}
                  </span>
                </p>
                <p>
                  Last verified:{" "}
                  <span className="text-foreground">
                    {opp.lastVerifiedAt && opp.verifiedByAdmin
                      ? `${formatISTDateTime(opp.lastVerifiedAt)} by ${opp.verifiedByAdmin.name}`
                      : "Not verified"}
                  </span>
                </p>
              </div>
              <Link href={`/admin/opportunities/${opp.id}`}>
                <Button variant="outline" size="sm">
                  Edit & Manage
                </Button>
              </Link>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

export default function AdminOpportunitiesPage() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Admin Opportunities
          </h1>
          <p className="text-sm text-muted-foreground">
            Create drafts, mark records verified against official sources,
            publish, and archive.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/admin">
            <Button variant="outline">Admin Home</Button>
          </Link>
          <Link href="/admin/opportunities/new">
            <Button>New Opportunity</Button>
          </Link>
        </div>
      </div>

      <Suspense
        fallback={
          <p className="text-sm text-muted-foreground">
            Loading opportunities...
          </p>
        }
      >
        <AdminOpportunitiesList />
      </Suspense>
    </main>
  );
}
