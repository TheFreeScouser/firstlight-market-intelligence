"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabase } from "@/lib/supabase/browser";

/** Completes implicit-flow links (invite / recovery / magic link) whose tokens are in the URL fragment. */
export function CompleteSignIn() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void complete();
    async function complete() {
      const params = new URLSearchParams(window.location.hash.slice(1));
      const access_token = params.get("access_token");
      const refresh_token = params.get("refresh_token");
      const type = params.get("type");
      // Remove tokens from the address bar and history immediately.
      window.history.replaceState(null, "", window.location.pathname);
      if (!access_token || !refresh_token) {
        await Promise.resolve();
        setError(
          params.get("error_description") ??
            "The link is invalid or has expired.",
        );
        return;
      }
      const { error: e } = await createBrowserSupabase().auth.setSession({
        access_token,
        refresh_token,
      });
      if (e) setError("The link is invalid or has expired.");
      else {
        router.replace(
          type === "invite" || type === "recovery" ? "/set-password" : "/",
        );
        router.refresh();
      }
    }
  }, [router]);
  return error ? (
    <div className="rounded-lg border border-border bg-surface p-6 text-sm">
      <p className="text-negative">{error}</p>
      <a href="/login" className="mt-3 inline-block text-accent">
        Back to sign in
      </a>
    </div>
  ) : (
    <p className="text-sm text-muted">Completing sign-in…</p>
  );
}
