"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { Button, Field, Input } from "@/components/ui/primitives";

export function SetPasswordForm() {
  const router = useRouter();
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (pw.length < 12) return setError("Use at least 12 characters.");
        if (pw !== confirm) return setError("Passwords do not match.");
        start(async () => {
          const { error } = await createBrowserSupabase().auth.updateUser({ password: pw });
          if (error) setError(error.message);
          else {
            router.replace("/");
            router.refresh();
          }
        });
      }}
    >
      <Field label="New password"><Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
      <Field label="Confirm password"><Input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
      {error ? <p className="text-xs text-negative">{error}</p> : null}
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save password"}</Button>
    </form>
  );
}
