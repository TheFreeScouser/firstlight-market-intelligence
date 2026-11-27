"use client";

import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { Button } from "@/components/ui/primitives";

export function SignOutButton({ compact }: { compact?: boolean }) {
  const router = useRouter();
  return (
    <Button
      variant="ghost"
      size={compact ? "icon" : "default"}
      title="Sign out"
      onClick={async () => {
        await createBrowserSupabase().auth.signOut();
        router.replace("/login");
        router.refresh();
      }}
    >
      <LogOut />
      {compact ? null : "Sign out"}
    </Button>
  );
}
