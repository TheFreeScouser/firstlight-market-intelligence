import "server-only";
import { cache } from "react";
import { createUserClient } from "@/lib/supabase/server";
import { parseSettings, type OrgSettings } from "@/lib/settings";
import { getAiProvider } from "@/lib/ai/registry";
import { resolveSearchProvider } from "@/lib/sources/web-search";
import { estimateJobCost } from "@/lib/jobs/queue";

export const getOrgSettings = cache(async (orgId: string): Promise<OrgSettings> => {
  const supabase = await createUserClient();
  const { data } = await supabase.from("mi_settings").select("*").eq("org_id", orgId).maybeSingle();
  return parseSettings(data as never);
});

export function providerReady(settings: OrgSettings): boolean {
  try {
    getAiProvider(settings.ai.provider);
    return true;
  } catch {
    return false;
  }
}

export function searchReady(settings: OrgSettings): boolean {
  return resolveSearchProvider(settings.search.provider) !== null;
}

export function depthEstimates(settings: OrgSettings) {
  return {
    quick: estimateJobCost("market_research", "quick", settings),
    standard: estimateJobCost("market_research", "standard", settings),
    deep: estimateJobCost("market_research", "deep", settings),
  };
}
