import { describe, expect, it } from "vitest";
import {
  DEFAULT_CRITERIA,
  DEFAULT_THRESHOLDS,
  classifyScore,
  computeWeightedScore,
  isMaterialChange,
  validateCriteria,
  validateThresholds,
} from "@/lib/domain/scoring";

const all = (score: number) => DEFAULT_CRITERIA.map((c) => ({ key: c.key, ai: score, user: null }));

describe("computeWeightedScore", () => {
  it("computes the weighted total out of 100 with brief default weights", () => {
    const scores = [
      { key: "customer_demand", ai: 9, user: null },
      { key: "competitor_gap", ai: 8, user: null },
      { key: "willingness_to_pay", ai: 7, user: null },
      { key: "ease_of_delivery", ai: 6, user: null },
      { key: "repeatability", ai: 5, user: null },
      { key: "market_growth", ai: 4, user: null },
      { key: "recurring_revenue", ai: 10, user: null },
    ];
    // 0.2*9 + 0.2*8 + 0.2*7 + 0.15*6 + 0.1*5 + 0.1*4 + 0.05*10 = 7.1 → 71
    const r = computeWeightedScore(DEFAULT_CRITERIA, scores, "ai");
    expect(r.total).toBe(71);
    expect(r.coverage).toBe(100);
    expect(r.rangeLow).toBe(71);
    expect(r.rangeHigh).toBe(71);
    expect(r.missing).toEqual([]);
  });

  it("keeps unknown criteria unknown and reports coverage and range", () => {
    const scores = [
      { key: "customer_demand", ai: 8, user: null },
      { key: "competitor_gap", ai: null, user: null },
      { key: "willingness_to_pay", ai: 8, user: null },
    ];
    const r = computeWeightedScore(DEFAULT_CRITERIA, scores, "ai");
    expect(r.total).toBe(80); // over known weight (40)
    expect(r.coverage).toBe(40);
    expect(r.rangeLow).toBe(32); // unknowns at 0
    expect(r.rangeHigh).toBe(92); // unknowns at 10
    expect(r.missing).toContain("competitor_gap");
    const unknown = r.breakdown.find((b) => b.key === "competitor_gap")!;
    expect(unknown.score).toBeNull();
    expect(unknown.contribution).toBeNull();
    expect(unknown.source).toBe("unknown");
  });

  it("prefers user-adjusted scores in effective mode but not in ai mode", () => {
    const scores = all(5).map((s) => (s.key === "customer_demand" ? { ...s, user: 10 } : s));
    expect(computeWeightedScore(DEFAULT_CRITERIA, scores, "ai").total).toBe(50);
    expect(computeWeightedScore(DEFAULT_CRITERIA, scores, "effective").total).toBe(60);
  });

  it("returns null total when nothing is known", () => {
    const r = computeWeightedScore(DEFAULT_CRITERIA, [], "ai");
    expect(r.total).toBeNull();
    expect(r.coverage).toBe(0);
  });

  it("rejects out-of-range scores as unknown rather than clamping", () => {
    const r = computeWeightedScore(DEFAULT_CRITERIA, [{ key: "customer_demand", ai: 14, user: null }], "ai");
    expect(r.total).toBeNull();
  });

  it("normalises weights that do not sum to 100 and ignores inactive criteria", () => {
    const criteria = [
      { key: "a_one", label: "A", weight: 1 },
      { key: "b_two", label: "B", weight: 3 },
      { key: "c_off", label: "C", weight: 50, active: false },
    ];
    const r = computeWeightedScore(criteria, [
      { key: "a_one", ai: 10, user: null },
      { key: "b_two", ai: 0, user: null },
      { key: "c_off", ai: 10, user: null },
    ]);
    expect(r.total).toBe(25);
  });
});

describe("classifyScore", () => {
  it("applies default thresholds", () => {
    expect(classifyScore(85, 100)).toBe("high_priority");
    expect(classifyScore(80, 100)).toBe("high_priority");
    expect(classifyScore(79.9, 100)).toBe("investigate");
    expect(classifyScore(65, 100)).toBe("investigate");
    expect(classifyScore(50, 100)).toBe("weak");
    expect(classifyScore(49.9, 100)).toBe("low_priority");
  });

  it("refuses to classify a high score with insufficient coverage", () => {
    expect(classifyScore(95, 40)).toBe("insufficient_evidence");
    expect(classifyScore(null, 100)).toBe("insufficient_evidence");
  });

  it("never returns a validated classification", () => {
    for (const t of [0, 50, 80, 100]) expect(classifyScore(t, 100)).not.toMatch(/valid/);
  });

  it("honours custom thresholds", () => {
    expect(classifyScore(70, 100, { ...DEFAULT_THRESHOLDS, high: 70 })).toBe("high_priority");
  });
});

describe("validation of configuration", () => {
  it("validates threshold ordering", () => {
    expect(validateThresholds(DEFAULT_THRESHOLDS)).toEqual([]);
    expect(validateThresholds({ ...DEFAULT_THRESHOLDS, high: 60 })).not.toEqual([]);
  });

  it("validates criteria", () => {
    expect(validateCriteria(DEFAULT_CRITERIA)).toEqual([]);
    expect(validateCriteria([{ key: "Bad Key", label: "x", weight: 10 }])).not.toEqual([]);
    expect(validateCriteria([{ key: "dup", label: "x", weight: 10 }, { key: "dup", label: "y", weight: 10 }])).not.toEqual([]);
    expect(validateCriteria([{ key: "zero", label: "x", weight: 0 }])).not.toEqual([]);
  });

  it("detects material score changes", () => {
    expect(isMaterialChange(60, 66, 5)).toBe(true);
    expect(isMaterialChange(60, 62, 5)).toBe(false);
    expect(isMaterialChange(null, 62, 5)).toBe(true);
  });
});
