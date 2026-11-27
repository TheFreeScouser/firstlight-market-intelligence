"use client";

import * as React from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Search } from "lucide-react";
import { Input, NativeSelect } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

export interface DataColumn {
  key: string;
  label: string;
  align?: "left" | "right";
  sortable?: boolean;
  className?: string;
}

export interface DataRow {
  id: string;
  cells: Record<string, React.ReactNode>;
  sort?: Record<string, string | number | null>;
  search?: string;
  filters?: Record<string, string>;
}

export interface DataFilter {
  key: string;
  label: string;
  options: string[];
}

export function DataTable({
  columns,
  rows,
  filters = [],
  initialSort,
  searchPlaceholder = "Search…",
  empty = "No records.",
  toolbar,
  initialFilters,
}: {
  columns: DataColumn[];
  rows: DataRow[];
  filters?: DataFilter[];
  initialSort?: { key: string; dir: "asc" | "desc" };
  searchPlaceholder?: string;
  empty?: React.ReactNode;
  toolbar?: React.ReactNode;
  initialFilters?: Record<string, string>;
}) {
  const [q, setQ] = React.useState("");
  const [active, setActive] = React.useState<Record<string, string>>(initialFilters ?? {});
  const [sort, setSort] = React.useState(initialSort ?? null);

  const visible = React.useMemo(() => {
    const needle = q.trim().toLowerCase();
    let out = rows.filter((r) => (!needle || (r.search ?? "").toLowerCase().includes(needle)) && Object.entries(active).every(([k, v]) => !v || r.filters?.[k] === v));
    if (sort) {
      out = [...out].sort((a, b) => {
        const av = a.sort?.[sort.key] ?? null;
        const bv = b.sort?.[sort.key] ?? null;
        if (av === bv) return 0;
        if (av === null) return 1; // unknowns last regardless of direction
        if (bv === null) return -1;
        const cmp = typeof av === "number" && typeof bv === "number" ? av - bv : String(av).localeCompare(String(bv));
        return sort.dir === "asc" ? cmp : -cmp;
      });
    }
    return out;
  }, [rows, q, active, sort]);

  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={searchPlaceholder} className="pl-7" aria-label="Search table" />
        </div>
        {filters.map((f) => (
          <NativeSelect key={f.key} className="w-auto min-w-36" value={active[f.key] ?? ""} onChange={(e) => setActive((s) => ({ ...s, [f.key]: e.target.value }))} aria-label={f.label}>
            <option value="">{f.label}: all</option>
            {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
          </NativeSelect>
        ))}
        <span className="ml-auto text-xs text-muted tabular">{visible.length} of {rows.length}</span>
        {toolbar}
      </div>
      <div className="w-full overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-surface-2/60">
            <tr>
              {columns.map((c) => {
                const isSorted = sort?.key === c.key;
                return (
                  <th key={c.key} className={cn("h-8 px-3 text-[11px] font-semibold uppercase tracking-wide text-muted whitespace-nowrap", c.align === "right" ? "text-right" : "text-left", c.className)}>
                    {c.sortable ? (
                      <button
                        className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
                        onClick={() => setSort((s) => (s?.key === c.key ? { key: c.key, dir: s.dir === "asc" ? "desc" : "asc" } : { key: c.key, dir: "desc" }))}
                      >
                        {c.label}
                        {isSorted ? sort!.dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" /> : <ArrowUpDown className="size-3 opacity-40" />}
                      </button>
                    ) : (
                      c.label
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.id} className="border-b border-border last:border-0 hover:bg-surface-2/50">
                {columns.map((c) => (
                  <td key={c.key} className={cn("px-3 py-2 align-top", c.align === "right" && "text-right tabular", c.className)}>
                    {r.cells[c.key]}
                  </td>
                ))}
              </tr>
            ))}
            {visible.length === 0 ? (
              <tr><td colSpan={columns.length} className="px-3 py-8 text-center text-sm text-muted">{empty}</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
