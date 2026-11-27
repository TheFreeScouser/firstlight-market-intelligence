export type SourceType =
  | "official_statistics"
  | "government"
  | "regulator"
  | "procurement"
  | "company_registry"
  | "company_website"
  | "news"
  | "trade_publication"
  | "industry_association"
  | "review_platform"
  | "forum"
  | "job_advert"
  | "search_trend"
  | "other";

export interface DiscoveredSource {
  url: string;
  title: string | null;
  snippet: string | null;
  publishedAt: string | null;
  adapter: string;
  sourceType: SourceType;
  publisher?: string | null;
  /**
   * Full text supplied directly by an API adapter (e.g. a procurement notice
   * or registry count). When present no web fetch is needed.
   */
  contentText?: string | null;
  reliability?: "high" | "medium" | "low";
}

export interface SearchOptions {
  maxResults: number;
  country?: string;
  signal?: AbortSignal;
}

export interface WebSearchProvider {
  readonly id: string;
  readonly costPerQueryGbp: number;
  isConfigured(): boolean;
  search(query: string, opts: SearchOptions): Promise<DiscoveredSource[]>;
}

export class SourceError extends Error {
  constructor(message: string, readonly retryable = false) {
    super(message);
    this.name = "SourceError";
  }
}

const OFFICIAL_DOMAINS: [RegExp, SourceType, "high" | "medium" | "low"][] = [
  [/(^|\.)ons\.gov\.uk$/, "official_statistics", "high"],
  [/(^|\.)fca\.org\.uk$/, "regulator", "high"],
  [/(^|\.)(cqc|ico|ofgem|ofwat|ofcom|sra|frc|tpr|hse)\.(org|gov)\.uk$/, "regulator", "high"],
  [/(^|\.)legislation\.gov\.uk$/, "government", "high"],
  [/(^|\.)contractsfinder\.service\.gov\.uk$/, "procurement", "high"],
  [/(^|\.)find-tender\.service\.gov\.uk$/, "procurement", "high"],
  [/(^|\.)company-information\.service\.gov\.uk$|(^|\.)find-and-update\.company-information\.service\.gov\.uk$/, "company_registry", "high"],
  [/(^|\.)gov\.uk$/, "government", "high"],
  [/(^|\.)(nhs|parliament)\.uk$/, "government", "high"],
  [/(^|\.)(icaew|acca|cima|ciob|rics|bsa|cipd|abi|lawsociety)\.(com|org|org\.uk|co\.uk)$/, "industry_association", "medium"],
  [/(^|\.)(trustpilot|g2|capterra|getapp|softwareadvice|reviews)\.(com|co\.uk|io)$/, "review_platform", "medium"],
  [/(^|\.)(reddit|quora)\.com$|(^|\.)accountingweb\.co\.uk$/, "forum", "low"],
  [/(^|\.)(indeed|reed|totaljobs|cv-library|linkedin)\.(com|co\.uk)$/, "job_advert", "medium"],
  [/(^|\.)(bbc|ft|theguardian|telegraph|reuters|thetimes|cityam|independent)\.(co\.uk|com)$/, "news", "medium"],
];

export function classifyDomain(hostname: string): { sourceType: SourceType; reliability: "high" | "medium" | "low" } {
  const host = hostname.toLowerCase().replace(/^www\./, "");
  for (const [re, type, rel] of OFFICIAL_DOMAINS) if (re.test(host)) return { sourceType: type, reliability: rel };
  return { sourceType: "other", reliability: "medium" };
}

/** Whether a source type can support "verified fact" status (authoritative primary sources). */
export function isAuthoritative(type: SourceType): boolean {
  return ["official_statistics", "government", "regulator", "procurement", "company_registry"].includes(type);
}
