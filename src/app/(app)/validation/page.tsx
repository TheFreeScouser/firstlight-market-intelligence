import Link from "next/link";
import type { Metadata } from "next";
import { requireSession } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { getOrgSettings } from "@/lib/org-data";
import { STAGE_LABELS, VALIDATION_STAGES, evaluateGates, type ValidationStage } from "@/lib/domain/validation";
import { PageHeader } from "@/components/ui/primitives";
import { ScoreValue } from "@/components/common/badges";

export const metadata: Metadata = { title: "Customer Validation" };

export default async function ValidationBoard() {
  const s = await requireSession();
  const supabase = await createUserClient();
  const settings = await getOrgSettings(s.org.id);
  const [{ data: opps }, { data: interviews }, { data: proposals }, { data: pilots }] = await Promise.all([
    supabase.from("mi_opportunities").select("id, name, validation_stage, ai_score, user_score, score_coverage").eq("org_id", s.org.id).eq("archived", false),
    supabase.from("mi_customer_interviews").select("opportunity_id, organisation_name, is_relevant, problem_confirmed, willingness_to_pay").eq("org_id", s.org.id),
    supabase.from("mi_commercial_proposals").select("opportunity_id, customer_name, status, letter_of_intent, deposit_gbp").eq("org_id", s.org.id),
    supabase.from("mi_paid_pilots").select("opportunity_id, customer_name, fee_gbp, delivery_cost_gbp, status, outcome").eq("org_id", s.org.id),
  ]);
  const gatesFor = (id: string) =>
    evaluateGates(
      settings.validation_gates,
      (interviews ?? []).filter((i) => i.opportunity_id === id) as never,
      (proposals ?? []).filter((p) => p.opportunity_id === id).map((p) => ({ ...p, deposit_gbp: p.deposit_gbp === null ? null : Number(p.deposit_gbp) })) as never,
      (pilots ?? []).filter((p) => p.opportunity_id === id).map((p) => ({ ...p, fee_gbp: Number(p.fee_gbp), delivery_cost_gbp: p.delivery_cost_gbp === null ? null : Number(p.delivery_cost_gbp) })) as never,
    );
  const stages: ValidationStage[] = [...VALIDATION_STAGES, "rejected"];
  return (
    <>
      <PageHeader
        title="Customer Validation"
        description="Discovered → Researched → Shortlisted → Customer Discovery → Commercial Proposal → Paid Pilot → Validated → Productised → Scaling. Gates are configurable hypotheses; a high score alone never validates an opportunity."
      />
      <div className="flex gap-3 overflow-x-auto pb-3">
        {stages.map((st) => {
          const items = (opps ?? []).filter((o) => o.validation_stage === st);
          return (
            <div key={st} className="flex w-60 shrink-0 flex-col rounded-lg border border-border bg-surface-2/40">
              <div className="flex items-center justify-between border-b border-border px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted">
                {STAGE_LABELS[st]}<span className="tabular">{items.length}</span>
              </div>
              <div className="flex flex-col gap-2 p-2">
                {items.map((o) => {
                  const g = gatesFor(o.id);
                  const passed = g.gates.filter((x) => x.passed).length;
                  return (
                    <Link key={o.id} href={`/validation/${o.id}`} className="rounded-md border border-border bg-surface p-2.5 text-sm hover:border-accent">
                      <div className="line-clamp-3">{o.name}</div>
                      <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted">
                        <ScoreValue score={o.user_score ?? o.ai_score} coverage={o.score_coverage} />
                        <span className={passed === g.gates.length ? "text-positive" : ""}>Gates {passed}/{g.gates.length}</span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
