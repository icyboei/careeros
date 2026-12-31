import { Suspense } from "react";
import Link from "next/link";
import { MessageSquare } from "lucide-react";
import { SignOutButton } from "@/components/sign-out-button";
import { Button } from "@/components/ui/button";
import { APP_CONFIG } from "@/config/app";
import { getServerSession } from "@/lib/auth-guards";

interface AppShellProps {
  children: React.ReactNode;
  activeNav?:
    | "home"
    | "explore"
    | "eligibility"
    | "assistant"
    | "saved"
    | "profile"
    | "admin";
  hideFloatingAssistant?: boolean;
}

const NAV_ITEMS = [
  { key: "home", href: "/", label: "Home" },
  { key: "explore", href: "/opportunities", label: "Explore" },
  { key: "eligibility", href: "/eligibility", label: "My Eligibility" },
  { key: "assistant", href: "/assistant", label: "AI Assistant" },
  { key: "saved", href: "/saved", label: "Saved" },
] as const;

async function AdminNavLink({ active }: { active: boolean }) {
  const session = await getServerSession();
  if (session?.user.role !== "ADMIN") return null;
  return (
    <Link
      href="/admin"
      className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
        active
          ? "bg-slate-900 text-white"
          : "text-slate-600 hover:bg-stone-200/60 hover:text-slate-900"
      }`}
    >
      Admin
    </Link>
  );
}

async function HeaderAuthControls({
  profileActive,
}: {
  profileActive: boolean;
}) {
  const session = await getServerSession();
  if (session) {
    return (
      <>
        <Link href="/profile">
          <Button
            variant={profileActive ? "secondary" : "ghost"}
            size="sm"
            className="text-slate-700"
          >
            {session.user.name.split(" ")[0] || "Profile"}
          </Button>
        </Link>
        <SignOutButton />
      </>
    );
  }
  return (
    <>
      <Link href="/sign-in">
        <Button variant="ghost" size="sm" className="text-slate-700">
          Sign in
        </Button>
      </Link>
      <Link href="/sign-up">
        <Button size="sm" className="bg-teal-700 text-white hover:bg-teal-800">
          Get started
        </Button>
      </Link>
    </>
  );
}

export function AppShell({
  children,
  activeNav,
  hideFloatingAssistant = false,
}: AppShellProps) {
  return (
    <div className="flex min-h-screen flex-col bg-[#faf9f6] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-stone-200/90 bg-[#faf9f6]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-6">
            <Link
              href="/"
              className="flex items-center gap-2 text-base font-semibold tracking-tight text-slate-900"
            >
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-teal-200 bg-teal-50 text-xs font-bold text-teal-800">
                C
              </span>
              <span>{APP_CONFIG.name}</span>
            </Link>

            <nav
              aria-label="Primary navigation"
              className="flex flex-wrap items-center gap-1"
            >
              {NAV_ITEMS.map((item) => {
                const active = activeNav === item.key;
                return (
                  <Link
                    key={item.key}
                    href={item.href}
                    className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                      active
                        ? "bg-teal-50 text-teal-900 ring-1 ring-teal-200/80"
                        : "text-slate-600 hover:bg-stone-200/60 hover:text-slate-900"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
              <Suspense fallback={null}>
                <AdminNavLink active={activeNav === "admin"} />
              </Suspense>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <Suspense
              fallback={
                <div className="h-8 w-24 rounded-md bg-stone-200/60" />
              }
            >
              <HeaderAuthControls profileActive={activeNav === "profile"} />
            </Suspense>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-8">
        {children}
      </main>

      <footer className="border-t border-stone-200/80 bg-white/60 py-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 text-xs text-slate-500">
          <p>
            {APP_CONFIG.name} — Verified, source-cited opportunity intelligence.
            Always confirm final rules on the official portal before applying.
          </p>
          <div className="flex items-center gap-4">
            <Link href="/opportunities" className="hover:text-slate-800">
              Explore
            </Link>
            <Link href="/eligibility" className="hover:text-slate-800">
              My Eligibility
            </Link>
            <Link href="/assistant" className="hover:text-slate-800">
              AI Assistant
            </Link>
            <Link href="/profile" className="hover:text-slate-800">
              Privacy &amp; Profile
            </Link>
          </div>
        </div>
      </footer>

      {!hideFloatingAssistant && activeNav !== "assistant" && (
        <Link
          href="/assistant"
          aria-label="Open CareerOS AI Assistant"
          className="fixed right-5 bottom-5 z-40 inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-700 px-4 py-2.5 text-sm font-medium text-white shadow-md transition-colors hover:bg-teal-800"
        >
          <MessageSquare className="h-4 w-4" />
          <span>Ask Assistant</span>
        </Link>
      )}
    </div>
  );
}
