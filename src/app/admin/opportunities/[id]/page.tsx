import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { updateOpportunityAction } from "@/app/admin/opportunities/actions";
import { OpportunityForm } from "@/components/admin/opportunity-form";
import { OpportunityLifecycleControls } from "@/components/admin/opportunity-lifecycle-controls";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requireAdminUser } from "@/lib/auth-guards";
import { formatISTDateTime, toISTDateTimeInputValue } from "@/lib/dates";
import {
  getActiveCategories,
  getAdminOpportunityById,
} from "@/lib/opportunity-queries";

async function AdminOpportunityDetailContent({
  paramsPromise,
}: {
  paramsPromise: Promise<{ id: string }>;
}) {
  const { id } = await paramsPromise;
  await requireAdminUser();
  const [{ opportunity, auditLogs }, categories] = await Promise.all([
    getAdminOpportunityById(id),
    getActiveCategories(),
  ]);

  if (!opportunity) {
    notFound();
  }

  const updateAction = updateOpportunityAction.bind(null, opportunity.id);
  const isVerified = Boolean(
    opportunity.verifiedByAdminId && opportunity.lastVerifiedAt,
  );
  const verifiedSummary =
    isVerified && opportunity.verifiedByAdmin && opportunity.lastVerifiedAt
      ? `Verified by ${opportunity.verifiedByAdmin.name} (${opportunity.verifiedByAdmin.email}) on ${formatISTDateTime(opportunity.lastVerifiedAt)}.`
      : null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Verification &amp; Publishing</CardTitle>
          <CardDescription>
            Material edits invalidate previous verification. Published records
            must be verified against the official source.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <OpportunityLifecycleControls
            opportunityId={opportunity.id}
            status={opportunity.status}
            hasOfficialSourceUrl={Boolean(opportunity.officialSourceUrl)}
            isVerified={isVerified}
            verifiedSummary={verifiedSummary}
          />
          <div className="mt-4">
            <Link href={`/admin/opportunities/${opportunity.id}/rules`}>
              <Button variant="outline">
                Manage Source Documents &amp; Eligibility Rules
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Edit Opportunity</CardTitle>
          <CardDescription>
            Editing any material field clears the current verification and
            reverts published records to Draft.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <OpportunityForm
            categories={categories.map((c) => ({ id: c.id, name: c.name }))}
            action={updateAction}
            submitLabel="Save Changes"
            initialValues={{
              title: opportunity.title,
              organisation: opportunity.organisation,
              countryCode: opportunity.countryCode,
              categoryId: opportunity.categoryId,
              description: opportunity.description,
              officialSourceUrl: opportunity.officialSourceUrl ?? "",
              applicationOpenDate: toISTDateTimeInputValue(
                opportunity.applicationOpenDate,
              ),
              applicationDeadline: toISTDateTimeInputValue(
                opportunity.applicationDeadline,
              ),
              fee: opportunity.fee ?? "",
            }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Admin Audit Log</CardTitle>
          <CardDescription>
            Immutable record of who modified this opportunity, what changed, and
            when (IST).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {auditLogs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No audit logs yet.</p>
          ) : (
            <ul className="space-y-3 text-sm">
              {auditLogs.map((log) => (
                <li
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3"
                >
                  <div>
                    <span className="font-mono font-medium">{log.action}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      by {log.adminUser.name} ({log.adminUser.email})
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {formatISTDateTime(log.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function AdminOpportunityDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Manage Opportunity
          </h1>
          <p className="text-sm text-muted-foreground">
            Review details, verify against official source, publish, or archive.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link href="/admin/opportunities">
            <Button variant="outline">Back to list</Button>
          </Link>
        </div>
      </div>

      <Suspense
        fallback={
          <p className="text-sm text-muted-foreground">
            Loading opportunity...
          </p>
        }
      >
        <AdminOpportunityDetailContent paramsPromise={params} />
      </Suspense>
    </main>
  );
}
