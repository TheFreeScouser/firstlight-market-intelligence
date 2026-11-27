import { BrandLockup } from "@/components/shell/brand";
import { CompleteSignIn } from "./complete";

export default function AuthCompletePage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm text-center">
        <div className="mb-6 flex justify-center"><BrandLockup /></div>
        <CompleteSignIn />
      </div>
    </main>
  );
}
