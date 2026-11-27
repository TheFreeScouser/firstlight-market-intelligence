import { BrandLockup } from "@/components/shell/brand";
import { SignOutButton } from "@/components/shell/sign-out";

export default function NoAccess() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-sm rounded-lg border border-border bg-surface p-6 text-center">
        <div className="mb-4 flex justify-center"><BrandLockup /></div>
        <h1 className="text-base font-semibold">No workspace access</h1>
        <p className="mt-2 text-sm text-muted">Your account is not a member of any organisation. Ask an administrator to invite you.</p>
        <div className="mt-4"><SignOutButton /></div>
      </div>
    </main>
  );
}
