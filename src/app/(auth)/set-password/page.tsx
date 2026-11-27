import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { BrandLockup } from "@/components/shell/brand";
import { SetPasswordForm } from "./set-password-form";

export default async function SetPasswordPage() {
  const s = await getSession();
  if (!s) redirect("/login");
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex justify-center"><BrandLockup /></div>
        <div className="rounded-lg border border-border bg-surface p-6">
          <h1 className="text-base font-semibold">Set your password</h1>
          <p className="mb-4 mt-1 text-xs text-muted">Signed in as {s.email}. Choose a password of at least 12 characters.</p>
          <SetPasswordForm />
        </div>
      </div>
    </main>
  );
}
