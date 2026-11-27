"use client";

import { useTransition } from "react";
import { switchOrganisation } from "@/app/(app)/shell-actions";

export function OrgSwitcher({ current, options }: { current: string; options: { id: string; name: string; isDemo: boolean }[] }) {
  const [pending, start] = useTransition();
  if (options.length <= 1) return <div className="truncate px-2 text-xs font-medium">{options[0]?.name}</div>;
  return (
    <select
      aria-label="Workspace"
      className="h-7 w-full rounded border border-border bg-surface px-1.5 text-xs"
      value={current}
      disabled={pending}
      onChange={(e) => start(() => switchOrganisation(e.target.value))}
    >
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}{o.isDemo ? " (demo data)" : ""}
        </option>
      ))}
    </select>
  );
}
