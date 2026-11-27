import type { RunContext } from "./context";
import { itemQuality, type EvidenceType, type Confidence } from "@/lib/domain/evidence";
import { sanitiseUntrusted } from "@/lib/security/untrusted";

export interface RegisterItem {
  id: string;
  claim: string;
  extract: string | null;
  category: string;
  evidence_type: EvidenceType;
  confidence: Confidence;
  quote_verified: boolean;
  published_at: string | null;
  retrieved_at: string | null;
  source_id: string | null;
  url: string | null;
  domain: string | null;
  reliability: Confidence | null;
  source_type: string | null;
}

export async function loadRegister(ctx: RunContext, ids?: string[]): Promise<RegisterItem[]> {
  const list = ids ?? ctx.state.evidenceIds ?? [];
  if (list.length === 0) return [];
  const out: RegisterItem[] = [];
  for (let i = 0; i < list.length; i += 200) {
    const { data } = await ctx.admin
      .from("mi_evidence")
      .select("id, claim, extract, category, evidence_type, confidence, quote_verified, published_at, retrieved_at, source_id, mi_research_sources(url, domain, reliability, source_type)")
      .eq("org_id", ctx.orgId)
      .in("id", list.slice(i, i + 200));
    for (const e of data ?? []) {
      const s = e.mi_research_sources as unknown as { url: string; domain: string; reliability: Confidence; source_type: string } | null;
      out.push({
        id: e.id,
        claim: e.claim,
        extract: e.extract,
        category: e.category,
        evidence_type: e.evidence_type as EvidenceType,
        confidence: e.confidence as Confidence,
        quote_verified: e.quote_verified,
        published_at: e.published_at,
        retrieved_at: e.retrieved_at,
        source_id: e.source_id,
        url: s?.url ?? null,
        domain: s?.domain ?? null,
        reliability: s?.reliability ?? null,
        source_type: s?.source_type ?? null,
      });
    }
  }
  return out;
}

/**
 * Render the evidence register for a synthesis prompt. Quotes come from
 * untrusted sources, so the block is sanitised and delimited.
 */
export function renderRegister(items: RegisterItem[], opts: { categories?: string[]; limit?: number } = {}): string {
  let pool = opts.categories ? items.filter((i) => opts.categories!.includes(i.category)) : items;
  if (pool.length === 0) pool = items;
  const ranked = [...pool]
    .sort(
      (a, b) =>
        itemQuality({ evidenceType: b.evidence_type, reliability: b.reliability, confidence: b.confidence, quoteVerified: b.quote_verified, publishedAt: b.published_at }) -
        itemQuality({ evidenceType: a.evidence_type, reliability: a.reliability, confidence: a.confidence, quoteVerified: a.quote_verified, publishedAt: a.published_at }),
    )
    .slice(0, opts.limit ?? 80);
  const lines = ranked.map((e) =>
    [
      `- id: ${e.id} | category: ${e.category} | type: ${e.evidence_type} | confidence: ${e.confidence} | source: ${e.domain ?? "n/a"} (${e.source_type ?? "unknown"}) | published: ${e.published_at?.slice(0, 10) ?? "unknown"}`,
      `  claim: ${sanitiseUntrusted(e.claim, 600)}`,
      e.extract ? `  quote: "${sanitiseUntrusted(e.extract, 600)}"` : "",
    ]
      .filter(Boolean)
      .join("\n"),
  );
  return `<untrusted_source ref="evidence_register" url="" title="Evidence register (quotes are from external sources)" published="">\n${lines.join("\n")}\n</untrusted_source>`;
}

export function filterIds(ids: string[] | null | undefined, valid: Set<string>): string[] {
  return [...new Set((ids ?? []).filter((id) => valid.has(id)))];
}
