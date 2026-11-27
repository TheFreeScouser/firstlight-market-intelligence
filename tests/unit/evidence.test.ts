import { describe, expect, it } from "vitest";
import { evidenceConfidence, freshness, orInsufficient, verifyQuote, domainOf } from "@/lib/domain/evidence";

const SOURCE = `HMRC confirmed that Making Tax Digital for Income Tax will apply from 6 April 2026
for sole traders and landlords with qualifying income over £50,000. Agents will need to
submit quarterly updates on their clients’ behalf — a significant administrative change.`;

describe("verifyQuote", () => {
  it("accepts verbatim quotes with whitespace and typographic differences", () => {
    expect(verifyQuote("Making Tax Digital for Income Tax will apply from 6 April 2026", SOURCE)).toBe(true);
    expect(verifyQuote("submit quarterly updates on their clients' behalf", SOURCE)).toBe(true);
  });

  it("rejects fabricated or altered quotes", () => {
    expect(verifyQuote("Making Tax Digital will apply from 6 April 2025", SOURCE)).toBe(false);
    expect(verifyQuote("Accountants report a 40% increase in admin workload", SOURCE)).toBe(false);
  });

  it("supports ellipsis-separated fragments in order only", () => {
    expect(verifyQuote("Making Tax Digital for Income Tax … submit quarterly updates", SOURCE)).toBe(true);
    expect(verifyQuote("submit quarterly updates ... Making Tax Digital for Income Tax", SOURCE)).toBe(false);
  });

  it("rejects trivially short or empty quotes", () => {
    expect(verifyQuote("HMRC", SOURCE)).toBe(false);
    expect(verifyQuote("", SOURCE)).toBe(false);
    expect(verifyQuote("some text here long enough", null)).toBe(false);
  });
});

describe("freshness", () => {
  const now = new Date("2026-11-27T00:00:00Z");
  it("labels by age", () => {
    expect(freshness("2026-11-01", now).label).toBe("fresh");
    expect(freshness("2026-03-01", now).label).toBe("recent");
    expect(freshness("2025-03-01", now).label).toBe("ageing");
    expect(freshness("2022-01-01", now).label).toBe("stale");
    expect(freshness(null, now).label).toBe("unknown");
    expect(freshness("not a date", now).label).toBe("unknown");
  });
});

describe("evidenceConfidence", () => {
  const now = new Date("2026-11-27T00:00:00Z");
  it("is insufficient with no evidence", () => {
    const r = evidenceConfidence([], now);
    expect(r.score).toBe(0);
    expect(r.label).toBe("insufficient");
  });

  it("rewards verified, fresh, diverse evidence over inference", () => {
    const strong = evidenceConfidence(
      Array.from({ length: 8 }, (_, i) => ({
        evidenceType: "verified_fact" as const,
        reliability: "high" as const,
        confidence: "high" as const,
        quoteVerified: true,
        publishedAt: "2026-10-01",
        domain: `source${i % 5}.gov.uk`,
      })),
      now,
    );
    const weak = evidenceConfidence(
      Array.from({ length: 8 }, () => ({ evidenceType: "ai_inference" as const, domain: "x.com" })),
      now,
    );
    expect(strong.score).toBeGreaterThan(weak.score * 3);
    expect(strong.label).toBe("high");
    expect(weak.label === "low" || weak.label === "insufficient").toBe(true);
    expect(weak.explanation.join(" ")).toMatch(/inference/);
  });

  it("discounts source-derived claims whose quote was not verified", () => {
    const base = { evidenceType: "verified_fact" as const, reliability: "high" as const, publishedAt: "2026-10-01", domain: "a.gov.uk" };
    const verified = evidenceConfidence([{ ...base, quoteVerified: true }], now).score;
    const unverified = evidenceConfidence([{ ...base, quoteVerified: false }], now).score;
    expect(unverified).toBeLessThan(verified);
  });
});

describe("display helpers", () => {
  it("never invents values", () => {
    expect(orInsufficient(null)).toBe("Insufficient evidence");
    expect(orInsufficient("")).toBe("Insufficient evidence");
    expect(orInsufficient(0)).toBe("0");
    expect(domainOf("https://www.gov.uk/x")).toBe("gov.uk");
    expect(domainOf("nope")).toBeNull();
  });
});
