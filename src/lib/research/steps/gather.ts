/**
 * Evidence gathering: plan → discover → fetch → extract.
 */
import { toJson } from "@/lib/json";
import { createHash } from "node:crypto";
import type { Json } from "@/lib/supabase/database.types";
import { DEPTH_PROFILES, type ResearchDepth } from "@/lib/domain/cost";
import { domainOf, verifyQuote } from "@/lib/domain/evidence";
import { scanForInjection, wrapUntrusted } from "@/lib/security/untrusted";
import { fetchPublicPage } from "@/lib/sources/fetcher";
import {
  companiesHouseConfigured,
  companiesHouseSicCount,
  searchContractsFinder,
  searchFindATender,
  searchGovUk,
} from "@/lib/sources/official";
import { isAuthoritative, type DiscoveredSource, type SourceType } from "@/lib/sources/types";
import { resolveSearchProvider } from "@/lib/sources/web-search";
import { ExtractionSchema, PlanSchema, type ResearchPlan } from "../schemas";
import { modeContext, SYSTEM } from "../prompts";
import { FatalStepError, type RunContext } from "../context";

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export function normaliseUrl(raw: string): string {
  try {
    const u = new URL(raw);
    u.hash = "";
    for (const p of [...u.searchParams.keys()]) if (/^(utm_|gclid|fbclid|mc_)/i.test(p)) u.searchParams.delete(p);
    u.hostname = u.hostname.toLowerCase();
    return u.toString().replace(/\/$/, "");
  } catch {
    return raw;
  }
}

function depthOf(ctx: RunContext): ResearchDepth {
  return ctx.job.depth as ResearchDepth;
}

async function marketDescriptor(ctx: RunContext): Promise<string> {
  if (!ctx.job.market_id) return "";
  const { data } = await ctx.admin
    .from("mi_markets")
    .select("name, geography, business_model, customer_segment, problem_focus, description")
    .eq("id", ctx.job.market_id)
    .eq("org_id", ctx.orgId)
    .single();
  if (!data) return "";
  return [
    `Market: ${data.name}`,
    `Geography: ${data.geography}`,
    data.business_model ? `Business model: ${data.business_model}` : "",
    data.customer_segment ? `Customer segment: ${data.customer_segment}` : "",
    data.problem_focus ? `Problem focus: ${data.problem_focus}` : "",
    data.description ? `Notes: ${data.description}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function jobBrief(ctx: RunContext, market: string): string {
  const filters = ctx.job.filters as Record<string, unknown>;
  const filterLines = Object.entries(filters ?? {})
    .filter(([, v]) => v !== null && v !== "" && v !== undefined)
    .map(([k, v]) => `- ${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
    .join("\n");
  return [
    `Objective: ${ctx.job.objective}`,
    market,
    modeContext(ctx.job.mode, ctx.settings.commercial.businessContext),
    filterLines ? `Constraints and filters:\n${filterLines}` : "",
    `Research depth: ${DEPTH_PROFILES[depthOf(ctx)].label}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

// ---------------------------------------------------------------------------
export async function stepPlan(ctx: RunContext) {
  const profile = DEPTH_PROFILES[depthOf(ctx)];
  const plan = await ctx.callAgent({
    agent: "Market Scout",
    step: "plan",
    tier: "synthesis",
    schema: PlanSchema,
    schemaName: "research_plan",
    system: SYSTEM.marketScout,
    user: `${jobBrief(ctx, await marketDescriptor(ctx))}\n\nProduce up to ${profile.searchQueries} search queries, up to 4 official keyword phrases and relevant UK SIC codes.`,
    maxTokens: 6000,
  });
  plan.queries = plan.queries.slice(0, profile.searchQueries);
  plan.official_keywords = plan.official_keywords.slice(0, 4);
  ctx.state.plan = plan;
  await ctx.log("info", `Research plan created with ${plan.queries.length} queries.`, { hypotheses: plan.hypotheses });
}

// ---------------------------------------------------------------------------
async function cachedSearch(ctx: RunContext, providerId: string, query: string, run: () => Promise<DiscoveredSource[]>, costGbp: number) {
  const queryHash = sha256(`${providerId}:${query.toLowerCase().trim()}`);
  const now = new Date();
  const { data: cached } = await ctx.admin
    .from("mi_search_cache")
    .select("results, expires_at")
    .eq("org_id", ctx.orgId)
    .eq("provider", providerId)
    .eq("query_hash", queryHash)
    .maybeSingle();
  if (cached && new Date(cached.expires_at) > now) {
    await ctx.recordUsage({ provider: providerId, kind: providerId === "web" ? "search" : "data_api", operation: `search:${providerId}`, costGbp: 0, cached: true });
    return cached.results as unknown as DiscoveredSource[];
  }
  const results = await run();
  await ctx.recordUsage({ provider: providerId, kind: costGbp > 0 ? "search" : "data_api", operation: `search:${providerId}`, costGbp });
  const expires = new Date(now.getTime() + ctx.settings.search.cacheHours * 3600_000).toISOString();
  await ctx.admin.from("mi_search_cache").upsert(
    { org_id: ctx.orgId, provider: providerId, query_hash: queryHash, query, results: toJson(results), expires_at: expires, created_at: now.toISOString() },
    { onConflict: "org_id,provider,query_hash" },
  );
  return results;
}

const TYPE_PRIORITY: Partial<Record<SourceType, number>> = {
  official_statistics: 0, regulator: 0, government: 1, procurement: 1, company_registry: 1,
  industry_association: 2, trade_publication: 2, news: 3, review_platform: 3, job_advert: 3, forum: 4, other: 4,
};

export async function stepDiscover(ctx: RunContext) {
  const plan = ctx.state.plan as ResearchPlan;
  const profile = DEPTH_PROFILES[depthOf(ctx)];
  const s = ctx.settings.search;
  const found: (DiscoveredSource & { query: string; rank: number })[] = [];
  const errors: string[] = [];

  const web = resolveSearchProvider(s.provider);
  if (web) {
    for (const q of plan.queries) {
      try {
        const r = await cachedSearch(ctx, web.id, q.query, () => web.search(q.query, { maxResults: profile.resultsPerQuery }), web.costPerQueryGbp);
        r.forEach((x, i) => found.push({ ...x, query: q.query, rank: i }));
      } catch (err) {
        errors.push(`${web.id}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  } else {
    ctx.state.warnings!.push("No web search provider configured: research used official UK data sources only. Add TAVILY_API_KEY, BRAVE_SEARCH_API_KEY or SERPER_API_KEY for broader coverage.");
  }

  const keywords = plan.official_keywords.length > 0 ? plan.official_keywords : [ctx.job.objective.slice(0, 80)];
  if (s.provider !== "test") {
    for (const kw of keywords) {
      if (s.useGovUk) {
        try {
          const r = await cachedSearch(ctx, "govuk", kw, () => searchGovUk(kw, 6), 0);
          r.forEach((x, i) => found.push({ ...x, query: kw, rank: i }));
        } catch (err) {
          errors.push(`GOV.UK: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      if (s.useContractsFinder) {
        try {
          const r = await cachedSearch(ctx, "contracts_finder", kw, () => searchContractsFinder(kw, 5), 0);
          r.forEach((x, i) => found.push({ ...x, query: kw, rank: i }));
        } catch (err) {
          errors.push(`Contracts Finder: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    }
    if (s.useFindATender) {
      try {
        const r = await cachedSearch(ctx, "find_a_tender", keywords.join("|"), () => searchFindATender(keywords), 0);
        r.forEach((x, i) => found.push({ ...x, query: keywords.join(", "), rank: i }));
      } catch (err) {
        errors.push(`Find a Tender: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    if (s.useCompaniesHouse && companiesHouseConfigured() && plan.sic_codes.length > 0) {
      try {
        const r = await cachedSearch(ctx, "companies_house", plan.sic_codes.join(","), async () => {
          const one = await companiesHouseSicCount(plan.sic_codes);
          return one ? [one] : [];
        }, 0);
        r.forEach((x, i) => found.push({ ...x, query: `SIC ${plan.sic_codes.join(",")}`, rank: i }));
      } catch (err) {
        errors.push(`Companies House: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  if (errors.length > 0) {
    await ctx.log("warn", `${errors.length} source adapter call(s) failed.`, { errors: errors.slice(0, 20) });
    ctx.state.warnings!.push(...errors.slice(0, 5).map((e) => `Source unavailable — ${e}`));
  }

  // Deduplicate by normalised URL and persist.
  const seen = new Set<string>();
  const unique = found.filter((f) => {
    const n = normaliseUrl(f.url);
    if (seen.has(n) || !/^https?:\/\//.test(n)) return false;
    seen.add(n);
    return true;
  });
  unique.sort((a, b) => (TYPE_PRIORITY[a.sourceType] ?? 4) - (TYPE_PRIORITY[b.sourceType] ?? 4) || a.rank - b.rank);

  const sourceIds: string[] = [];
  for (const f of unique) {
    const url = normaliseUrl(f.url);
    const urlHash = sha256(url);
    const domain = domainOf(url) ?? "unknown";
    const hasContent = Boolean(f.contentText);
    const { data: existing } = await ctx.admin
      .from("mi_research_sources")
      .select("id")
      .eq("org_id", ctx.orgId)
      .eq("url_hash", urlHash)
      .maybeSingle();
    let id = existing?.id;
    if (!id) {
      const injection = f.contentText ? scanForInjection(f.contentText).suspected : false;
      const { data: inserted, error } = await ctx.admin
        .from("mi_research_sources")
        .insert({
          org_id: ctx.orgId,
          url,
          url_hash: urlHash,
          domain,
          title: f.title,
          publisher: f.publisher ?? null,
          source_type: f.sourceType,
          adapter: f.adapter,
          published_at: f.publishedAt,
          snippet: f.snippet,
          content_text: f.contentText ?? null,
          content_hash: f.contentText ? sha256(f.contentText) : null,
          fetch_status: hasContent ? "fetched" : "discovered",
          retrieved_at: hasContent ? new Date().toISOString() : null,
          reliability: f.reliability ?? "medium",
          injection_suspected: injection,
        })
        .select("id")
        .single();
      if (error || !inserted) continue;
      id = inserted.id;
    }
    sourceIds.push(id);
    await ctx.admin
      .from("mi_job_sources")
      .upsert({ job_id: ctx.job.id, source_id: id, org_id: ctx.orgId, query: f.query, rank: f.rank }, { onConflict: "job_id,source_id" });
  }

  if (sourceIds.length === 0) {
    throw new FatalStepError(
      "No sources were found. Configure a web search provider (Tavily, Brave or Serper) and check that official data sources are reachable. No findings were generated.",
    );
  }
  ctx.state.sourceIds = sourceIds;
  ctx.state.stats!.sourcesDiscovered = sourceIds.length;
  await ctx.log("info", `Discovered ${sourceIds.length} unique sources.`, { adapters: [...new Set(unique.map((u) => u.adapter))] });
}

// ---------------------------------------------------------------------------
export async function stepFetch(ctx: RunContext, deadline: number) {
  const profile = DEPTH_PROFILES[depthOf(ctx)];
  const ids = (ctx.state.sourceIds ?? []).slice(0, profile.sourcesToFetch);
  let cursor = ctx.state.fetchCursor ?? 0;
  for (; cursor < ids.length; cursor++) {
    if (Date.now() > deadline) {
      ctx.state.fetchCursor = cursor;
      return "yield" as const;
    }
    const { data: src } = await ctx.admin
      .from("mi_research_sources")
      .select("id, url, fetch_status, snippet, content_text, title, published_at")
      .eq("id", ids[cursor])
      .single();
    if (!src || src.fetch_status !== "discovered") continue;
    if (/\.test(\/|$)/.test(new URL(src.url).hostname + "/")) {
      await ctx.admin.from("mi_research_sources").update({ fetch_status: "skipped" }).eq("id", src.id);
      continue;
    }
    const outcome = await fetchPublicPage(src.url);
    await ctx.recordUsage({ provider: "web", kind: "fetch", operation: "fetch_page", costGbp: 0 });
    if (outcome.status === "fetched") {
      const text = outcome.page.text;
      const contentHash = sha256(text);
      const { data: dup } = await ctx.admin
        .from("mi_research_sources")
        .select("id")
        .eq("org_id", ctx.orgId)
        .eq("content_hash", contentHash)
        .neq("id", src.id)
        .limit(1);
      await ctx.admin
        .from("mi_research_sources")
        .update({
          fetch_status: dup && dup.length > 0 ? "skipped" : "fetched",
          content_text: text,
          content_hash: contentHash,
          title: src.title ?? outcome.page.title,
          publisher: outcome.page.publisher,
          published_at: src.published_at ?? outcome.page.publishedAt,
          retrieved_at: new Date().toISOString(),
          injection_suspected: scanForInjection(text).suspected,
        })
        .eq("id", src.id);
    } else if (outcome.status === "blocked_by_robots") {
      await ctx.admin.from("mi_research_sources").update({ fetch_status: "blocked_by_robots" }).eq("id", src.id);
    } else {
      // Fall back to the search snippet (still verifiable against what we stored).
      await ctx.admin
        .from("mi_research_sources")
        .update({ fetch_status: src.snippet ? "snippet_only" : "failed", retrieved_at: new Date().toISOString() })
        .eq("id", src.id);
    }
  }
  ctx.state.fetchCursor = cursor;
  const { count } = await ctx.admin
    .from("mi_research_sources")
    .select("id", { count: "exact", head: true })
    .in("id", ids)
    .eq("fetch_status", "fetched");
  ctx.state.stats!.sourcesFetched = count ?? 0;
  await ctx.log("info", `Fetched ${count ?? 0} of ${ids.length} prioritised sources.`);
  return "done" as const;
}

// ---------------------------------------------------------------------------
const EXTRACT_BATCH = 4;

export async function stepExtract(ctx: RunContext, deadline: number) {
  const profile = DEPTH_PROFILES[depthOf(ctx)];
  const ids = (ctx.state.sourceIds ?? []).slice(0, profile.sourcesToFetch + 6);
  const { data: rows } = await ctx.admin
    .from("mi_research_sources")
    .select("id, url, domain, title, published_at, retrieved_at, content_text, snippet, content_hash, fetch_status, source_type, reliability, injection_suspected")
    .in("id", ids);
  const usable = (rows ?? [])
    .filter((r) => (r.fetch_status === "fetched" && r.content_text) || (r.fetch_status === "snippet_only" && r.snippet))
    .sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));

  ctx.state.evidenceIds ??= [];
  ctx.state.companyMentions ??= [];
  const brief = `Objective: ${ctx.job.objective}`;

  let cursor = ctx.state.extractCursor ?? 0;
  for (; cursor < usable.length; cursor += EXTRACT_BATCH) {
    if (Date.now() > deadline) {
      ctx.state.extractCursor = cursor;
      return "yield" as const;
    }
    const batch = usable.slice(cursor, cursor + EXTRACT_BATCH);
    // Cache: reuse evidence already extracted from identical content in this organisation.
    const fresh: typeof batch = [];
    for (const src of batch) {
      if (src.content_hash) {
        const { data: prior } = await ctx.admin
          .from("mi_evidence")
          .select("id, source_id, mi_research_sources!inner(content_hash)")
          .eq("org_id", ctx.orgId)
          .eq("mi_research_sources.content_hash", src.content_hash)
          .limit(50);
        if (prior && prior.length > 0) {
          ctx.state.evidenceIds.push(...prior.map((p) => p.id));
          ctx.state.stats!.evidenceReused = (ctx.state.stats!.evidenceReused ?? 0) + prior.length;
          continue;
        }
      }
      fresh.push(src);
    }
    if (fresh.length === 0) continue;

    const refs = new Map<string, (typeof fresh)[number]>();
    const docs = fresh
      .map((src, i) => {
        const ref = `S${cursor + i + 1}`;
        refs.set(ref, src);
        const text = src.fetch_status === "fetched" ? src.content_text! : src.snippet!;
        return wrapUntrusted({ ref, url: src.url, title: src.title, publishedAt: src.published_at, text }, 12_000);
      })
      .join("\n\n");

    const out = await ctx.callAgent({
      agent: "Evidence Extractor",
      step: "extract",
      tier: "extraction",
      schema: ExtractionSchema,
      schemaName: "evidence_extraction",
      system: SYSTEM.extractor,
      user: `${brief}\n\nExtract up to 8 relevant evidence items per source.\n\n${docs}`,
      maxTokens: 8000,
    });

    let accepted = 0;
    let rejected = 0;
    for (const note of out.source_notes) {
      const src = refs.get(note.source_ref);
      if (!src) continue;
      const patch: { published_at?: string; injection_suspected?: boolean } = {};
      if (!src.published_at && note.publication_date && !Number.isNaN(Date.parse(note.publication_date))) {
        patch.published_at = new Date(note.publication_date).toISOString();
        src.published_at = patch.published_at;
      }
      if (note.contains_instructions_to_ai && !src.injection_suspected) patch.injection_suspected = true;
      if (Object.keys(patch).length > 0) await ctx.admin.from("mi_research_sources").update(patch).eq("id", src.id);
    }

    for (const item of out.items) {
      const src = refs.get(item.source_ref);
      if (!src) {
        rejected++;
        continue;
      }
      const text = src.fetch_status === "fetched" ? src.content_text : src.snippet;
      if (!verifyQuote(item.quote, text)) {
        rejected++;
        continue;
      }
      const authoritative = isAuthoritative(src.source_type as SourceType);
      const evidenceType =
        item.kind === "statistic_or_official_statement" && authoritative ? "verified_fact" : "reported_claim";
      const confidence = item.kind === "opinion_or_marketing" ? "low" : src.injection_suspected ? "low" : item.confidence;
      const { data: ev } = await ctx.admin
        .from("mi_evidence")
        .insert({
          org_id: ctx.orgId,
          source_id: src.id,
          job_id: ctx.job.id,
          market_id: ctx.job.market_id,
          claim: item.claim.slice(0, 2000),
          extract: item.quote.slice(0, 2000),
          quote_verified: true,
          evidence_type: evidenceType,
          category: item.category,
          confidence,
          published_at: src.published_at,
          retrieved_at: src.retrieved_at ?? new Date().toISOString(),
          extracted_by: "Evidence Extractor",
        })
        .select("id")
        .single();
      if (!ev) continue;
      accepted++;
      ctx.state.evidenceIds.push(ev.id);
      for (const c of item.companies_mentioned.slice(0, 5)) ctx.state.companyMentions.push({ name: c.name, website: c.website, evidenceId: ev.id });
    }
    ctx.state.stats!.evidenceAccepted = (ctx.state.stats!.evidenceAccepted ?? 0) + accepted;
    ctx.state.stats!.evidenceRejected = (ctx.state.stats!.evidenceRejected ?? 0) + rejected;
    await ctx.log("info", `Extracted ${accepted} verified evidence item(s); rejected ${rejected} unverifiable item(s).`);
    ctx.state.extractCursor = cursor + EXTRACT_BATCH;
    await ctx.saveState();
  }
  ctx.state.extractCursor = cursor;
  ctx.state.evidenceIds = [...new Set(ctx.state.evidenceIds)];
  if (ctx.state.evidenceIds.length === 0) {
    throw new FatalStepError(
      "No verifiable evidence could be extracted from the retrieved sources. The job stopped rather than generate unsupported findings.",
    );
  }
  return "done" as const;
}
