import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createUserClient } from "@/lib/supabase/server";

/** Verifies invite / recovery / magic-link token hashes from Supabase email templates. */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const nextParam = url.searchParams.get("next") ?? "/";
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/";
  if (tokenHash && type) {
    const supabase = await createUserClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) {
      const dest = type === "invite" || type === "recovery" ? "/set-password" : next;
      return NextResponse.redirect(new URL(dest, url.origin));
    }
  }
  // Default Supabase templates use the implicit flow: tokens arrive in the URL
  // fragment, which only the browser can read. Browsers keep the fragment
  // across this redirect, so the client page can complete sign-in.
  if (!tokenHash) return NextResponse.redirect(new URL("/auth-complete", url.origin));
  return NextResponse.redirect(new URL("/login?error=The%20link%20is%20invalid%20or%20has%20expired.", url.origin));
}
