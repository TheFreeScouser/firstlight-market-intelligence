import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { BrandLockup } from "@/components/shell/brand";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const session = await getSession();
  const { next, error } = await searchParams;
  if (session?.org) redirect(next && next.startsWith("/") && !next.startsWith("//") ? next : "/");
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex justify-center">
          <BrandLockup />
        </div>
        <div className="rounded-lg border border-border bg-surface p-6">
          <h1 className="text-base font-semibold">Sign in</h1>
          <p className="mb-4 mt-1 text-xs text-muted">Private, invite-only workspace. Accounts are created by an administrator.</p>
          {error ? <p className="mb-3 rounded border border-negative/30 bg-negative-soft px-3 py-2 text-xs text-negative">{error}</p> : null}
          <LoginForm next={next} />
        </div>
      </div>
    </main>
  );
}
