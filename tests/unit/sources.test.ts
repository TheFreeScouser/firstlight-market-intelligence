import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { __clearRobotsCache, extractFromHtml, fetchPublicPage, isAllowedByRobots, parseRobots } from "@/lib/sources/fetcher";
import { searchContractsFinder, searchGovUk, searchFindATender } from "@/lib/sources/official";
import { classifyDomain, isAuthoritative } from "@/lib/sources/types";
import { periodKey, nextRunAfter } from "@/lib/jobs/scheduler";
import { parseAndValidate } from "@/lib/ai/providers/http-json";
import { getAiProvider } from "@/lib/ai/registry";
import { isSpecificOpportunity } from "@/lib/research/steps/synthesise";
import { z } from "zod";

describe("robots.txt", () => {
  const txt = `User-agent: *\nDisallow: /private\nAllow: /private/public\n\nUser-agent: BadBot\nDisallow: /`;
  it("applies the wildcard group and longest-match precedence", () => {
    const rules = parseRobots(txt, "FirstLightMarketIntelligence/1.0");
    expect(isAllowedByRobots(rules, "/news")).toBe(true);
    expect(isAllowedByRobots(rules, "/private/x")).toBe(false);
    expect(isAllowedByRobots(rules, "/private/public/page")).toBe(true);
  });
  it("uses an agent-specific group when one matches", () => {
    expect(isAllowedByRobots(parseRobots(txt, "BadBot/2.0"), "/news")).toBe(false);
  });
  it("supports wildcards and end anchors", () => {
    const r = parseRobots("User-agent: *\nDisallow: /*.pdf$", "x");
    expect(isAllowedByRobots(r, "/a/b.pdf")).toBe(false);
    expect(isAllowedByRobots(r, "/a/b.pdf?x=1")).toBe(true);
  });
});

describe("HTML extraction", () => {
  it("extracts title, main text and publication date, dropping scripts and navigation", () => {
    const html = `<html><head><title>Guidance &amp; rules</title><meta property="article:published_time" content="2026-09-01T10:00:00Z"></head>
      <body><nav>Menu</nav><script>alert(1)</script><main><h1>Heading</h1><p>First &pound;5 paragraph.</p><p>Second paragraph with enough content to be considered the main article body for extraction purposes, repeated. ${"x".repeat(500)}</p></main><footer>Footer</footer></body></html>`;
    const p = extractFromHtml(html);
    expect(p.title).toBe("Guidance & rules");
    expect(p.publishedAt).toBe("2026-09-01T10:00:00.000Z");
    expect(p.text).toContain("First £5 paragraph.");
    expect(p.text).not.toContain("alert(1)");
    expect(p.text).not.toContain("Menu");
  });
});

describe("fetchPublicPage", () => {
  beforeEach(() => __clearRobotsCache());
  const resolvePublic = async () => ["93.184.216.34"];
  const html = (body: string, status = 200, headers: Record<string, string> = {}) =>
    new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", ...headers } });

  it("fetches allowed pages and respects robots.txt disallows", async () => {
    const fetchFn = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.endsWith("/robots.txt")) return new Response("User-agent: *\nDisallow: /blocked", { status: 200 });
      return html("<title>T</title><p>Hello world content.</p>");
    }) as unknown as typeof fetch;
    const ok = await fetchPublicPage("https://example.org/ok", { fetchFn, resolve: resolvePublic });
    expect(ok.status).toBe("fetched");
    const blocked = await fetchPublicPage("https://example.org/blocked/page", { fetchFn, resolve: resolvePublic });
    expect(blocked.status).toBe("blocked_by_robots");
  });

  it("refuses private network targets, including via redirect and DNS", async () => {
    const fetchFn = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.endsWith("/robots.txt")) return new Response("", { status: 404 });
      return new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data" } });
    }) as unknown as typeof fetch;
    const r = await fetchPublicPage("https://example.org/redirect", { fetchFn, resolve: resolvePublic });
    expect(r.status).toBe("failed");
    const dns = await fetchPublicPage("https://internal.example.org/", { fetchFn, resolve: async () => ["10.0.0.4"] });
    expect(dns.status).toBe("failed");
    if (dns.status === "failed") expect(dns.reason).toMatch(/private/);
  });

  it("does not bypass access controls or bot challenges", async () => {
    const fetch403 = vi.fn(async (url: string | URL | Request) => (String(url).endsWith("/robots.txt") ? new Response("", { status: 404 }) : html("Forbidden", 403))) as unknown as typeof fetch;
    const r = await fetchPublicPage("https://example.org/x", { fetchFn: fetch403, resolve: resolvePublic });
    expect(r.status === "failed" && /access restricted/.test(r.reason)).toBe(true);
    const fetchCaptcha = vi.fn(async (url: string | URL | Request) => (String(url).endsWith("/robots.txt") ? new Response("", { status: 404 }) : html("<p>Please complete the CAPTCHA</p>"))) as unknown as typeof fetch;
    const c = await fetchPublicPage("https://example.org/y", { fetchFn: fetchCaptcha, resolve: resolvePublic });
    expect(c.status === "failed" && /bot challenge/.test(c.reason)).toBe(true);
  });
});

describe("official adapters (response mapping, mocked network)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("maps GOV.UK search results", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ results: [{ title: "MTD guidance", link: "/guidance/mtd", description: "d", public_timestamp: "2026-10-01T09:00:00Z", organisations: [{ title: "HMRC" }] }] })));
    const r = await searchGovUk("making tax digital");
    expect(r[0]).toMatchObject({ url: "https://www.gov.uk/guidance/mtd", publisher: "HMRC", sourceType: "government", adapter: "govuk", reliability: "high" });
    expect(r[0].publishedAt).toBe("2026-10-01T09:00:00.000Z");
  });

  it("maps Contracts Finder notices with notice text as content", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ noticeList: [{ item: { id: "abc", title: "Automation services", description: "Robotic process automation", organisationName: "Council X", publishedDate: "2026-10-02", valueLow: 50000, valueHigh: 80000 } }] })));
    const r = await searchContractsFinder("automation");
    expect(r[0].url).toBe("https://www.contractsfinder.service.gov.uk/notice/abc");
    expect(r[0].contentText).toContain("Council X");
    expect(r[0].contentText).toContain("£50,000");
    expect(r[0].sourceType).toBe("procurement");
  });

  it("filters Find a Tender releases by keyword", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ releases: [{ id: "1", tender: { title: "Payroll automation platform" }, buyer: { name: "NHS Trust" } }, { id: "2", tender: { title: "Grounds maintenance" } }] })));
    const r = await searchFindATender(["payroll automation"]);
    expect(r).toHaveLength(1);
    expect(r[0].contentText).toContain("NHS Trust");
  });

  it("reports retryable errors for server failures", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 503 })));
    await expect(searchGovUk("x")).rejects.toMatchObject({ retryable: true });
  });
});

describe("source classification", () => {
  it("classifies authoritative UK domains", () => {
    expect(classifyDomain("www.ons.gov.uk").sourceType).toBe("official_statistics");
    expect(classifyDomain("fca.org.uk").sourceType).toBe("regulator");
    expect(classifyDomain("www.gov.uk").sourceType).toBe("government");
    expect(classifyDomain("www.reddit.com").sourceType).toBe("forum");
    expect(isAuthoritative("regulator")).toBe(true);
    expect(isAuthoritative("news")).toBe(false);
  });
});

describe("scheduler periods", () => {
  it("produces stable idempotency periods", () => {
    const d = new Date("2026-11-27T10:00:00Z");
    expect(periodKey("daily", d)).toBe("2026-11-27");
    expect(periodKey("monthly", d)).toBe("2026-11");
    expect(periodKey("weekly", d)).toBe("2026-W48");
    expect(periodKey("weekly", new Date("2026-11-29T23:00:00Z"))).toBe("2026-W48");
    expect(nextRunAfter("weekly", d).toISOString()).toBe("2026-12-04T10:00:00.000Z");
  });
});

describe("AI output handling", () => {
  it("validates JSON against schemas and rejects invalid output", () => {
    const s = z.object({ a: z.number() });
    expect(parseAndValidate(s, '```json\n{"a":1}\n```', { inputTokens: 1, outputTokens: 1 })).toEqual({ a: 1 });
    expect(() => parseAndValidate(s, '{"a":"x"}', { inputTokens: 1, outputTokens: 1 })).toThrow(/Schema validation/);
    expect(() => parseAndValidate(s, "not json", { inputTokens: 1, outputTokens: 1 })).toThrow(/not valid JSON/);
  });

  it("refuses the offline test provider outside test mode", () => {
    const prev = process.env.MI_ENABLE_TEST_PROVIDERS;
    process.env.MI_ENABLE_TEST_PROVIDERS = "false";
    expect(() => getAiProvider("test")).toThrow(/disabled/);
    process.env.MI_ENABLE_TEST_PROVIDERS = prev;
  });

  it("reports unconfigured providers clearly", () => {
    const prev = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    expect(() => getAiProvider("anthropic")).toThrow(/ANTHROPIC|not configured/);
    if (prev) process.env.ANTHROPIC_API_KEY = prev;
  });

  it("rejects industry-only opportunity descriptions", () => {
    expect(isSpecificOpportunity({ name: "AI automation for financial services", target_customer: "Financial services", customer_problem: "Admin" })).toBe(false);
    expect(
      isSpecificOpportunity({
        name: "Automated client document collection and administrative triage for UK accountancy practices",
        target_customer: "UK accountancy practices with 5–30 employees",
        customer_problem: "Staff spend hours each week chasing client documents before deadlines",
      }),
    ).toBe(true);
  });
});
