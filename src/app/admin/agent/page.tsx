import { Suspense } from "react";
import Link from "next/link";
import {
  ExtractionReviewButtons,
  RegisterSourceForm,
  SourceToggleButton,
  TriggerSyncButton,
} from "@/components/admin/agent-dashboard-controls";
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
import { formatISTDateTime } from "@/lib/dates";
import { getAiProviderStatus } from "@/lib/intelligence/ai-provider";
import { getActiveCategories } from "@/lib/opportunity-queries";
import { prisma } from "@/lib/prisma";

async function AgentDashboardContent() {
  await requireAdminUser();
  const aiStatus = getAiProviderStatus();

  const [
    categories,
    sources,
    recentRuns,
    extractions,
    failedChecksCount,
    statusCounts,
  ] = await Promise.all([
    getActiveCategories(),
    prisma.sourceRegistry.findMany({
      include: { category: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.agentExecutionLog.findMany({
      orderBy: { startedAt: "desc" },
      take: 10,
    }),
    prisma.documentExtraction.findMany({
      include: {
        sourceDocumentVersion: {
          include: { sourceDocument: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    prisma.sourceCheckLog.count({
      where: { status: "FAILED" },
    }),
    prisma.documentExtraction.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
  ]);

  const countByStatus = new Map(
    statusCounts.map((s) => [s.status, s._count._all]),
  );
  const lastSync = recentRuns[0]?.finishedAt ?? recentRuns[0]?.startedAt ?? null;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Registered Sources</CardDescription>
            <CardTitle className="text-2xl">{sources.length}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Awaiting Review</CardDescription>
            <CardTitle className="text-2xl">
              {countByStatus.get("NEEDS_REVIEW") ?? 0}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Verified / Published</CardDescription>
            <CardTitle className="text-2xl">
              {(countByStatus.get("VERIFIED") ?? 0) +
                (countByStatus.get("PUBLISHED") ?? 0)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Failed Checks / Expired</CardDescription>
            <CardTitle className="text-2xl">
              {failedChecksCount} / {countByStatus.get("EXPIRED") ?? 0}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Autonomous Discovery Control</CardTitle>
              <CardDescription>
                Last synchronization: {formatISTDateTime(lastSync)}
              </CardDescription>
            </div>
            <Badge variant={aiStatus.llmConfigured ? "default" : "outline"}>
              Extraction Mode: {aiStatus.mode} ({aiStatus.providerId}:
              {aiStatus.modelId})
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {!aiStatus.llmConfigured && (
            <p className="text-xs text-muted-foreground">
              No external LLM API key is configured; running deterministic
              heuristic extraction (zero external API cost). Set{" "}
              <code>AI_PROVIDER=openai-compatible</code> and{" "}
              <code>AI_API_KEY</code> to enable LLM extraction.
            </p>
          )}
          <TriggerSyncButton />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Register Official Source</CardTitle>
          <CardDescription>
            Add official government portals, PDFs, scholarship boards, or career
            pages for continuous monitoring.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <RegisterSourceForm
            categories={categories.map((c) => ({ id: c.id, name: c.name }))}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Source Registry ({sources.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {sources.length === 0 ? (
            <p className="text-muted-foreground">
              No sources registered yet.
            </p>
          ) : (
            sources.map((src) => (
              <div
                key={src.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3"
              >
                <div className="space-y-1">
                  <p className="font-medium">
                    {src.name} ({src.countryCode}) — {src.category.name}
                  </p>
                  <p className="text-xs text-muted-foreground break-all">
                    {src.officialUrl}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Reliability: {src.reliability} • Every{" "}
                    {src.monitoringFrequencyMinutes}m • Last checked:{" "}
                    {formatISTDateTime(src.lastCheckedAt)}
                    {src.nextRetryAt
                      ? ` • Next retry: ${formatISTDateTime(src.nextRetryAt)}`
                      : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={src.isActive ? "secondary" : "outline"}>
                    {src.isActive ? "Active" : "Disabled"}
                  </Badge>
                  <SourceToggleButton
                    sourceId={src.id}
                    isActive={src.isActive}
                  />
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Extracted Documents &amp; Verification Queue</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {extractions.length === 0 ? (
            <p className="text-muted-foreground">No extractions yet.</p>
          ) : (
            extractions.map((ext) => (
              <div
                key={ext.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3"
              >
                <div className="space-y-1">
                  <p className="font-medium">
                    {ext.sourceDocumentVersion.sourceDocument.title}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Provider: {ext.aiProvider} ({ext.aiModel}) • Confidence:{" "}
                    {ext.confidenceScore.toString()}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={
                      ext.status === "PUBLISHED" || ext.status === "VERIFIED"
                        ? "secondary"
                        : ext.status === "REJECTED"
                          ? "destructive"
                          : "outline"
                    }
                  >
                    {ext.status}
                  </Badge>
                  {(ext.status === "NEEDS_REVIEW" ||
                    ext.status === "VERIFIED" ||
                    ext.status === "UPDATED") && (
                    <ExtractionReviewButtons extractionId={ext.id} />
                  )}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Agent Execution History</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {recentRuns.length === 0 ? (
            <p className="text-muted-foreground">No agent runs recorded yet.</p>
          ) : (
            recentRuns.map((run) => (
              <div
                key={run.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3"
              >
                <div>
                  <p className="font-medium">
                    {run.agentName} ({run.triggerType})
                  </p>
                  <p className="text-xs text-muted-foreground">{run.summary}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{run.status}</Badge>
                  <span className="text-xs text-muted-foreground">
                    {formatISTDateTime(run.startedAt)}
                  </span>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function AdminAgentPage() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Opportunity Intelligence Agent
          </h1>
          <p className="text-sm text-muted-foreground">
            Monitor official sources, review AI extractions, and inspect agent
            runs.
          </p>
        </div>
        <Link href="/admin">
          <Button variant="outline">Admin Home</Button>
        </Link>
      </div>

      <Suspense
        fallback={
          <p className="text-sm text-muted-foreground">
            Loading agent dashboard...
          </p>
        }
      >
        <AgentDashboardContent />
      </Suspense>
    </main>
  );
}
