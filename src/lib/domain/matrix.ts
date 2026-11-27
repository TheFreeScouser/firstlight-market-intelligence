/**
 * Easy vs Money matrix (brief §13). Axis positions are estimates.
 */

export type Quadrant = "easy_high" | "hard_high" | "easy_low" | "hard_low";

export const QUADRANT_LABELS: Record<Quadrant, string> = {
  easy_high: "Easy, High Money",
  hard_high: "Hard, High Money",
  easy_low: "Easy, Low Money",
  hard_low: "Hard, Low Money",
};

export const QUADRANT_GUIDANCE: Record<Quadrant, string> = {
  easy_high: "Structural advantage — prioritise for customer validation.",
  hard_high: "Attractive but demanding — look for ways to reduce delivery difficulty.",
  easy_low: "Quick wins with limited upside — consider as entry offers only.",
  hard_low: "Avoid unless strategic.",
};

export function quadrantOf(ease: number, money: number, midpoint = 5): Quadrant {
  const easy = ease >= midpoint;
  const high = money >= midpoint;
  if (easy && high) return "easy_high";
  if (!easy && high) return "hard_high";
  if (easy && !high) return "easy_low";
  return "hard_low";
}

/** Bubble radius scaled by sqrt so area is proportional to profit potential. */
export function bubbleSize(profit: number | null, maxProfit: number, minPx = 8, maxPx = 40): number {
  if (profit === null || !Number.isFinite(profit) || profit <= 0 || maxProfit <= 0) return minPx;
  return Math.round(minPx + (maxPx - minPx) * Math.sqrt(Math.min(1, profit / maxProfit)));
}
