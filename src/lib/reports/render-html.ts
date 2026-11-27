import { Marked } from "marked";

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * Markdown → HTML for reports. Report text includes content from external
 * sources, so raw HTML is escaped and only http(s)/mailto links are allowed.
 */
const marked = new Marked({
  gfm: true,
  renderer: {
    html({ text }) {
      return escape(text);
    },
    link({ href, title, tokens }) {
      const label = this.parser.parseInline(tokens);
      if (!/^(https?:|mailto:)/i.test(href)) return label;
      return `<a href="${escape(href)}"${title ? ` title="${escape(title)}"` : ""} target="_blank" rel="noopener noreferrer nofollow">${label}</a>`;
    },
    image({ text }) {
      return escape(text ?? "");
    },
  },
});

export function renderReportHtml(md: string): string {
  return marked.parse(md, { async: false }) as string;
}
