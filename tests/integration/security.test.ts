import { createHash, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import type { Database } from "@/lib/supabase/database.types";
import { enqueueDueSchedules } from "@/lib/jobs/scheduler";
import { POST as outreachFeedback } from "@/app/api/integrations/outreach/feedback/route";
import { admin, createOrg, createUser } from "./helpers";

async function seedOpportunity(orgId: string) {
  const { data } = await admin()
    .from("mi_opportunities")
    .insert({ org_id: orgId, name: "Automated document collection for UK accountancy practices", target_customer: "UK accountancy practices", customer_problem: "Chasing client documents takes hours every week" })
    .select("id")
    .single();
  return data!.id;
}

describe("row level security and tenancy", () => {
  it("isolates organisations from each other", async () => {
    const orgA = await createOrg("Org A");
    const orgB = await createOrg("Org B");
    const oppB = await seedOpportunity(orgB.id);
    const userA = await createUser(orgA.id, "analyst");

    const { data: seen } = await userA.client.from("mi_opportunities").select("id").eq("id", oppB);
    expect(seen).toEqual([]);
    const { data: orgs } = await userA.client.from("mi_organisations").select("id");
    expect(orgs!.map((o) => o.id)).toEqual([orgA.id]);
    // Cannot write into another organisation.
    const { error } = await userA.client.from("mi_markets").insert({ org_id: orgB.id, name: "Intrusion" });
    expect(error).not.toBeNull();
    // Cannot update another organisation's rows (silently affects nothing).
    await userA.client.from("mi_opportunities").update({ name: "Hacked name for test" }).eq("id", oppB);
    const { data: still } = await admin().from("mi_opportunities").select("name").eq("id", oppB).single();
    expect(still!.name).not.toBe("Hacked name for test");
  });

  it("enforces viewer read-only and admin-only settings", async () => {
    const org = await createOrg();
    const viewer = await createUser(org.id, "viewer");
    const analyst = await createUser(org.id, "analyst");
    const { error: vErr } = await viewer.client.from("mi_markets").insert({ org_id: org.id, name: "Viewer market" });
    expect(vErr).not.toBeNull();
    const { error: aErr } = await analyst.client.from("mi_markets").insert({ org_id: org.id, name: "Analyst market" });
    expect(aErr).toBeNull();
    // Analysts cannot change settings or scoring weights.
    await analyst.client.from("mi_settings").update({ budgets: { dailyLimitGbp: 9999 } }).eq("org_id", org.id);
    const { data: s } = await admin().from("mi_settings").select("budgets").eq("org_id", org.id).single();
    expect((s!.budgets as { dailyLimitGbp?: number }).dailyLimitGbp).not.toBe(9999);
    // Analysts cannot create jobs directly (cost controls are applied server-side).
    const { error: jobErr } = await analyst.client.from("mi_research_jobs").insert({ org_id: org.id, objective: "bypass budget", status: "queued" });
    expect(jobErr).not.toBeNull();
    // Analysts cannot escalate their own role.
    await analyst.client.from("mi_memberships").update({ role: "owner" }).eq("user_id", analyst.id);
    const { data: m } = await admin().from("mi_memberships").select("role").eq("user_id", analyst.id).single();
    expect(m!.role).toBe("analyst");
  });

  it("denies anonymous access and locks privileged RPCs", async () => {
    const org = await createOrg();
    await seedOpportunity(org.id);
    const anon = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
    const { data } = await anon.from("mi_opportunities").select("id");
    expect(data ?? []).toEqual([]);
    const user = await createUser(org.id, "owner");
    const { error: claimErr } = await user.client.rpc("mi_claim_jobs", { p_worker: "x", p_limit: 1, p_lease_seconds: 10 });
    expect(claimErr).not.toBeNull();
    const { error: findErr } = await user.client.rpc("mi_find_user_by_email", { p_email: user.email });
    expect(findErr).not.toBeNull();
    // Spend RPC is restricted to members.
    const other = await createOrg();
    const { data: spend } = await user.client.rpc("mi_org_spend", { p_org: other.id, p_since: "2000-01-01" });
    expect(Number(spend)).toBe(0);
  });

  it("records an audit trail when users adjust scores", async () => {
    const org = await createOrg();
    const opp = await seedOpportunity(org.id);
    const analyst = await createUser(org.id, "analyst");
    await admin().from("mi_opportunity_scores").insert({ org_id: org.id, opportunity_id: opp, criterion_key: "customer_demand", ai_score: 6 });
    const { error } = await analyst.client.from("mi_opportunity_scores").update({ user_score: 8, user_rationale: "Three practices confirmed" }).eq("opportunity_id", opp).eq("criterion_key", "customer_demand");
    expect(error).toBeNull();
    const { data: h } = await admin().from("mi_score_history").select("*").eq("opportunity_id", opp).order("id");
    const userChange = h!.find((x) => x.field === "user_score");
    expect(userChange).toMatchObject({ source: "user", changed_by: analyst.id, reason: "Three practices confirmed" });
    expect(Number(userChange!.new_value)).toBe(8);
  });

  it("bootstraps new organisations with brief default weights", async () => {
    const org = await createOrg();
    const { data } = await admin().from("mi_scoring_criteria").select("key, weight").eq("org_id", org.id);
    const w = Object.fromEntries(data!.map((c) => [c.key, Number(c.weight)]));
    expect(w).toEqual({ customer_demand: 20, competitor_gap: 20, willingness_to_pay: 20, ease_of_delivery: 15, repeatability: 10, market_growth: 10, recurring_revenue: 5 });
  });
});

describe("scheduled intelligence", () => {
  it("enqueues a due schedule once per period (idempotent) and skips paused schedules", async () => {
    const org = await createOrg();
    const { data: s } = await admin().from("mi_schedules").insert({ org_id: org.id, name: "Weekly rankings", cadence: "weekly", task: "recalculate_rankings", paused: false, next_run_at: new Date(Date.now() - 1000).toISOString() }).select("id").single();
    await admin().from("mi_schedules").insert({ org_id: org.id, name: "Paused", cadence: "daily", task: "staleness_check", paused: true, next_run_at: new Date(Date.now() - 1000).toISOString() });
    const now = new Date();
    const first = await enqueueDueSchedules(admin(), now);
    const mine = first.find((r) => r.scheduleId === s!.id);
    expect(mine?.created).toBe(true);
    // Force it due again in the same period: no duplicate job.
    await admin().from("mi_schedules").update({ next_run_at: new Date(Date.now() - 1000).toISOString() }).eq("id", s!.id);
    const second = await enqueueDueSchedules(admin(), now);
    expect(second.find((r) => r.scheduleId === s!.id)?.jobId).toBe(mine!.jobId);
    expect(second.find((r) => r.scheduleId === s!.id)?.created).toBe(false);
    const { count } = await admin().from("mi_research_jobs").select("*", { count: "exact", head: true }).eq("org_id", org.id);
    expect(count).toBe(1);
  });
});

describe("Outreach feedback integration", () => {
  async function token(orgId: string) {
    const t = `fli_${randomBytes(32).toString("base64url")}`;
    await admin().from("mi_integration_tokens").insert({ org_id: orgId, name: "test", token_hash: createHash("sha256").update(t).digest("hex") });
    return t;
  }
  const post = (body: unknown, auth?: string) =>
    outreachFeedback(new NextRequest("http://localhost/api/integrations/outreach/feedback", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", ...(auth ? { authorization: `Bearer ${auth}` } : {}) } }));

  it("rejects missing or invalid tokens", async () => {
    expect((await post({})).status).toBe(401);
    expect((await post({}, "fli_" + "x".repeat(40))).status).toBe(401);
  });

  it("records outcomes as customer-validated evidence, idempotently, scoped to the token's organisation", async () => {
    const org = await createOrg();
    const opp = await seedOpportunity(org.id);
    const other = await createOrg();
    const foreignOpp = await seedOpportunity(other.id);
    const t = await token(org.id);
    const item = { opportunity_id: opp, external_id: "msg-1", outcome: "problem_confirmed", organisation_name: "Acme Accountants", contact_role: "Practice Manager", willingness_to_pay: "strong_interest" };
    const res = await post([item, { ...item, external_id: "msg-2", opportunity_id: foreignOpp }], t);
    const json = (await res.json()) as { results: { external_id: string; status: string }[] };
    expect(json.results).toEqual([{ external_id: "msg-1", status: "recorded" }, { external_id: "msg-2", status: "unknown opportunity" }]);
    const again = (await (await post(item, t)).json()) as { results: { status: string }[] };
    expect(again.results[0].status).toMatch(/duplicate/);
    const { data: interviews } = await admin().from("mi_customer_interviews").select("*").eq("opportunity_id", opp);
    expect(interviews).toHaveLength(1);
    expect(interviews![0]).toMatchObject({ source: "outreach", problem_confirmed: true });
    const { data: links } = await admin().from("mi_opportunity_evidence").select("mi_evidence(evidence_type)").eq("opportunity_id", opp);
    expect(links!.map((l) => (l.mi_evidence as unknown as { evidence_type: string }).evidence_type)).toContain("customer_validated");
    const { data: o } = await admin().from("mi_opportunities").select("evidence_confidence").eq("id", opp).single();
    expect(Number(o!.evidence_confidence)).toBeGreaterThan(0);
  });
});
