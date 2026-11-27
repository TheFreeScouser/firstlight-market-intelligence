import type { Metadata } from "next";
import { requireSession, isAdmin } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { getOrgSettings } from "@/lib/org-data";
import { providerStatuses } from "@/lib/ai/registry";
import { searchProviderStatuses } from "@/lib/sources/web-search";
import { ADAPTER_CATALOGUE } from "@/lib/sources/official";
import { DEFAULT_MODEL_PRICES } from "@/lib/domain/cost";
import { emailConfigured } from "@/lib/jobs/email";
import { startOfUtcDay, startOfUtcMonth } from "@/lib/research/context";
import { Notice, PageHeader } from "@/components/ui/primitives";
import { isoDaysAgo } from "@/lib/utils";
import { SettingsView } from "./view";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const s = await requireSession();
  const { tab } = await searchParams;
  const supabase = await createUserClient();
  const settings = await getOrgSettings(s.org.id);
  const admin = isAdmin(s.role);
  const since30 = isoDaysAgo(30);
  const [{ data: criteria }, { data: usage }, { data: jobs }, members, { data: tokens }, today, month] = await Promise.all([
    supabase.from("mi_scoring_criteria").select("*").eq("org_id", s.org.id).order("sort_order"),
    supabase.from("mi_api_usage").select("provider, model, kind, input_tokens, output_tokens, cost_gbp, cached, created_at").eq("org_id", s.org.id).gte("created_at", since30).order("created_at", { ascending: false }).limit(5000),
    supabase.from("mi_research_jobs").select("id, objective, status, estimated_cost_gbp, actual_cost_gbp, created_at").eq("org_id", s.org.id).order("created_at", { ascending: false }).limit(20),
    admin ? supabase.rpc("mi_org_members", { p_org: s.org.id }) : Promise.resolve({ data: [] }),
    admin ? supabase.from("mi_integration_tokens").select("id, name, created_at, last_used_at, revoked_at").eq("org_id", s.org.id).order("created_at", { ascending: false }) : Promise.resolve({ data: [] }),
    supabase.rpc("mi_org_spend", { p_org: s.org.id, p_since: startOfUtcDay() }),
    supabase.rpc("mi_org_spend", { p_org: s.org.id, p_since: startOfUtcMonth() }),
  ]);
  const byDay = new Map<string, number>();
  const byModel = new Map<string, { calls: number; tokensIn: number; tokensOut: number; gbp: number; cached: number }>();
  for (const u of usage ?? []) {
    const day = u.created_at.slice(5, 10);
    byDay.set(day, (byDay.get(day) ?? 0) + Number(u.cost_gbp));
    const k = `${u.provider}${u.model ? ` · ${u.model}` : ""} (${u.kind})`;
    const cur = byModel.get(k) ?? { calls: 0, tokensIn: 0, tokensOut: 0, gbp: 0, cached: 0 };
    cur.calls++;
    cur.tokensIn += u.input_tokens;
    cur.tokensOut += u.output_tokens;
    cur.gbp += Number(u.cost_gbp);
    if (u.cached) cur.cached++;
    byModel.set(k, cur);
  }
  return (
    <>
      <PageHeader title="Settings" description="Configuration for research, cost controls, scoring, validation, commercial hypotheses, access and integrations. API keys are held only in server environment variables." />
      {!admin ? <Notice tone="info" className="mb-4">You have read-only access to settings. Ask an administrator to change them.</Notice> : null}
      <SettingsView
        initialTab={tab ?? "ai"}
        isAdmin={admin}
        isOwner={s.role === "owner"}
        currentUserId={s.userId}
        settings={settings}
        providers={providerStatuses()}
        searchProviders={searchProviderStatuses()}
        adapters={ADAPTER_CATALOGUE.map((a) => ({ ...a }))}
        defaultPrices={DEFAULT_MODEL_PRICES}
        criteria={(criteria ?? []).map((c) => ({ id: c.id, key: c.key, label: c.label, description: c.description, weight: Number(c.weight), active: c.active, sort_order: c.sort_order }))}
        spend={{ today: Number(today.data ?? 0), month: Number(month.data ?? 0) }}
        spendByDay={[...byDay.entries()].sort().map(([day, gbp]) => ({ day, gbp: Math.round(gbp * 1000) / 1000 }))}
        usageByModel={[...byModel.entries()].map(([k, v]) => ({ key: k, ...v })).sort((a, b) => b.gbp - a.gbp)}
        jobs={jobs ?? []}
        members={(members.data ?? []) as { user_id: string; email: string; display_name: string | null; role: string; joined_at: string; last_sign_in_at: string | null }[]}
        tokens={(tokens ?? []) as { id: string; name: string; created_at: string; last_used_at: string | null; revoked_at: string | null }[]}
        emailReady={emailConfigured()}
        isDemo={s.org.is_demo}
        appUrl={process.env.APP_URL ?? ""}
      />
    </>
  );
}
