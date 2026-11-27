"use client";

import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button, Field, Input, NativeSelect, Textarea } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/interactive";
import { useServerAction } from "@/components/common/use-action";
import { deleteValidationRecord, saveValidationRecord } from "../actions";

export type FieldDef =
  | { name: string; label: string; type: "text" | "textarea" | "date" | "email"; required?: boolean; span?: boolean }
  | { name: string; label: string; type: "number"; required?: boolean; span?: boolean }
  | { name: string; label: string; type: "select"; options: [string, string][]; span?: boolean }
  | { name: string; label: string; type: "tristate"; span?: boolean }
  | { name: string; label: string; type: "checkbox"; span?: boolean };

type Table = "mi_customer_interviews" | "mi_validation_experiments" | "mi_commercial_proposals" | "mi_paid_pilots";

function toForm(fields: FieldDef[], initial: Record<string, unknown>) {
  const out: Record<string, string | boolean> = {};
  for (const f of fields) {
    const v = initial[f.name];
    if (f.type === "checkbox") out[f.name] = Boolean(v);
    else if (f.type === "tristate") out[f.name] = v === true ? "yes" : v === false ? "no" : "";
    else out[f.name] = v === null || v === undefined ? "" : String(v);
  }
  return out;
}

function fromForm(fields: FieldDef[], form: Record<string, string | boolean>) {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    const v = form[f.name];
    if (f.type === "number") out[f.name] = v === "" ? null : Number(v);
    else if (f.type === "checkbox") out[f.name] = Boolean(v);
    else if (f.type === "date") out[f.name] = v === "" ? undefined : v;
    else out[f.name] = v;
  }
  return out;
}

export function RecordDialog({ table, opportunityId, fields, initial, recordId, title, defaults }: { table: Table; opportunityId: string; fields: FieldDef[]; initial?: Record<string, unknown>; recordId?: string; title: string; defaults?: Record<string, unknown> }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(() => toForm(fields, initial ?? defaults ?? {}));
  const { pending, run } = useServerAction();
  return (
    <Dialog
      wide
      open={open}
      onOpenChange={(o) => { setOpen(o); if (o) setForm(toForm(fields, initial ?? defaults ?? {})); }}
      title={title}
      trigger={recordId ? <Button size="icon" variant="ghost" aria-label="Edit"><Pencil /></Button> : <Button size="sm" variant="outline"><Plus />{title}</Button>}
    >
      <div className="grid gap-3 md:grid-cols-2">
        {fields.map((f) => (
          <div key={f.name} className={f.span ? "md:col-span-2" : ""}>
            {f.type === "checkbox" ? (
              <label className="flex items-center gap-2 pt-5 text-sm"><input type="checkbox" checked={Boolean(form[f.name])} onChange={(e) => setForm((s) => ({ ...s, [f.name]: e.target.checked }))} />{f.label}</label>
            ) : (
              <Field label={f.label}>
                {f.type === "textarea" ? (
                  <Textarea value={String(form[f.name])} onChange={(e) => setForm((s) => ({ ...s, [f.name]: e.target.value }))} />
                ) : f.type === "select" ? (
                  <NativeSelect value={String(form[f.name])} onChange={(e) => setForm((s) => ({ ...s, [f.name]: e.target.value }))}>{f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</NativeSelect>
                ) : f.type === "tristate" ? (
                  <NativeSelect value={String(form[f.name])} onChange={(e) => setForm((s) => ({ ...s, [f.name]: e.target.value }))}><option value="">Unknown</option><option value="yes">Yes</option><option value="no">No</option></NativeSelect>
                ) : (
                  <Input type={f.type} value={String(form[f.name])} onChange={(e) => setForm((s) => ({ ...s, [f.name]: e.target.value }))} required={"required" in f ? f.required : undefined} />
                )}
              </Field>
            )}
          </div>
        ))}
      </div>
      <Button className="mt-4" variant="accent" disabled={pending} onClick={() => run(() => saveValidationRecord(table, opportunityId, fromForm(fields, form), recordId), "Saved", (r) => r.ok && setOpen(false))}>
        Save
      </Button>
    </Dialog>
  );
}

export function DeleteRecord({ table, opportunityId, recordId }: { table: Table; opportunityId: string; recordId: string }) {
  const { pending, run } = useServerAction();
  return (
    <Button size="icon" variant="ghost" aria-label="Delete" disabled={pending} onClick={() => { if (confirm("Delete this record?")) run(() => deleteValidationRecord(table, opportunityId, recordId), "Deleted"); }}>
      <Trash2 />
    </Button>
  );
}

const WTP: [string, string][] = [["unknown", "Unknown"], ["none", "None"], ["verbal_interest", "Verbal interest (not counted)"], ["strong_interest", "Strong interest"], ["committed", "Committed"]];

export const INTERVIEW_FIELDS: FieldDef[] = [
  { name: "interview_date", label: "Date", type: "date", required: true },
  { name: "organisation_name", label: "Organisation", type: "text", required: true },
  { name: "interviewee_name", label: "Contact name", type: "text" },
  { name: "interviewee_role", label: "Role", type: "text" },
  { name: "contact_email", label: "Email", type: "email" },
  { name: "contact_phone", label: "Phone", type: "text" },
  { name: "consent_recorded", label: "Consent to store contact details recorded (UK GDPR)", type: "checkbox", span: true },
  { name: "is_relevant", label: "Relevant customer (matches target segment)", type: "checkbox", span: true },
  { name: "problem_confirmed", label: "Problem confirmed?", type: "tristate" },
  { name: "problem_severity", label: "Severity (0–10)", type: "number" },
  { name: "problem_frequency", label: "Frequency", type: "text" },
  { name: "current_spend_gbp", label: "Current spending on problem (£/year)", type: "number" },
  { name: "existing_solution", label: "Existing solution / workaround", type: "text", span: true },
  { name: "budget_available", label: "Budget available?", type: "tristate" },
  { name: "has_buying_authority", label: "Buying authority?", type: "tristate" },
  { name: "willingness_to_pay", label: "Willingness to pay (demonstrated)", type: "select", options: WTP },
  { name: "pricing_feedback", label: "Pricing feedback", type: "textarea", span: true },
  { name: "notes", label: "Notes (past behaviour, quotes)", type: "textarea", span: true },
];

export const EXPERIMENT_FIELDS: FieldDef[] = [
  { name: "kind", label: "Type", type: "select", options: [["customer_discovery", "Customer discovery"], ["mvp", "MVP"], ["pricing", "Pricing experiment"], ["landing_page", "Landing page / offer test"], ["pilot", "Pilot"], ["other", "Other"]] },
  { name: "status", label: "Status", type: "select", options: [["planned", "Planned"], ["running", "Running"], ["passed", "Passed"], ["failed", "Failed"], ["inconclusive", "Inconclusive"]] },
  { name: "hypothesis", label: "Hypothesis (we believe…)", type: "textarea", span: true },
  { name: "method", label: "Method (build)", type: "textarea", span: true },
  { name: "success_metric", label: "Success metric (measure)", type: "text", span: true },
  { name: "started_at", label: "Started", type: "date" },
  { name: "ended_at", label: "Ended", type: "date" },
  { name: "result", label: "Result", type: "textarea", span: true },
  { name: "learning", label: "Validated learning", type: "textarea", span: true },
];

export const PROPOSAL_FIELDS: FieldDef[] = [
  { name: "customer_name", label: "Customer", type: "text", required: true },
  { name: "status", label: "Status", type: "select", options: [["draft", "Draft"], ["sent", "Sent"], ["accepted", "Accepted"], ["rejected", "Rejected"], ["expired", "Expired"]] },
  { name: "build_value_gbp", label: "Build value (£)", type: "number" },
  { name: "monthly_retainer_gbp", label: "Monthly retainer (£)", type: "number" },
  { name: "sent_at", label: "Sent", type: "date" },
  { name: "deposit_gbp", label: "Deposit received (£)", type: "number" },
  { name: "letter_of_intent", label: "Letter of intent received", type: "checkbox", span: true },
  { name: "rejection_reason", label: "Reason for rejection", type: "textarea", span: true },
  { name: "notes", label: "Notes", type: "textarea", span: true },
];

export const PILOT_FIELDS: FieldDef[] = [
  { name: "customer_name", label: "Customer", type: "text", required: true },
  { name: "fee_gbp", label: "Pilot fee (£)", type: "number", required: true },
  { name: "status", label: "Status", type: "select", options: [["planned", "Planned"], ["active", "Active"], ["completed", "Completed"], ["cancelled", "Cancelled"]] },
  { name: "outcome", label: "Outcome", type: "select", options: [["pending", "Pending"], ["successful", "Successful implementation"], ["unsuccessful", "Unsuccessful"]] },
  { name: "delivery_hours", label: "Delivery hours", type: "number" },
  { name: "delivery_cost_gbp", label: "Delivery cost (£)", type: "number" },
  { name: "start_date", label: "Start", type: "date" },
  { name: "end_date", label: "End", type: "date" },
  { name: "notes", label: "Notes", type: "textarea", span: true },
];
