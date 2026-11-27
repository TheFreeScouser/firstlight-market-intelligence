import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createUserClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";

export type Role = Database["public"]["Enums"]["mi_member_role"];
export type Org = Database["public"]["Tables"]["mi_organisations"]["Row"];

export interface Session {
  userId: string;
  email: string | null;
  displayName: string | null;
  org: Org;
  role: Role;
  memberships: { org: Org; role: Role }[];
}

export class AuthorisationError extends Error {
  constructor(message = "You do not have permission to perform this action.") {
    super(message);
    this.name = "AuthorisationError";
  }
}

/** Validates the session with Supabase Auth (getUser re-verifies the JWT server-side). */
export const getSession = cache(async (): Promise<Session | null> => {
  const supabase = await createUserClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const { data: rows } = await supabase
    .from("mi_memberships")
    .select("role, mi_organisations(*)")
    .eq("user_id", auth.user.id);
  const memberships = (rows ?? [])
    .map((r) => ({ org: r.mi_organisations as unknown as Org, role: r.role }))
    .filter((m) => m.org)
    .sort((a, b) => Number(a.org.is_demo) - Number(b.org.is_demo));
  if (memberships.length === 0) return { userId: auth.user.id, email: auth.user.email ?? null, displayName: null, org: null as unknown as Org, role: "viewer", memberships };
  const { data: profile } = await supabase.from("mi_profiles").select("display_name, active_org_id").eq("user_id", auth.user.id).maybeSingle();
  const active = memberships.find((m) => m.org.id === profile?.active_org_id) ?? memberships[0];
  return {
    userId: auth.user.id,
    email: auth.user.email ?? null,
    displayName: profile?.display_name ?? null,
    org: active.org,
    role: active.role,
    memberships,
  };
});

export async function requireSession(): Promise<Session> {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!s.org) redirect("/no-access");
  return s;
}

export function canWrite(role: Role) {
  return role === "owner" || role === "admin" || role === "analyst";
}

export function isAdmin(role: Role) {
  return role === "owner" || role === "admin";
}

/** For server actions: authenticated writer in the active organisation. */
export async function requireWriter(): Promise<Session> {
  const s = await getSession();
  if (!s?.org) throw new AuthorisationError("Not signed in.");
  if (!canWrite(s.role)) throw new AuthorisationError();
  return s;
}

export async function requireAdmin(): Promise<Session> {
  const s = await getSession();
  if (!s?.org) throw new AuthorisationError("Not signed in.");
  if (!isAdmin(s.role)) throw new AuthorisationError("Administrator access required.");
  return s;
}

/**
 * Verify that a row belongs to the caller's active organisation before a
 * service-role write. Prevents cross-tenant IDOR on admin-client paths.
 */
export async function assertOwned(table: "mi_research_jobs" | "mi_opportunities" | "mi_markets" | "mi_product_blueprints" | "mi_research_reports" | "mi_schedules" | "mi_watchlists" | "mi_integration_tokens", id: string, orgId: string) {
  const { data } = await createAdminClient().from(table).select("id").eq("id", id).eq("org_id", orgId).maybeSingle();
  if (!data) throw new AuthorisationError("Record not found in your organisation.");
}

/** Rate-limit user-triggered expensive actions (per user, fixed window). */
export async function rateLimit(bucket: string, limit: number, windowSeconds: number) {
  const { data, error } = await createAdminClient().rpc("mi_rate_limit", { p_bucket: bucket, p_limit: limit, p_window_seconds: windowSeconds });
  if (error) return; // fail open on limiter errors; budgets still apply
  if (data === false) throw new AuthorisationError("Too many requests. Please wait a moment and try again.");
}
