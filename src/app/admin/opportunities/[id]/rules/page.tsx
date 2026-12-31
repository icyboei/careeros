import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AddSourceDocumentForm,
  RuleSetApproveButton,
  SourceVersionControls,
} from "@/components/admin/rules-governance-controls";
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
import { getAdminEligibilityData } from "@/lib/eligibility/queries";

async function RulesContent({
  paramsPromise,
}: {
  paramsPromise: Promise<{ id: string }>;
}) {
  const { id } = await paramsPromise;
  await requireAdminUser();

  const { opportunity, sourceDocuments, ruleSets } =
    await getAdminEligibilityData(id);
  if (!opportunity) {
    notFound();
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Source Documents ({opportunity.title})</CardTitle>
          <CardDescription>
            Every governing source must be verified with SHA-256 and
            verification evidence before an associated rule set can be approved.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <AddSourceDocumentForm opportunityId={opportunity.id} />

          <div className="space-y-4">
            {sourceDocuments.map((doc) => (
              <div key={doc.id} className="rounded-md border p-4 text-sm">
                <p className="font-medium">
                  {doc.title}{" "}
                  {doc.referenceCode ? `(${doc.referenceCode})` : ""}
                </p>
                <p className="text-xs text-muted-foreground break-all">
                  {doc.sourceType} • {doc.sourceUrl}
                </p>
                {doc.versions.map((ver) => (
                  <div key={ver.id} className="mt-3 rounded bg-muted/40 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs">
                        v{ver.version} • SHA-256: {ver.contentHash.slice(0, 16)}
                        ...
                      </span>
                      <Badge
                        variant={
                          ver.verificationStatus === "VERIFIED"
                            ? "secondary"
                            : "destructive"
                        }
                      >
                        {ver.verificationStatus}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Archive: {ver.archiveRef} • Retrieved:{" "}
                      {formatISTDateTime(ver.retrievedAt)}
                    </p>
                    {ver.verificationEvidence && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Evidence: {ver.verificationEvidence}
                      </p>
                    )}
                    <SourceVersionControls
                      opportunityId={opportunity.id}
                      versionId={ver.id}
                      status={ver.verificationStatus}
                    />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Eligibility Rule Sets</CardTitle>
          <CardDescription>
            Scoped by track/post (`scopeCode`) and cycle (`cycleLabel`).
            Approved rule sets are immutable and serialized on approval.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {ruleSets.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No eligibility rule sets defined yet.
            </p>
          ) : (
            ruleSets.map((rs) => (
              <div key={rs.id} className="rounded-md border p-4 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold">
                      {rs.scopeName} ({rs.scopeCode}) — v{rs.version}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Cycle: {rs.cycleLabel ?? "Not stated"} • Adapter:{" "}
                      <span className="font-mono">
                        {rs.adapterId}@{rs.adapterVersion}
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Criteria: {rs.criteria.length} • Linked sources:{" "}
                      {rs.sources.length}
                    </p>
                  </div>
                  <RuleSetApproveButton
                    opportunityId={opportunity.id}
                    ruleSetId={rs.id}
                    status={rs.status}
                  />
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function AdminOpportunityRulesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Source &amp; Eligibility Rule Governance
          </h1>
          <p className="text-sm text-muted-foreground">
            Verify official sources and approve versioned, scoped rule sets.
          </p>
        </div>
        <Link href="/admin/opportunities">
          <Button variant="outline">Back to opportunities</Button>
        </Link>
      </div>

      <Suspense
        fallback={
          <p className="text-sm text-muted-foreground">
            Loading rule governance...
          </p>
        }
      >
        <RulesContent paramsPromise={params} />
      </Suspense>
    </main>
  );
}
