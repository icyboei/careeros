import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { BookPencilDoodle } from "@/components/brand/doodles";
import { AppShell } from "@/components/layout/app-shell";
import { SaveOpportunityButton } from "@/components/opportunities/save-opportunity-button";
import { SavedProgressForm } from "@/components/opportunities/saved-progress-form";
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
import { prisma } from "@/lib/prisma";

async function SavedContent() {
  await connection();
  const session = await getServerSession();

  if (!session) {
    return (
      <Card className="border-stone-200 bg-white shadow-xs">
        <CardContent className="flex flex-col items-center py-12 text-center">
          <BookPencilDoodle className="h-16 w-16" />
          <h2 className="mt-4 text-lg font-semibold text-slate-900">
            Sign in to save opportunities and track progress
          </h2>
          <p className="mt-1 max-w-md text-sm text-slate-600">
            Bookmark examinations, scholarships, or jobs, keep personal notes,
            and track deadlines in one calm place.
          </p>
          <div className="mt-5 flex gap-3">
            <Link href="/sign-in">
              <Button className="bg-teal-700 text-white hover:bg-teal-800">
                Sign in
              </Button>
            </Link>
            <Link href="/opportunities">
              <Button variant="outline">Explore opportunities</Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  const savedRows = await prisma.savedOpportunity.findMany({
    where: { userId: session.user.id },
    include: {
      opportunity: {
        include: { category: { select: { name: true } } },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  if (savedRows.length === 0) {
    return (
      <Card className="border-stone-200 bg-white shadow-xs">
        <CardContent className="flex flex-col items-center py-12 text-center">
          <BookPencilDoodle className="h-16 w-16" />
          <h2 className="mt-3 text-base font-semibold text-slate-900">
            No saved opportunities yet
          </h2>
          <p className="mt-1 max-w-sm text-sm text-slate-600">
            Click &ldquo;Save&rdquo; on any opportunity in Explore to track
            deadlines, progress, and personal notes here.
          </p>
          <Link href="/opportunities" className="mt-4">
            <Button className="bg-teal-700 text-white hover:bg-teal-800">
              Explore opportunities
            </Button>
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {savedRows.map((row) => {
        const opp = row.opportunity;
        return (
          <Card key={row.id} className="border-stone-200 bg-white shadow-xs">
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
                    {opp.organisation} • {opp.category.name} • Deadline (IST):{" "}
                    {formatISTDateTime(opp.applicationDeadline)}
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">
                    {row.progressStatus.replace("_", " ")}
                  </Badge>
                  <SaveOpportunityButton
                    opportunityId={opp.id}
                    initialSaved
                  />
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <SavedProgressForm
                opportunityId={opp.id}
                initialStatus={row.progressStatus}
                initialNotes={row.personalNotes ?? ""}
              />
              <div className="flex flex-wrap gap-3 text-xs">
                {opp.officialSourceUrl && (
                  <a
                    href={opp.officialSourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-teal-800 underline"
                  >
                    Official Source
                  </a>
                )}
                <Link
                  href={`/assistant?opportunityId=${opp.id}`}
                  className="font-medium text-slate-700 underline"
                >
                  Ask Assistant
                </Link>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

export default function SavedPage() {
  return (
    <AppShell activeNav="saved">
      <div className="space-y-6">
        <header className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Saved Opportunities
          </h1>
          <p className="text-sm text-slate-600">
            Track application progress, deadlines, and personal notes for your
            bookmarked opportunities.
          </p>
        </header>
        <Suspense
          fallback={
            <p className="py-12 text-center text-sm text-slate-500">
              Loading saved opportunities...
            </p>
          }
        >
          <SavedContent />
        </Suspense>
      </div>
    </AppShell>
  );
}
