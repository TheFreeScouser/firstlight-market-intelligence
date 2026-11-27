import { describe, expect, it } from "vitest";
import { renderReportHtml } from "@/lib/reports/render-html";
import { renderMarkdown, toCsv, CitationBook, type ReportContent } from "@/lib/reports/content";

describe("report rendering safety", () => {
  it("escapes raw HTML and blocks javascript: links from untrusted text", () => {
    const html = renderReportHtml('Quote: <script>alert(1)</script> <img src=x onerror=alert(1)> [click](javascript:alert(1)) [ok](https://www.gov.uk/x)');
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
    expect(html).not.toContain('href="javascript');
    expect(html).toContain('href="https://www.gov.uk/x"');
    expect(html).toContain('rel="noopener noreferrer nofollow"');
  });
});

describe("report content", () => {
  const base: ReportContent = {
    type: "opportunity_assessment",
    title: "T",
    researchDate: "2026-11-27",
    generatedAt: "2026-11-27T10:00:00.000Z",
    executiveSummary: "",
    keyFindings: [],
    sections: [{ heading: "Table", table: { columns: ["A|B", "C"], rows: [["x|y", null]] } }],
    commercialImplications: [],
    risks: [],
    nextActions: [],
    citations: [],
    caveats: [],
  };
  it("includes every required section and says Insufficient evidence where empty", () => {
    const md = renderMarkdown(base);
    for (const h of ["## Executive summary", "## Key findings", "## Commercial implications", "## Risks and uncertainties", "## Recommended next actions", "## Evidence and citations", "Research date: 2026-11-27"]) {
      expect(md).toContain(h);
    }
    expect(md).toContain("Insufficient evidence");
    expect(md).toContain("x\\|y");
  });
  it("deduplicates citations by evidence id", () => {
    const b = new CitationBook();
    const a = b.add({ evidenceId: "e1", title: "a", url: "https://a", publisher: null, publishedAt: null, retrievedAt: null, evidenceType: "verified_fact", extract: null });
    const c = b.add({ evidenceId: "e1", title: "a", url: "https://a", publisher: null, publishedAt: null, retrievedAt: null, evidenceType: "verified_fact", extract: null });
    expect(a).toBe(c);
    expect(b.all()).toHaveLength(1);
  });
  it("produces CSV with quoting and formula-injection protection", () => {
    const csv = toCsv(["a", "b"], [['=HYPERLINK("x")', 'He said "hi", ok'], [null, 3]]);
    expect(csv).toBe('a,b\r\n"\'=HYPERLINK(""x"")","He said ""hi"", ok"\r\n,3');
  });
});
