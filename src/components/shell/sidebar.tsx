"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Bell, Boxes, Calculator, Compass, FileText, Grid2x2, LayoutDashboard, Lightbulb, Menu, Settings, Swords, TrendingUp, UserCheck, X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { NAV } from "./nav";
import { BrandLockup } from "./brand";

const ICONS = { Bell, Boxes, Calculator, Compass, FileText, Grid2x2, LayoutDashboard, Lightbulb, Settings, Swords, TrendingUp, UserCheck };

export function Sidebar({ unreadAlerts, footer }: { unreadAlerts: number; footer: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const nav = (
    <nav className="flex flex-1 flex-col gap-0.5 px-2 py-3" aria-label="Main">
      {NAV.map((item, i) => {
        const Icon = ICONS[item.icon];
        const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setOpen(false)}
            className={cn(
              "group flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] transition-colors",
              active ? "bg-accent-soft font-medium text-foreground" : "text-muted hover:bg-surface-2 hover:text-foreground",
            )}
          >
            <span className="w-4 text-right text-[10px] tabular text-muted/60">{i + 1}</span>
            <Icon className={cn("size-4", active ? "text-accent" : "")} />
            <span className="flex-1 truncate">{item.label}</span>
            {item.href === "/watchlists" && unreadAlerts > 0 ? (
              <span className="rounded bg-accent px-1.5 text-[10px] font-semibold text-white dark:text-[#18140d]">{unreadAlerts}</span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
  return (
    <>
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-border bg-surface px-3 py-2 lg:hidden">
        <BrandLockup />
        <button aria-label="Open navigation" className="rounded p-1.5 hover:bg-surface-2" onClick={() => setOpen(true)}>
          <Menu className="size-5" />
        </button>
      </div>
      {open ? <div className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={() => setOpen(false)} /> : null}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-60 flex-col border-r border-border bg-surface transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <BrandLockup />
          <button aria-label="Close navigation" className="rounded p-1 hover:bg-surface-2 lg:hidden" onClick={() => setOpen(false)}>
            <X className="size-4" />
          </button>
        </div>
        {nav}
        <div className="border-t border-border p-2">{footer}</div>
      </aside>
    </>
  );
}
