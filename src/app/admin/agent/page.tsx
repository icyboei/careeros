import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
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
import { getAiProviderHealth } from "@/lib/intelligence/ai-provider";
import { getActiveCategories } from "@/lib/opportunity-queries";
import { prisma } from "@/lib/prisma";

function computeNextDueAt(
  sources: ReadonlyArray<{
    isActive: boolean;
    monitoringFrequencyMinutes: number;
    lastSuccessAt: Date | null;
    nextRetryAt: Date | null;
  }>,
  now: Date,
): Date | null {
  const active = sources.filter((s) => s.isActive);
  if (active.length === 0) return null;

  let earliest: Date | null = null;
  for (const s of active) {
    let dueAt: Date;
    if (s.nextRetryAt) {
      dueAt = s.nextRetryAt;
    } else if (s.lastSuccessAt) {
      dueAt = new Date(
        s.lastSuccessAt.getTime() + s.monitoringFrequencyMinutes * 60_000,
      );
    } else {
      dueAt = now;
    }
    if (!earliest || dueAt.getTime() < earliest.getTime()) {
      earliest = dueAt;
    }
  }
  return earliest;
}

async function AgentDashboardContent() {
  await connection();
  await requireAdminUser();
  const now = new Date();
  const aiStatus = await getAiProviderHealth(now);

  const [
    categories,
    sources,
    recentRuns,
    extractions,
    successChecksCount,
    failedChecksCount,
    publishedOppCount,
    statusCounts,
    providerCounts,
    recentChanges,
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
      where: { status: { in: ["SUCCESS", "NO_CHANGE"] } },
    }),
    prisma.sourceCheckLog.count({
      where: { status: "FAILED" },
    }),
    prisma.opportunity.count({
      where: { status: "PUBLISHED" },
    }),
    prisma.documentExtraction.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
    prisma.documentExtraction.groupBy({
      by: ["aiProvider"],
      _count: { _all: true },
    }),
    prisma.opportunityChangeEvent.findMany({
      include: {
        opportunity: { select: { id: true, title: true } },
      },
      orderBy: { detectedAt: "desc" },
      take: 12,
    }),
  ]);

  const countByStatus = new Map(
    statusCounts.map((s) => [s.status, s._count._all]),
  );
  const lastRun = recentRuns[0] ?? null;
  const lastSync = lastRun?.finishedAt ?? lastRun?.startedAt ?? null;
  const isRunning = lastRun?.status === "RUNNING";
  const nextScheduledAt = computeNextDueAt(sources, now);

  const deterministicCount = providerCounts
    .filter((p) => p.aiProvider === "local-deterministic")
    .reduce((acc, p) => acc + p._count._all, 0);
  const llmCount = providerCounts
    .filter((p) => p.aiProvider !== "local-deterministic")
    .reduce((acc, p) => acc + p._count._all, 0);
  const activeSourcesCount = sources.filter((s) => s.isActive).length;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Agent Status</CardDescription>
            <CardTitle className="text-xl">
              {isRunning ? "RUNNING" : "IDLE"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Active sources: {activeSourcesCount} / {sources.length}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Source Checks (OK / Failed)</CardDescription>
            <CardTitle className="text-xl">
              {successChecksCount} / {failedChecksCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            New discoveries: {extractions.length}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Pending Reviews / Published</CardDescription>
            <CardTitle className="text-xl">
              {countByStatus.get("NEEDS_REVIEW") ?? 0} / {publishedOppCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Expired extractions: {countByStatus.get("EXPIRED") ?? 0}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Extraction Usage (LLM / Det.)</CardDescription>
            <CardTitle className="text-xl">
              {llmCount} / {deterministicCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Mode: {aiStatus.mode}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Autonomous Discovery Control</CardTitle>
              <CardDescription>
                Last execution: {formatISTDateTime(lastSync)} • Next scheduled
                due: {formatISTDateTime(nextScheduledAt)}
              </CardDescription>
            </div>
            <Badge variant={aiStatus.llmConfigured ? "default" : "outline"}>
              {aiStatus.mode} ({aiStatus.providerId}:{aiStatus.modelId})
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {!aiStatus.llmConfigured && (
            <p className="text-xs text-muted-foreground">
              External paid AI is{" "}
              <strong>
                {aiStatus.externalAiEnabled ? "enabled" : "disabled (safe default)"}
              </strong>
              ; running deterministic universal extraction (zero external API
              cost, max {aiStatus.maxTokensPerCall} tokens/call limit when LLM
              enabled). Set <code>AI_PROVIDER=ollama</code> +{" "}
              <code>OLLAMA_MODEL</code> for free local LLM, or{" "}
              <code>AI_ENABLE_EXTERNAL=true</code> with{" "}
              <code>AI_PROVIDER=openai-compatible</code> / <code>gemini</code>{" "}
              and API key after approval.
            </p>
          )}
          <div className="grid gap-3 rounded-md border bg-muted/40 p-3 text-xs sm:grid-cols-4">
            <div>
              <span className="text-muted-foreground">AI Calls (24h):</span>{" "}
              <span className="font-medium">{aiStatus.totalCalls24h}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Errors (24h):</span>{" "}
              <span className="font-medium">{aiStatus.errorCalls24h}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Tokens (24h):</span>{" "}
              <span className="font-medium">{aiStatus.totalTokens24h}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Est. Cost / Avg Latency:</span>{" "}
              <span className="font-medium">
                ${aiStatus.estimatedCostUsd24h.toFixed(4)} / {aiStatus.avgLatencyMs24h}ms
              </span>
            </div>
          </div>
          <TriggerSyncButton />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Register Official Source</CardTitle>
          <CardDescription>
            Add official portals, RSS/Atom feeds, XML sitemaps, or PDFs for
            continuous monitoring.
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
            <p className="text-muted-foreground">No sources registered yet.</p>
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
                    Tier: {src.authorityTier} • Strategy: {src.discoveryStrategy}{" "}
                    • Reliability: {src.reliability} • Every{" "}
                    {src.monitoringFrequencyMinutes}m • Last checked:{" "}
                    {formatISTDateTime(src.lastCheckedAt)}
                    {src.nextRetryAt
                      ? ` • Next retry: ${formatISTDateTime(src.nextRetryAt)}`
                      : ""}
                  </p>
                  {src.lastError && (
                    <p className="text-xs text-rose-700">
                      Last error: {src.lastError}
                    </p>
                  )}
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
                    {ext.sourceDocumentVersion.sourceDocument.title} (v
                    {ext.sourceDocumentVersion.version})
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Provider: {ext.aiProvider} ({ext.aiModel}) • Confidence:{" "}
                    {ext.confidenceScore.toString()}
                  </p>
                  {ext.reviewNotes && (
                    <p className="text-xs text-amber-700 dark:text-amber-300">
                      {ext.reviewNotes}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={
                      ext.status === "PUBLISHED" ||
                      ext.status === "VERIFIED" ||
                      ext.status === "UPDATED"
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
          <CardTitle>Detected Opportunity Updates &amp; Revisions</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {recentChanges.length === 0 ? (
            <p className="text-muted-foreground">
              No change events detected yet.
            </p>
          ) : (
            recentChanges.map((evt) => (
              <div
                key={evt.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3"
              >
                <div className="space-y-0.5">
                  <p className="font-medium">{evt.opportunity.title}</p>
                  <p className="text-xs text-muted-foreground">{evt.summary}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{evt.changeType}</Badge>
                  <span className="text-xs text-muted-foreground">
                    {formatISTDateTime(evt.detectedAt)}
                  </span>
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
            Production operations, source monitoring, AI extractions, and
            governance.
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
