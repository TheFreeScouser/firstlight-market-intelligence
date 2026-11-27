/**
 * Report content model and renderers (Markdown, CSV). PDF export uses the
 * print-optimised report view (/reports/[id]/print → browser "Save as PDF").
 */

export const REPORT_TYPES = {
  executive_briefing: "Executive Market Intelligence Briefing",
  industry_analysis: "Industry Analysis Report",
  competitor_landscape: "Competitor Landscape Report",
  demand_supply_gap: "Demand-Supply Gap Analysis",
  opportunity_assessment: "Opportunity Assessment",
  productisation_proposal: "Productisation Proposal",
  commercial_validation: "Commercial Validation Report",
  weekly_briefing: "Weekly FirstLight Market Intelligence Briefing",
} as const;
export type ReportType = keyof typeof REPORT_TYPES;

export type Basis = "verified_fact" | "reported_claim" | "ai_inference" | "financial_estimate" | "unverified_assumption" | "customer_validated";

export interface Citation {
  n: number;
  evidenceId: string | null;
  title: string | null;
  url: string | null;
  publisher: string | null;
  publishedAt: string | null;
  retrievedAt: string | null;
  evidenceType: Basis | null;
  extract: string | null;
}

export interface ReportTable {
  columns: string[];
  rows: (string | number | null)[][];
}

export interface ReportSection {
  heading: string;
  body?: string;
  bullets?: string[];
  table?: ReportTable;
}

export interface ReportContent {
  type: ReportType;
  title: string;
  researchDate: string;
  generatedAt: string;
  headline?: string;
  executiveSummary: string;
  keyFindings: { text: string; basis: Basis; citations: number[] }[];
  sections: ReportSection[];
  commercialImplications: string[];
  risks: string[];
  nextActions: { action: string; rationale?: string; priority?: string }[];
  citations: Citation[];
  caveats: string[];
}

export const BASIS_LABEL: Record<Basis, string> = {
  verified_fact: "Verified fact",
  reported_claim: "Reported claim",
  ai_inference: "AI inference",
  financial_estimate: "Financial estimate",
  unverified_assumption: "Unverified assumption",
  customer_validated: "Customer-validated",
};

/** Escape characters that would break Markdown table cells. */
function cell(v: string | number | null | undefined): string {
  if (v === null || v === undefined || v === "") return "—";
  return String(v).replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

export function renderMarkdown(c: ReportContent): string {
  const out: string[] = [];
  out.push(`# ${c.title}`, "");
  out.push(`*${REPORT_TYPES[c.type]} · Research date: ${c.researchDate} · Generated: ${c.generatedAt.slice(0, 16).replace("T", " ")} UTC*`, "");
  if (c.headline) out.push(`> **${c.headline}**`, "");
  out.push("## Executive summary", "", c.executiveSummary || "Insufficient evidence.", "");
  out.push("## Key findings", "");
  if (c.keyFindings.length === 0) out.push("- Insufficient evidence to state key findings.");
  for (const f of c.keyFindings) {
    const refs = f.citations.length ? ` ${f.citations.map((n) => `[${n}]`).join("")}` : "";
    out.push(`- ${f.text} *(${BASIS_LABEL[f.basis]})*${refs}`);
  }
  out.push("");
  for (const s of c.sections) {
    out.push(`## ${s.heading}`, "");
    if (s.body) out.push(s.body, "");
    if (s.bullets?.length) out.push(...s.bullets.map((b) => `- ${b}`), "");
    if (s.table && s.table.rows.length > 0) {
      out.push(`| ${s.table.columns.map(cell).join(" | ")} |`);
      out.push(`| ${s.table.columns.map(() => "---").join(" | ")} |`);
      for (const r of s.table.rows) out.push(`| ${r.map(cell).join(" | ")} |`);
      out.push("");
    }
  }
  out.push("## Commercial implications", "", ...(c.commercialImplications.length ? c.commercialImplications.map((x) => `- ${x}`) : ["- Insufficient evidence."]), "");
  out.push("## Risks and uncertainties", "", ...(c.risks.length ? c.risks.map((x) => `- ${x}`) : ["- None recorded."]), "");
  out.push("## Recommended next actions", "");
  if (c.nextActions.length === 0) out.push("- No actions recorded.");
  c.nextActions.forEach((a, i) => out.push(`${i + 1}. **${a.action}**${a.priority ? ` _(priority: ${a.priority})_` : ""}${a.rationale ? ` — ${a.rationale}` : ""}`));
  out.push("");
  if (c.caveats.length) out.push("## Caveats", "", ...c.caveats.map((x) => `- ${x}`), "");
  out.push("## Evidence and citations", "");
  if (c.citations.length === 0) out.push("No source citations are attached to this report.");
  for (const ct of c.citations) {
    const meta = [ct.publisher, ct.publishedAt ? `published ${ct.publishedAt.slice(0, 10)}` : null, ct.retrievedAt ? `retrieved ${ct.retrievedAt.slice(0, 10)}` : null, ct.evidenceType ? BASIS_LABEL[ct.evidenceType] : null]
      .filter(Boolean)
      .join(" · ");
    out.push(`${ct.n}. ${ct.url ? `[${ct.title ?? ct.url}](${ct.url})` : (ct.title ?? "Source")}${meta ? ` — ${meta}` : ""}`);
    if (ct.extract) out.push(`   > "${ct.extract.replace(/\s+/g, " ").slice(0, 400)}"`);
  }
  out.push("", "---", "_Scores, matrix positions and financial figures are estimates. Opportunities are not validated until confirmed by customer evidence._");
  return out.join("\n");
}

/** RFC 4180 CSV with formula-injection protection. */
export function toCsv(columns: string[], rows: (string | number | boolean | null | undefined)[][]): string {
  const esc = (v: string | number | boolean | null | undefined) => {
    if (v === null || v === undefined) return "";
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [columns.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\r\n");
}

export class CitationBook {
  private list: Citation[] = [];
  private byEvidence = new Map<string, number>();
  add(c: Omit<Citation, "n">): number {
    if (c.evidenceId && this.byEvidence.has(c.evidenceId)) return this.byEvidence.get(c.evidenceId)!;
    const n = this.list.length + 1;
    this.list.push({ ...c, n });
    if (c.evidenceId) this.byEvidence.set(c.evidenceId, n);
    return n;
  }
  get(evidenceId: string): number | undefined {
    return this.byEvidence.get(evidenceId);
  }
  all(): Citation[] {
    return this.list;
  }
}
