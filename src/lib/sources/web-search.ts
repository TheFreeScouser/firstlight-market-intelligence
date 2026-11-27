/**
 * Licensed web search providers. All are official, paid/permitted APIs;
 * no scraping of search engine result pages.
 */
import { domainOf } from "@/lib/domain/evidence";
import { testProvidersEnabled } from "@/lib/ai/providers/test";
import { classifyDomain, SourceError, type DiscoveredSource, type SearchOptions, type WebSearchProvider } from "./types";

function toSource(adapter: string, url: string, title: string | null, snippet: string | null, publishedAt: string | null): DiscoveredSource {
  const host = domainOf(url) ?? "";
  const { sourceType, reliability } = classifyDomain(host);
  return { url, title, snippet, publishedAt, adapter, sourceType, reliability };
}

async function jsonOrThrow(res: Response, provider: string): Promise<unknown> {
  if (!res.ok) {
    const retryable = res.status === 429 || res.status >= 500;
    throw new SourceError(`${provider} search failed (HTTP ${res.status})`, retryable);
  }
  return res.json();
}

export class TavilySearch implements WebSearchProvider {
  readonly id = "tavily";
  readonly costPerQueryGbp = 0.007;
  isConfigured() {
    return Boolean(process.env.TAVILY_API_KEY);
  }
  async search(query: string, opts: SearchOptions): Promise<DiscoveredSource[]> {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      signal: opts.signal,
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.TAVILY_API_KEY}` },
      body: JSON.stringify({ query, max_results: opts.maxResults, search_depth: "basic", country: "united kingdom" }),
    });
    const json = (await jsonOrThrow(res, "Tavily")) as { results?: { url: string; title?: string; content?: string; published_date?: string }[] };
    return (json.results ?? []).map((r) => toSource("tavily", r.url, r.title ?? null, r.content ?? null, r.published_date ?? null));
  }
}

export class BraveSearch implements WebSearchProvider {
  readonly id = "brave";
  readonly costPerQueryGbp = 0.004;
  isConfigured() {
    return Boolean(process.env.BRAVE_SEARCH_API_KEY);
  }
  async search(query: string, opts: SearchOptions): Promise<DiscoveredSource[]> {
    const params = new URLSearchParams({ q: query, count: String(Math.min(20, opts.maxResults)), country: "GB", search_lang: "en" });
    const res = await fetch(`https://api.search.brave.com/res/v1/web/search?${params}`, {
      signal: opts.signal,
      headers: { accept: "application/json", "x-subscription-token": process.env.BRAVE_SEARCH_API_KEY ?? "" },
    });
    const json = (await jsonOrThrow(res, "Brave")) as { web?: { results?: { url: string; title?: string; description?: string; page_age?: string }[] } };
    return (json.web?.results ?? []).map((r) =>
      toSource("brave", r.url, r.title ?? null, r.description?.replace(/<[^>]+>/g, "") ?? null, r.page_age ?? null),
    );
  }
}

export class SerperSearch implements WebSearchProvider {
  readonly id = "serper";
  readonly costPerQueryGbp = 0.001;
  isConfigured() {
    return Boolean(process.env.SERPER_API_KEY);
  }
  async search(query: string, opts: SearchOptions): Promise<DiscoveredSource[]> {
    const res = await fetch("https://google.serper.dev/search", {
      method: "POST",
      signal: opts.signal,
      headers: { "content-type": "application/json", "x-api-key": process.env.SERPER_API_KEY ?? "" },
      body: JSON.stringify({ q: query, gl: "gb", hl: "en", num: opts.maxResults }),
    });
    const json = (await jsonOrThrow(res, "Serper")) as { organic?: { link: string; title?: string; snippet?: string; date?: string }[] };
    return (json.organic ?? []).map((r) => toSource("serper", r.link, r.title ?? null, r.snippet ?? null, r.date ?? null));
  }
}

/**
 * Offline search for automated tests only: returns synthetic documents with
 * inline text on the reserved `.test` TLD (never fetched).
 */
export class TestSearch implements WebSearchProvider {
  readonly id = "test";
  readonly costPerQueryGbp = 0;
  isConfigured() {
    return testProvidersEnabled();
  }
  async search(query: string, opts: SearchOptions): Promise<DiscoveredSource[]> {
    const slug = query.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40);
    return Array.from({ length: Math.min(2, opts.maxResults) }, (_, i) => ({
      url: `https://research-fixture-${i}.test/${slug}`,
      title: `[TEST] Fixture document ${i + 1} for "${query}"`,
      snippet: null,
      publishedAt: "2026-10-01T00:00:00.000Z",
      adapter: "test",
      sourceType: "other" as const,
      reliability: "medium" as const,
      contentText:
        `[TEST FIXTURE] Small firms report that manual administration around ${query} is increasing every quarter. ` +
        `Practice managers say chasing clients for documents takes several hours each week and is mostly done by email. ` +
        `Example Software Ltd sells generic tools, but owners describe implementation as slow and expensive for small teams. ` +
        `New reporting rules taking effect in April 2027 will require quarterly digital submissions for affected businesses.`,
    }));
  }
}

const ALL: WebSearchProvider[] = [new TavilySearch(), new BraveSearch(), new SerperSearch(), new TestSearch()];

export function resolveSearchProvider(preference: string): WebSearchProvider | null {
  if (preference === "none") return null;
  if (preference === "auto") return ALL.find((p) => p.id !== "test" && p.isConfigured()) ?? null;
  const p = ALL.find((x) => x.id === preference);
  return p && p.isConfigured() ? p : null;
}

export function searchProviderStatuses() {
  return [
    { id: "tavily", label: "Tavily", configured: ALL[0].isConfigured(), envVar: "TAVILY_API_KEY" },
    { id: "brave", label: "Brave Search API", configured: ALL[1].isConfigured(), envVar: "BRAVE_SEARCH_API_KEY" },
    { id: "serper", label: "Serper (Google results API)", configured: ALL[2].isConfigured(), envVar: "SERPER_API_KEY" },
  ];
}
