import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { OutreachFeedbackSchema } from "@/lib/integrations/outreach";
import { rescoreOpportunity } from "@/lib/opportunities/rescore";
import { loadOrgSettings } from "@/lib/jobs/queue";
import { toJson } from "@/lib/json";

/**
 * Receives customer conversation outcomes from FirstLight Outreach.
 * Auth: "Authorization: Bearer <integration token>" (created in Settings →
 * Integrations; only its SHA-256 hash is stored). Idempotent on external_id.
 */
export async function POST(request: NextRequest) {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (token.length < 32) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const hash = createHash("sha256").update(token).digest("hex");
  const admin = createAdminClient();
  const { data: tok } = await admin.from("mi_integration_tokens").select("id, org_id, token_hash, scopes, revoked_at").eq("token_hash", hash).maybeSingle();
  if (!tok || tok.revoked_at || !timingSafeEqual(Buffer.from(tok.token_hash), Buffer.from(hash)) || !tok.scopes.includes("outreach:feedback")) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }
  const { data: allowed } = await admin.rpc("mi_rate_limit", { p_bucket: `outreach:${tok.id}`, p_limit: 120, p_window_seconds: 60 });
  if (allowed === false) return NextResponse.json({ error: "Rate limited" }, { status: 429 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const items = Array.isArray(body) ? body : [body];
  if (items.length > 100) return NextResponse.json({ error: "Maximum 100 items per request" }, { status: 400 });
  const results: { external_id: string; status: string }[] = [];
  const touched = new Set<string>();
  for (const raw of items) {
    const parsed = OutreachFeedbackSchema.safeParse(raw);
    if (!parsed.success) {
      results.push({ external_id: String((raw as { external_id?: string })?.external_id ?? "?"), status: `invalid: ${parsed.error.issues[0]?.message}` });
      continue;
    }
    const f = parsed.data;
    const { data: opp } = await admin.from("mi_opportunities").select("id").eq("id", f.opportunity_id).eq("org_id", tok.org_id).maybeSingle();
    if (!opp) {
      results.push({ external_id: f.external_id, status: "unknown opportunity" });
      continue;
    }
    const { error: dup } = await admin.from("mi_outreach_feedback").insert({ org_id: tok.org_id, opportunity_id: f.opportunity_id, external_id: f.external_id, outcome: f.outcome, payload: toJson(f) });
    if (dup) {
      results.push({ external_id: f.external_id, status: dup.code === "23505" ? "duplicate (ignored)" : "error" });
      continue;
    }
    if (f.outcome !== "no_response") {
      const confirmed = f.problem_confirmed ?? (f.outcome === "problem_confirmed" ? true : f.outcome === "problem_denied" ? false : null);
      await admin.from("mi_customer_interviews").insert({
        org_id: tok.org_id,
        opportunity_id: f.opportunity_id,
        interview_date: (f.occurred_at ?? new Date().toISOString()).slice(0, 10),
        organisation_name: f.organisation_name,
        interviewee_role: f.contact_role ?? null,
        problem_confirmed: confirmed,
        willingness_to_pay: f.willingness_to_pay ?? (f.outcome === "won" ? "committed" : "unknown"),
        current_spend_gbp: f.current_spend_gbp ?? null,
        notes: `[Outreach: ${f.outcome}] ${f.notes ?? ""}`.trim(),
        source: "outreach",
      });
      if (confirmed !== null) {
        // Customer-validated evidence (no personal data in the claim).
        const { data: ev } = await admin
          .from("mi_evidence")
          .insert({
            org_id: tok.org_id,
            claim: `A ${f.contact_role ?? "contact"} at a target organisation ${confirmed ? "confirmed" : "did not confirm"} the problem during outreach (${f.outcome.replace(/_/g, " ")}).`,
            evidence_type: "customer_validated",
            category: "customer_pain",
            confidence: "high",
            quote_verified: false,
            retrieved_at: new Date().toISOString(),
            extracted_by: "FirstLight Outreach",
          })
          .select("id")
          .single();
        if (ev) await admin.from("mi_opportunity_evidence").insert({ opportunity_id: f.opportunity_id, evidence_id: ev.id, org_id: tok.org_id, role: confirmed ? "demand" : "contradicts" });
      }
    }
    if (f.outcome === "won") {
      await admin.from("mi_commercial_proposals").insert({ org_id: tok.org_id, opportunity_id: f.opportunity_id, customer_name: f.organisation_name, status: "accepted", notes: "Recorded from Outreach" });
    }
    touched.add(f.opportunity_id);
    results.push({ external_id: f.external_id, status: "recorded" });
  }
  const settings = await loadOrgSettings(admin, tok.org_id);
  for (const id of touched) await rescoreOpportunity(admin, tok.org_id, id, settings.scoring);
  await admin.from("mi_integration_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", tok.id);
  return NextResponse.json({ results });
}
