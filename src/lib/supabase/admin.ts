import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { supabaseUrl } from "./env";

export type AdminClient = SupabaseClient<Database>;

let cached: AdminClient | null = null;

/**
 * Service-role client. Bypasses RLS — use ONLY in server code after an
 * explicit authorisation check (see lib/auth.ts), and always scope queries
 * by org_id. Never import from client components.
 */
export function createAdminClient(): AdminClient {
  if (typeof window !== "undefined") throw new Error("Admin client cannot be used in the browser");
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SECRET_KEY is not set");
  cached ??= createClient<Database>(supabaseUrl(), key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cached;
}
