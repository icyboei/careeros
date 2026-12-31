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
import { getServerSession } from "@/lib/auth-guards";

async function SessionStatus() {
  const session = await getServerSession();

  if (session) {
    return (
      <div className="space-y-4">
        <div className="rounded-md border p-4 text-sm">
          <p>
            Signed in as{" "}
            <span className="font-medium">{session.user.name}</span> (
            {session.user.email})
          </p>
          <p className="mt-1 text-muted-foreground">
            Role: <span className="font-mono">{session.user.role}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/opportunities">
            <Button>Browse Opportunities</Button>
          </Link>
          <Link href="/profile">
            <Button variant="outline">My Profile &amp; Privacy</Button>
          </Link>
          {session.user.role === "ADMIN" && (
            <Link href="/admin">
              <Button variant="outline">Go to Admin</Button>
            </Link>
          )}
          <SignOutButton />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        You are currently browsing as a visitor. Sign in or create an account to
        manage your profile and check eligibility in upcoming milestones.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/opportunities">
          <Button>Browse Opportunities</Button>
        </Link>
        <Link href="/sign-in">
          <Button variant="outline">Sign in</Button>
        </Link>
        <Link href="/sign-up">
          <Button variant="outline">Create account</Button>
        </Link>
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-6 py-12">
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">{APP_CONFIG.name}</CardTitle>
          <CardDescription>
            Verified government recruitment/entrance examinations and
            scholarships in India for users aged 18 and over.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <Suspense
            fallback={
              <p className="text-sm text-muted-foreground">
                Checking session...
              </p>
            }
          >
            <SessionStatus />
          </Suspense>
        </CardContent>
      </Card>
    </main>
  );
}
