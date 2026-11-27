/**
 * Polite, safe public web fetcher.
 *  - Honours robots.txt (no bypassing of website restrictions).
 *  - Refuses private/internal network targets (SSRF protection), re-checked
 *    on every redirect and after DNS resolution.
 *  - Identifies itself with a descriptive User-Agent.
 *  - Never sends cookies or credentials; never attempts to pass CAPTCHAs or
 *    logins — such responses are recorded as failed.
 *  - Size and time limits.
 */
import { lookup } from "node:dns/promises";
import { checkPublicUrl, isPrivateAddress } from "@/lib/security/untrusted";
import { SourceError } from "./types";

const MAX_BYTES = 2_000_000;
const TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 3;
const MAX_TEXT_CHARS = 30_000;

export function userAgent(): string {
  return process.env.RESEARCH_USER_AGENT || "FirstLightMarketIntelligence/1.0";
}

type FetchFn = typeof fetch;
type ResolveFn = (host: string) => Promise<string[]>;

const defaultResolve: ResolveFn = async (host) => (await lookup(host, { all: true })).map((a) => a.address);

async function assertPublic(url: URL, resolve: ResolveFn) {
  const check = checkPublicUrl(url.toString());
  if (!check.ok) throw new SourceError(`Blocked URL (${check.reason})`);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (/^[\d.]+$/.test(host) || host.includes(":")) return;
  let addrs: string[] = [];
  try {
    addrs = await resolve(host);
  } catch {
    throw new SourceError(`DNS lookup failed for ${host}`, true);
  }
  if (addrs.length === 0 || addrs.some(isPrivateAddress)) throw new SourceError(`Blocked URL (resolves to a private address)`);
}

// ---------------------------------------------------------------------------
// robots.txt
// ---------------------------------------------------------------------------
interface RobotsRules {
  disallow: string[];
  allow: string[];
}

export function parseRobots(txt: string, agent: string): RobotsRules {
  const groups: { agents: string[]; allow: string[]; disallow: string[] }[] = [];
  let current: (typeof groups)[number] | null = null;
  let lastWasAgent = false;
  for (const rawLine of txt.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], allow: [], disallow: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (!current) continue;
      if (key === "disallow" && value) current.disallow.push(value);
      if (key === "allow" && value) current.allow.push(value);
    }
  }
  const token = agent.toLowerCase().split("/")[0];
  const specific = groups.filter((g) => g.agents.some((a) => a !== "*" && token.includes(a)));
  const chosen = specific.length > 0 ? specific : groups.filter((g) => g.agents.includes("*"));
  return {
    disallow: chosen.flatMap((g) => g.disallow),
    allow: chosen.flatMap((g) => g.allow),
  };
}

function ruleMatches(rule: string, path: string): boolean {
  const anchored = rule.endsWith("$");
  const pattern = (anchored ? rule.slice(0, -1) : rule)
    .split("*")
    .map((p) => p.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${pattern}${anchored ? "$" : ""}`).test(path);
}

export function isAllowedByRobots(rules: RobotsRules, pathWithQuery: string): boolean {
  // Longest matching rule wins; Allow wins ties (RFC 9309).
  let best: { len: number; allow: boolean } | null = null;
  for (const r of rules.disallow) if (ruleMatches(r, pathWithQuery) && (!best || r.length > best.len)) best = { len: r.length, allow: false };
  for (const r of rules.allow) if (ruleMatches(r, pathWithQuery) && (!best || r.length >= best.len)) best = { len: r.length, allow: true };
  return best ? best.allow : true;
}

const robotsCache = new Map<string, { rules: RobotsRules; at: number }>();

async function robotsFor(origin: string, fetchFn: FetchFn): Promise<RobotsRules> {
  const cached = robotsCache.get(origin);
  if (cached && Date.now() - cached.at < 6 * 3600_000) return cached.rules;
  let rules: RobotsRules = { disallow: [], allow: [] };
  try {
    const res = await fetchFn(`${origin}/robots.txt`, {
      headers: { "user-agent": userAgent() },
      redirect: "follow",
      signal: AbortSignal.timeout(8_000),
    });
    if (res.status === 401 || res.status === 403) rules = { disallow: ["/"], allow: [] };
    else if (res.ok) rules = parseRobots((await res.text()).slice(0, 200_000), userAgent());
  } catch {
    // Unreachable robots.txt is treated as no restrictions (RFC 9309 §2.3.1.3 allows for 4xx; for network errors we are conservative only on 401/403).
  }
  robotsCache.set(origin, { rules, at: Date.now() });
  return rules;
}

// ---------------------------------------------------------------------------
// HTML → text
// ---------------------------------------------------------------------------
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", pound: "£", euro: "€", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

export interface ExtractedPage {
  title: string | null;
  text: string;
  publishedAt: string | null;
  publisher: string | null;
}

export function extractFromHtml(html: string): ExtractedPage {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const meta = (name: string) =>
    html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']+)["']`, "i"))?.[1] ??
    html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${name}["']`, "i"))?.[1] ??
    null;
  const published =
    meta("article:published_time") ?? meta("govuk:first-published-at") ?? meta("date") ?? meta("dc.date") ??
    html.match(/"datePublished"\s*:\s*"([^"]+)"/)?.[1] ?? null;
  const publisher = meta("og:site_name") ?? meta("govuk:primary-publishing-organisation");

  let body = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|iframe|form|template)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(nav|footer|header|aside)[^>]*>[\s\S]*?<\/\1>/gi, " ");
  const main = body.match(/<(main|article)[^>]*>([\s\S]*?)<\/\1>/i)?.[2];
  if (main && main.length > 500) body = main;
  const text = decodeEntities(
    body
      .replace(/<\/(p|div|li|h[1-6]|tr|section|br)\s*>/gi, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim()
    .slice(0, MAX_TEXT_CHARS);
  return {
    title: title ? decodeEntities(title).replace(/\s+/g, " ").trim().slice(0, 300) : null,
    text,
    publishedAt: published && !Number.isNaN(Date.parse(published)) ? new Date(published).toISOString() : null,
    publisher,
  };
}

export type FetchOutcome =
  | { status: "fetched"; finalUrl: string; page: ExtractedPage; bytes: number }
  | { status: "blocked_by_robots" }
  | { status: "failed"; reason: string };

export async function fetchPublicPage(
  rawUrl: string,
  deps: { fetchFn?: FetchFn; resolve?: ResolveFn; respectRobots?: boolean } = {},
): Promise<FetchOutcome> {
  const fetchFn = deps.fetchFn ?? fetch;
  const resolve = deps.resolve ?? defaultResolve;
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { status: "failed", reason: "invalid URL" };
  }
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      await assertPublic(url, resolve);
      if (deps.respectRobots !== false) {
        const rules = await robotsFor(url.origin, fetchFn);
        if (!isAllowedByRobots(rules, url.pathname + url.search)) return { status: "blocked_by_robots" };
      }
      const res = await fetchFn(url.toString(), {
        redirect: "manual",
        headers: { "user-agent": userAgent(), accept: "text/html,text/plain;q=0.9,*/*;q=0.1", "accept-language": "en-GB,en;q=0.9" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc) return { status: "failed", reason: `redirect without location (${res.status})` };
        url = new URL(loc, url);
        continue;
      }
      if (res.status === 401 || res.status === 403 || res.status === 429) {
        // Access controls, bot challenges or rate limiting are respected, not bypassed.
        return { status: "failed", reason: `access restricted (${res.status})` };
      }
      if (!res.ok) return { status: "failed", reason: `HTTP ${res.status}` };
      const type = res.headers.get("content-type") ?? "";
      if (!/text\/html|text\/plain|application\/xhtml/.test(type)) return { status: "failed", reason: `unsupported content type ${type.split(";")[0]}` };
      const len = Number(res.headers.get("content-length") ?? 0);
      if (len > MAX_BYTES) return { status: "failed", reason: "page too large" };
      const buf = await res.arrayBuffer();
      if (buf.byteLength > MAX_BYTES) return { status: "failed", reason: "page too large" };
      const raw = new TextDecoder("utf-8", { fatal: false }).decode(buf);
      if (/captcha|cf-challenge|are you a robot/i.test(raw.slice(0, 20_000)) && raw.length < 50_000) {
        return { status: "failed", reason: "bot challenge page (not bypassed)" };
      }
      const page = type.includes("text/plain")
        ? { title: null, text: raw.slice(0, MAX_TEXT_CHARS), publishedAt: null, publisher: null }
        : extractFromHtml(raw);
      return { status: "fetched", finalUrl: url.toString(), page, bytes: buf.byteLength };
    }
    return { status: "failed", reason: "too many redirects" };
  } catch (err) {
    return { status: "failed", reason: err instanceof Error ? err.message : String(err) };
  }
}

/** Exposed for tests. */
export function __clearRobotsCache() {
  robotsCache.clear();
}
