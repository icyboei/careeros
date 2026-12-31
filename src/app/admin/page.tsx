import { Suspense } from "react";
import Link from "next/link";
import { SignOutButton } from "@/components/sign-out-button";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { APP_CONFIG } from "@/config/app";
import { requireAdminUser } from "@/lib/auth-guards";

async function AdminContent() {
  const session = await requireAdminUser();

  return (
    <div className="space-y-4">
      <div className="rounded-md border p-4 text-sm">
        <p>
          Signed in as <span className="font-medium">{session.user.name}</span>{" "}
          ({session.user.email})
        </p>
        <p className="mt-1 text-muted-foreground">
          Role: <span className="font-mono">{session.user.role}</span>
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/admin/opportunities">
          <Button>Manage Opportunities</Button>
        </Link>
        <Link href="/admin/agent">
          <Button variant="outline">Intelligence Agent Dashboard</Button>
        </Link>
        <Link href="/opportunities">
          <Button variant="outline">View Public Opportunities</Button>
        </Link>
        <Link href="/">
          <Button variant="outline">Home</Button>
        </Link>
        <SignOutButton />
      </div>
    </div>
  );
}

export default function AdminPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-6 py-12">
      <Card>
        <CardHeader>
          <CardTitle>{APP_CONFIG.name} Admin</CardTitle>
          <CardDescription>
            Create, verify, publish, and archive verified opportunities.
            Eligibility rule management will be added in Milestone 4.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense
            fallback={
              <p className="text-sm text-muted-foreground">
                Verifying admin access...
              </p>
            }
          >
            <AdminContent />
          </Suspense>
        </CardContent>
      </Card>
    </main>
  );
}
