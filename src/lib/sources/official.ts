/**
 * Official UK data source adapters (brief §9). Each uses a documented public
 * API. Adapters return DiscoveredSource records; where the API returns the
 * substantive content (procurement notices, registry counts) it is supplied
 * as `contentText` so it can be used as evidence without scraping.
 *
 * Not implemented as automated adapters (no permitted API for unattended
 * use): Google Trends (no official public API), software review platforms
 * and online discussions (reachable only via licensed web search results).
 */
import { SourceError, type DiscoveredSource } from "./types";

async function getJson(url: string, init: RequestInit = {}, name: string): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: init.signal ?? AbortSignal.timeout(20_000) });
  } catch (err) {
    throw new SourceError(`${name} unreachable: ${err instanceof Error ? err.message : String(err)}`, true);
  }
  if (!res.ok) throw new SourceError(`${name} returned HTTP ${res.status}`, res.status === 429 || res.status >= 500);
  return res.json();
}

const iso = (d: string | null | undefined) => (d && !Number.isNaN(Date.parse(d)) ? new Date(d).toISOString() : null);

// ---------------------------------------------------------------------------
// GOV.UK Search API — https://docs.publishing.service.gov.uk/repos/search-api/
// ---------------------------------------------------------------------------
export async function searchGovUk(query: string, count = 8): Promise<DiscoveredSource[]> {
  const params = new URLSearchParams({
    q: query,
    count: String(count),
    order: "-public_timestamp",
    fields: "title,link,description,public_timestamp,format,organisations",
  });
  const json = (await getJson(`https://www.gov.uk/api/search.json?${params}`, {}, "GOV.UK search")) as {
    results?: { title: string; link: string; description?: string; public_timestamp?: string; format?: string; organisations?: { title?: string }[] }[];
  };
  return (json.results ?? []).map((r) => ({
    url: r.link.startsWith("http") ? r.link : `https://www.gov.uk${r.link}`,
    title: r.title,
    snippet: r.description ?? null,
    publishedAt: iso(r.public_timestamp),
    adapter: "govuk",
    sourceType: "government" as const,
    publisher: r.organisations?.[0]?.title ?? "GOV.UK",
    reliability: "high" as const,
  }));
}

// ---------------------------------------------------------------------------
// Contracts Finder — public notice search API (v2)
// https://www.contractsfinder.service.gov.uk/apidocumentation
// ---------------------------------------------------------------------------
interface CfNotice {
  item?: {
    id: string;
    title: string;
    description?: string;
    organisationName?: string;
    publishedDate?: string;
    deadlineDate?: string;
    valueLow?: number;
    valueHigh?: number;
    noticeType?: string;
  };
}

export async function searchContractsFinder(keyword: string, size = 10): Promise<DiscoveredSource[]> {
  const since = new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10);
  const json = (await getJson(
    "https://www.contractsfinder.service.gov.uk/api/rest/2/search_notices/json",
    {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ searchCriteria: { keyword, publishedFrom: since, types: ["Contract", "Opportunity", "EarlyEngagement", "FutureOpportunity"] }, size }),
    },
    "Contracts Finder",
  )) as { noticeList?: CfNotice[] };
  return (json.noticeList ?? [])
    .map((n) => n.item)
    .filter((i): i is NonNullable<CfNotice["item"]> => Boolean(i?.id && i.title))
    .map((i) => {
      const value = i.valueLow || i.valueHigh ? `Estimated value: £${(i.valueLow ?? 0).toLocaleString("en-GB")}–£${(i.valueHigh ?? i.valueLow ?? 0).toLocaleString("en-GB")}.` : "";
      const text = [
        `Public procurement notice published on Contracts Finder by ${i.organisationName ?? "a UK public body"}.`,
        `Title: ${i.title}.`,
        i.noticeType ? `Notice type: ${i.noticeType}.` : "",
        value,
        i.deadlineDate ? `Response deadline: ${i.deadlineDate.slice(0, 10)}.` : "",
        i.description ? `Description: ${i.description.slice(0, 3000)}` : "",
      ]
        .filter(Boolean)
        .join(" ");
      return {
        url: `https://www.contractsfinder.service.gov.uk/notice/${i.id}`,
        title: i.title,
        snippet: i.description?.slice(0, 300) ?? null,
        publishedAt: iso(i.publishedDate),
        adapter: "contracts_finder",
        sourceType: "procurement" as const,
        publisher: i.organisationName ?? "Contracts Finder",
        contentText: text,
        reliability: "high" as const,
      };
    });
}

// ---------------------------------------------------------------------------
// Find a Tender — OCDS release packages (recent notices, filtered locally)
// https://www.find-tender.service.gov.uk/Developer/Documentation
// ---------------------------------------------------------------------------
interface OcdsRelease {
  id?: string;
  ocid?: string;
  date?: string;
  tender?: { title?: string; description?: string; value?: { amount?: number; currency?: string }; tenderPeriod?: { endDate?: string } };
  buyer?: { name?: string };
}

export async function searchFindATender(keywords: string[], limit = 100, maxResults = 8): Promise<DiscoveredSource[]> {
  const updatedFrom = new Date(Date.now() - 60 * 86_400_000).toISOString().slice(0, 19);
  const json = (await getJson(
    `https://www.find-tender.service.gov.uk/api/1.0/ocdsReleasePackages?limit=${limit}&updatedFrom=${updatedFrom}`,
    { headers: { accept: "application/json" } },
    "Find a Tender",
  )) as { releases?: OcdsRelease[] };
  const terms = keywords.map((k) => k.toLowerCase()).filter((k) => k.length > 2);
  return (json.releases ?? [])
    .filter((r) => {
      const hay = `${r.tender?.title ?? ""} ${r.tender?.description ?? ""}`.toLowerCase();
      return terms.some((t) => t.split(/\s+/).every((w) => hay.includes(w)));
    })
    .slice(0, maxResults)
    .map((r) => {
      const t = r.tender ?? {};
      const text = [
        `Public procurement notice on Find a Tender by ${r.buyer?.name ?? "a UK public body"}.`,
        `Title: ${t.title ?? "Untitled"}.`,
        t.value?.amount ? `Value: ${t.value.currency ?? "GBP"} ${t.value.amount.toLocaleString("en-GB")}.` : "",
        t.tenderPeriod?.endDate ? `Tender period ends: ${t.tenderPeriod.endDate.slice(0, 10)}.` : "",
        t.description ? `Description: ${t.description.slice(0, 3000)}` : "",
      ]
        .filter(Boolean)
        .join(" ");
      return {
        url: `https://www.find-tender.service.gov.uk/Notice/${encodeURIComponent(r.id ?? r.ocid ?? "")}`,
        title: t.title ?? "Find a Tender notice",
        snippet: t.description?.slice(0, 300) ?? null,
        publishedAt: iso(r.date),
        adapter: "find_a_tender",
        sourceType: "procurement" as const,
        publisher: r.buyer?.name ?? "Find a Tender",
        contentText: text,
        reliability: "high" as const,
      };
    });
}

// ---------------------------------------------------------------------------
// Companies House — advanced company search (requires free API key)
// https://developer-specs.company-information.service.gov.uk/
// Produces a supply/market-size indicator: the number of active companies
// registered under given SIC codes. This is a registry count, not a measure
// of addressable demand.
// ---------------------------------------------------------------------------
export function companiesHouseConfigured(): boolean {
  return Boolean(process.env.COMPANIES_HOUSE_API_KEY);
}

export async function companiesHouseSicCount(sicCodes: string[], location?: string): Promise<DiscoveredSource | null> {
  if (!companiesHouseConfigured()) return null;
  const codes = sicCodes.filter((c) => /^\d{5}$/.test(c)).slice(0, 5);
  if (codes.length === 0) return null;
  const params = new URLSearchParams({ sic_codes: codes.join(","), company_status: "active", size: "1" });
  if (location) params.set("location", location);
  const auth = Buffer.from(`${process.env.COMPANIES_HOUSE_API_KEY}:`).toString("base64");
  const json = (await getJson(
    `https://api.company-information.service.gov.uk/advanced-search/companies?${params}`,
    { headers: { authorization: `Basic ${auth}`, accept: "application/json" } },
    "Companies House",
  )) as { hits?: number };
  if (typeof json.hits !== "number") return null;
  const date = new Date().toISOString().slice(0, 10);
  const text = `Companies House advanced search on ${date} returned ${json.hits.toLocaleString("en-GB")} active companies registered under SIC code(s) ${codes.join(", ")}${location ? ` in ${location}` : ""}. A registered company count is not the same as the number of trading businesses or potential customers.`;
  return {
    url: `https://find-and-update.company-information.service.gov.uk/advanced-search/get-results?${new URLSearchParams({ sicCodes: codes.join(","), status: "active" })}`,
    title: `Active companies with SIC ${codes.join(", ")}`,
    snippet: text,
    publishedAt: new Date().toISOString(),
    adapter: "companies_house",
    sourceType: "company_registry",
    publisher: "Companies House",
    contentText: text,
    reliability: "high",
  };
}

export const ADAPTER_CATALOGUE = [
  { id: "govuk", label: "GOV.UK Search API", requiresKey: false, status: "active", notes: "Guidance, consultations, policy papers and news from government." },
  { id: "contracts_finder", label: "Contracts Finder", requiresKey: false, status: "active", notes: "UK public procurement notices (below-threshold and above)." },
  { id: "find_a_tender", label: "Find a Tender (OCDS)", requiresKey: false, status: "active", notes: "Recent high-value public procurement notices, keyword-filtered locally." },
  { id: "companies_house", label: "Companies House", requiresKey: true, envVar: "COMPANIES_HOUSE_API_KEY", status: "requires_key", notes: "Active company counts by SIC code (supply and population indicator)." },
  { id: "web_search", label: "Licensed web search (Tavily / Brave / Serper)", requiresKey: true, envVar: "TAVILY_API_KEY | BRAVE_SEARCH_API_KEY | SERPER_API_KEY", status: "requires_key", notes: "Industry news, trade press, association reports, ONS and FCA pages, job adverts, review sites and discussions — fetched only where robots.txt permits." },
  { id: "google_trends", label: "Google Trends", requiresKey: true, status: "not_available", notes: "No official public API. Integration interface reserved; requires a licensed data provider." },
] as const;
