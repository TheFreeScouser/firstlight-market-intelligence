import Link from "next/link";

/**
 * Market attractiveness heatmap: rows = markets, columns = scoring criteria,
 * cells = mean effective criterion score across the market's opportunities.
 * Unknown cells are shown hatched, not coloured as zero.
 */
export function Heatmap({
  rows,
  columns,
}: {
  rows: { id: string; label: string; href: string; values: (number | null)[] }[];
  columns: { key: string; label: string }[];
}) {
  if (rows.length === 0) return <p className="py-8 text-center text-xs text-muted">Research a market to populate the heatmap.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-0.5 text-xs">
        <thead>
          <tr>
            <th className="text-left font-medium text-muted" />
            {columns.map((c) => <th key={c.key} className="px-1 pb-1 text-center text-[10px] font-medium leading-tight text-muted">{c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="max-w-48 truncate pr-2"><Link href={r.href} className="hover:text-accent">{r.label}</Link></td>
              {r.values.map((v, i) => (
                <td
                  key={i}
                  title={v === null ? "Insufficient evidence" : `${v.toFixed(1)}/10`}
                  className="h-7 min-w-12 rounded-sm text-center tabular"
                  style={
                    v === null
                      ? { background: "repeating-linear-gradient(45deg, var(--surface-2), var(--surface-2) 4px, var(--border) 4px, var(--border) 5px)", color: "var(--muted)" }
                      : { background: `color-mix(in srgb, var(--accent) ${Math.round((v / 10) * 85 + 5)}%, var(--surface))`, color: v >= 6 ? "#fff" : "var(--foreground)" }
                  }
                >
                  {v === null ? "?" : v.toFixed(1)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
