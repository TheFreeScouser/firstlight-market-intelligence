"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireWriter } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { attempt } from "@/lib/action-result";
import { toJson } from "@/lib/json";
import { DEFAULT_INPUTS, validateInputs, type FinancialInputs } from "@/lib/domain/financial";

export async function saveScenario(name: string, inputs: FinancialInputs, notes: string, opportunityId?: string | null) {
  return attempt(async () => {
    const s = await requireWriter();
    const clean = Object.fromEntries(Object.keys(DEFAULT_INPUTS).map((k) => [k, Number((inputs as unknown as Record<string, unknown>)[k])])) as unknown as FinancialInputs;
    const errors = validateInputs(clean);
    if (errors.length) throw new Error(errors[0]);
    const supabase = await createUserClient();
    const { error } = await supabase.from("mi_financial_scenarios").insert({
      org_id: s.org.id,
      name: z.string().trim().min(2).max(200).parse(name),
      inputs: toJson(clean),
      notes: z.string().max(2000).parse(notes),
      opportunity_id: opportunityId ? z.uuid().parse(opportunityId) : null,
      created_by: s.userId,
    });
    if (error) throw new Error(error.message);
    revalidatePath("/financial");
  });
}

export async function deleteScenario(id: string) {
  return attempt(async () => {
    const s = await requireWriter();
    const supabase = await createUserClient();
    await supabase.from("mi_financial_scenarios").delete().eq("id", z.uuid().parse(id)).eq("org_id", s.org.id);
    revalidatePath("/financial");
  });
}
