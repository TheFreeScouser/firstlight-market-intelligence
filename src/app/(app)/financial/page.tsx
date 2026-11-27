import type { Metadata } from "next";
import { requireSession, canWrite } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { getOrgSettings } from "@/lib/org-data";
import { DEFAULT_INPUTS, type FinancialInputs } from "@/lib/domain/financial";
import { PageHeader } from "@/components/ui/primitives";
import { FinancialModeller } from "./modeller";

export const metadata: Metadata = { title: "Financial Modelling" };

export default async function FinancialPage() {
  const s = await requireSession();
  const supabase = await createUserClient();
  const settings = await getOrgSettings(s.org.id);
  const { data: saved } = await supabase.from("mi_financial_scenarios").select("id, name, inputs, notes, created_at").eq("org_id", s.org.id).order("created_at", { ascending: false });
  const c = settings.commercial;
  const base: FinancialInputs = { ...DEFAULT_INPUTS, auditPrice: c.auditPrice, averageBuildPrice: c.currentBuildPrice, monthlyRetainer: c.currentRetainer, clientsPerYear: c.currentClientsPerYear };
  return (
    <>
      <PageHeader
        title="Financial Modelling"
        description="Interactive unit economics. Revenue is never shown as profit; in-year collected recurring revenue is reported separately from year-end annualised recurring revenue. All inputs are hypotheses until validated."
      />
      <FinancialModeller
        base={base}
        current={{ label: "Current FirstLight model", averageBuildPrice: c.currentBuildPrice, monthlyRetainer: c.currentRetainer, clientsPerYear: c.currentClientsPerYear, auditPrice: c.auditPrice }}
        target={{ label: "Target productised model", averageBuildPrice: c.targetBuildPrice, monthlyRetainer: c.targetRetainer, clientsPerYear: c.targetClientsPerYear, auditPrice: c.auditPrice }}
        saved={(saved ?? []).map((x) => ({ id: x.id, name: x.name, inputs: x.inputs as unknown as FinancialInputs, notes: x.notes, created_at: x.created_at }))}
        canWrite={canWrite(s.role)}
      />
    </>
  );
}
