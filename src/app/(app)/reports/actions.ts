"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { rateLimit, requireWriter } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { buildReport } from "@/lib/reports/build";
import { attempt } from "@/lib/action-result";

const Input = z.object({
  type: z.enum(["executive_briefing", "industry_analysis", "competitor_landscape", "demand_supply_gap", "opportunity_assessment", "productisation_proposal", "commercial_validation", "weekly_briefing"]),
  marketId: z.uuid().nullish(),
  opportunityId: z.uuid().nullish(),
  blueprintId: z.uuid().nullish(),
});

export async function generateReport(input: z.input<typeof Input>) {
  return attempt(async () => {
    const s = await requireWriter();
    const v = Input.parse(input);
    await rateLimit(`report:${s.userId}`, 30, 3600);
    const supabase = await createUserClient();
    // RLS restricts reads/writes to the caller's organisation.
    const r = await buildReport(supabase, s.org.id, { ...v, userId: s.userId });
    revalidatePath("/reports");
    return r.id;
  });
}

export async function deleteReport(id: string) {
  return attempt(async () => {
    const s = await requireWriter();
    const supabase = await createUserClient();
    await supabase.from("mi_research_reports").delete().eq("id", z.uuid().parse(id)).eq("org_id", s.org.id);
    revalidatePath("/reports");
  });
}
