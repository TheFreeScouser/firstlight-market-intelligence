"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { Button, Field, Input } from "@/components/ui/primitives";

export function LoginForm({ next }: { next?: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";

  function signIn(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const supabase = createBrowserSupabase();
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        setMessage({ tone: "error", text: "Sign-in failed. Check your email and password." });
        return;
      }
      router.replace(safeNext);
      router.refresh();
    });
  }

  function magicLink() {
    if (!email) {
      setMessage({ tone: "error", text: "Enter your email address first." });
      return;
    }
    start(async () => {
      const supabase = createBrowserSupabase();
      // shouldCreateUser: false — links are only sent to existing (invited) accounts.
      await supabase.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false, emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}` },
      });
      // Same message regardless of outcome to avoid account enumeration.
      setMessage({ tone: "info", text: "If an account exists for this address, a sign-in link has been sent." });
    });
  }

  return (
    <form onSubmit={signIn} className="flex flex-col gap-3">
      <Field label="Email">
        <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Field label="Password">
        <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      {message ? <p className={message.tone === "error" ? "text-xs text-negative" : "text-xs text-muted"}>{message.text}</p> : null}
      <Button type="submit" disabled={pending || !password}>{pending ? "Signing in…" : "Sign in"}</Button>
      <Button type="button" variant="outline" onClick={magicLink} disabled={pending}>Email me a sign-in link</Button>
    </form>
  );
}
