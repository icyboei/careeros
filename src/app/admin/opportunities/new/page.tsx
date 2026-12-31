import { Suspense } from "react";
import Link from "next/link";
import { createOpportunityAction } from "@/app/admin/opportunities/actions";
import { OpportunityForm } from "@/components/admin/opportunity-form";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requireAdminUser } from "@/lib/auth-guards";
import { getActiveCategories } from "@/lib/opportunity-queries";

async function NewOpportunityContent() {
  await requireAdminUser();
  const categories = await getActiveCategories();

  return (
    <OpportunityForm
      categories={categories.map((c) => ({ id: c.id, name: c.name }))}
      action={createOpportunityAction}
      submitLabel="Create Draft"
    />
  );
}

export default function NewOpportunityPage() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-10">
      <div className="mb-6 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Create Opportunity Draft
          </h1>
          <p className="text-sm text-muted-foreground">
            Enter only verified facts from official documents. Leave unknown
            fields blank.
          </p>
        </div>
        <Link href="/admin/opportunities">
          <Button variant="outline">Back to list</Button>
        </Link>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Opportunity Details</CardTitle>
          <CardDescription>
            New opportunities start in Draft status and must be marked verified
            before publishing.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense
            fallback={
              <p className="text-sm text-muted-foreground">Loading form...</p>
            }
          >
            <NewOpportunityContent />
          </Suspense>
        </CardContent>
      </Card>
    </main>
  );
}
