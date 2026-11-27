/**
 * Optional email delivery of alerts via Resend (configurable provider).
 * Only alert titles/summaries are emailed; no customer personal data.
 */
import type { AdminClient } from "@/lib/supabase/admin";
import { parseSettings } from "@/lib/settings";

const SEVERITY_RANK = { info: 0, warning: 1, critical: 2 } as const;

export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.ALERT_EMAIL_FROM);
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export async function deliverAlertEmails(admin: AdminClient): Promise<number> {
  if (!emailConfigured()) return 0;
  const { data: settingsRows } = await admin.from("mi_settings").select("*");
  let sent = 0;
  for (const row of settingsRows ?? []) {
    const settings = parseSettings(row as never);
    if (!settings.email.enabled || settings.email.recipients.length === 0) continue;
    const minRank = SEVERITY_RANK[settings.email.minSeverity];
    const { data: alerts } = await admin
      .from("mi_alerts")
      .select("id, title, body, severity, created_at")
      .eq("org_id", row.org_id)
      .is("emailed_at", null)
      .gte("created_at", new Date(Date.now() - 2 * 86_400_000).toISOString())
      .order("created_at")
      .limit(25);
    const toSend = (alerts ?? []).filter((a) => SEVERITY_RANK[a.severity] >= minRank);
    if (toSend.length === 0) continue;
    const appUrl = process.env.APP_URL ?? "";
    const html = `<h2>FirstLight Market Intelligence — ${toSend.length} alert(s)</h2><ul>${toSend
      .map((a) => `<li><strong>[${escapeHtml(a.severity)}] ${escapeHtml(a.title)}</strong><br/>${escapeHtml(a.body).replace(/\n/g, "<br/>")}</li>`)
      .join("")}</ul><p><a href="${escapeHtml(appUrl)}/watchlists">Open alerts</a></p>`;
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.RESEND_API_KEY}` },
      body: JSON.stringify({ from: process.env.ALERT_EMAIL_FROM, to: settings.email.recipients, subject: `Market intelligence: ${toSend[0].title}${toSend.length > 1 ? ` (+${toSend.length - 1} more)` : ""}`, html }),
    });
    if (res.ok) {
      await admin.from("mi_alerts").update({ emailed_at: new Date().toISOString() }).in("id", toSend.map((a) => a.id));
      await admin.from("mi_api_usage").insert({ org_id: row.org_id, provider: "resend", kind: "email", operation: "alert_digest", cost_gbp: 0 });
      sent += toSend.length;
    }
  }
  return sent;
}
