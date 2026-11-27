import { requireSession } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { Sidebar } from "@/components/shell/sidebar";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { SignOutButton } from "@/components/shell/sign-out";
import { OrgSwitcher } from "@/components/shell/org-switcher";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await requireSession();
  const supabase = await createUserClient();
  const { count } = await supabase.from("mi_alerts").select("id", { count: "exact", head: true }).eq("org_id", s.org.id).is("read_at", null);
  const footer = (
    <div className="flex flex-col gap-2">
      <OrgSwitcher current={s.org.id} options={s.memberships.map((m) => ({ id: m.org.id, name: m.org.name, isDemo: m.org.is_demo }))} />
      <div className="flex items-center justify-between gap-1">
        <div className="min-w-0 px-2">
          <div className="truncate text-xs font-medium">{s.displayName ?? s.email}</div>
          <div className="text-[10px] uppercase tracking-wide text-muted">{s.role}</div>
        </div>
        <div className="flex items-center">
          <ThemeToggle />
          <SignOutButton compact />
        </div>
      </div>
    </div>
  );
  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <Sidebar unreadAlerts={count ?? 0} footer={footer} />
      <main className="min-w-0 flex-1">
        {s.org.is_demo ? (
          <div className="border-b border-warning/30 bg-warning-soft px-4 py-1.5 text-center text-xs font-medium text-warning">
            DEMO WORKSPACE — sample data for testing only. It is not genuine research and is kept separate from your real workspace.
          </div>
        ) : null}
        <div className="mx-auto w-full max-w-[1500px] px-4 py-5 lg:px-6">{children}</div>
      </main>
    </div>
  );
}
