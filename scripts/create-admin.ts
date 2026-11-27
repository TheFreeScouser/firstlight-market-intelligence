/**
 * Bootstrap the first organisation and owner account (invite-only system).
 *
 *   npm run admin:create -- --email you@example.com [--password '...'] [--org "FirstLight AI"]
 *
 * With --password the account is created immediately (email confirmed).
 * Without it an invitation email is sent (requires Supabase SMTP configured).
 */
import { config } from "dotenv";
config({ path: ".env.local" });
config();
import { createAdminClient } from "../src/lib/supabase/admin";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

async function main() {
  const email = arg("email");
  const password = arg("password");
  const orgName = arg("org") ?? "FirstLight AI";
  if (!email) throw new Error("--email is required");
  if (password && password.length < 12) throw new Error("Password must be at least 12 characters");
  const admin = createAdminClient();

  let { data: org } = await admin.from("mi_organisations").select("id, name").eq("name", orgName).eq("is_demo", false).maybeSingle();
  if (!org) {
    const slug = orgName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "firstlight";
    const created = await admin.from("mi_organisations").insert({ name: orgName, slug }).select("id, name").single();
    if (created.error) throw created.error;
    org = created.data;
    console.log(`Created organisation "${org.name}" (${org.id})`);
  }

  const { data: existing } = await admin.rpc("mi_find_user_by_email", { p_email: email });
  if (existing) {
    await admin.from("mi_memberships").upsert({ org_id: org.id, user_id: existing, role: "owner" }, { onConflict: "org_id,user_id" });
    await admin.from("mi_profiles").update({ active_org_id: org.id }).eq("user_id", existing);
    if (password) await admin.auth.admin.updateUserById(existing, { password });
    console.log(`Existing user ${email} is now an owner of "${org.name}".`);
    return;
  }
  const meta = { mi_org_id: org.id, mi_role: "owner" };
  if (password) {
    const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: meta });
    if (error) throw error;
    console.log(`Created owner account ${email}. Sign in at ${process.env.APP_URL ?? "http://localhost:3000"}/login`);
  } else {
    const { error } = await admin.auth.admin.inviteUserByEmail(email, { data: meta, redirectTo: `${process.env.APP_URL ?? "http://localhost:3000"}/auth/confirm` });
    if (error) throw error;
    console.log(`Invitation sent to ${email}.`);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
