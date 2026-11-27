/**
 * Create a separate, clearly labelled demo workspace for an existing user.
 *   npm run seed:demo -- --email you@example.com
 */
import { config } from "dotenv";
config({ path: ".env.local" });
config();
import { createAdminClient } from "../src/lib/supabase/admin";
import { seedDemoWorkspace } from "../src/lib/demo/seed";

async function main() {
  const i = process.argv.indexOf("--email");
  const email = i > -1 ? process.argv[i + 1] : undefined;
  if (!email) throw new Error("--email is required");
  const admin = createAdminClient();
  const { data: userId } = await admin.rpc("mi_find_user_by_email", { p_email: email });
  if (!userId) throw new Error(`No user ${email}. Create one with npm run admin:create first.`);
  const orgId = await seedDemoWorkspace(admin, userId);
  console.log(`Demo workspace created (${orgId}). Switch to it from the sidebar.`);
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
