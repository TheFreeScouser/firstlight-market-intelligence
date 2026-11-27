"use client";

import { useState } from "react";
import { useServerAction } from "@/components/common/use-action";
import { Button, Field, Input, NativeSelect, Textarea } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/interactive";
import { STAGE_LABELS, VALIDATION_STAGES } from "@/lib/domain/validation";
import { addOpportunityNote, changeStage, setUserScore, updateMatrixPosition } from "../actions";

export function ScoreAdjust({ opportunityId, criterionKey, label, current }: { opportunityId: string; criterionKey: string; label: string; current: number | null }) {
  const [open, setOpen] = useState(false);
  const [score, setScore] = useState(current === null ? "" : String(current));
  const [why, setWhy] = useState("");
  const { pending, run } = useServerAction();
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title={`Adjust: ${label}`}
      description="Your adjusted score is kept separately from the AI estimate and recorded in the audit trail."
      trigger={<Button size="sm" variant="ghost" className="text-accent">Adjust</Button>}
    >
      <div className="flex flex-col gap-3">
        <Field label="Your score (0–10, blank = clear adjustment)">
          <Input type="number" min={0} max={10} step={0.5} value={score} onChange={(e) => setScore(e.target.value)} />
        </Field>
        <Field label="Reason (required)"><Textarea value={why} onChange={(e) => setWhy(e.target.value)} placeholder="e.g. Three practices confirmed they pay £300/month for a workaround" /></Field>
        <Button
          disabled={pending}
          onClick={() => run(() => setUserScore(opportunityId, criterionKey, score === "" ? null : Number(score), why), "Score saved", (r) => r.ok && setOpen(false))}
        >
          Save adjustment
        </Button>
      </div>
    </Dialog>
  );
}

export function StageControl({ opportunityId, stage }: { opportunityId: string; stage: string }) {
  const [to, setTo] = useState(stage);
  const [override, setOverride] = useState("");
  const [needsOverride, setNeedsOverride] = useState(false);
  const { pending, run } = useServerAction();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <NativeSelect value={to} onChange={(e) => setTo(e.target.value)} aria-label="Validation stage">
          {[...VALIDATION_STAGES, "rejected" as const].map((s) => <option key={s} value={s}>{STAGE_LABELS[s]}</option>)}
        </NativeSelect>
        <Button
          variant="outline"
          disabled={pending || to === stage}
          onClick={() =>
            run(() => changeStage(opportunityId, to, needsOverride ? override : undefined), "Stage updated", (r) => {
              if (!r.ok && r.code === "needs_override") setNeedsOverride(true);
              if (r.ok) setNeedsOverride(false);
            })
          }
        >
          Move
        </Button>
      </div>
      {needsOverride ? (
        <Field label="Override justification (recorded)" hint="Validation gates are not met. A high score alone is not validation.">
          <Textarea value={override} onChange={(e) => setOverride(e.target.value)} />
        </Field>
      ) : null}
    </div>
  );
}

export function NoteForm({ opportunityId }: { opportunityId: string }) {
  const [note, setNote] = useState("");
  const { pending, run } = useServerAction();
  return (
    <div className="flex gap-2">
      <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note to the timeline…" />
      <Button variant="outline" disabled={pending || !note.trim()} onClick={() => run(() => addOpportunityNote(opportunityId, note), "Note added", (r) => r.ok && setNote(""))}>Add</Button>
    </div>
  );
}

export function MatrixAdjust({ opportunityId, ease, money, profit }: { opportunityId: string; ease: number | null; money: number | null; profit: number | null }) {
  const [open, setOpen] = useState(false);
  const [e, setE] = useState(ease === null ? "" : String(ease));
  const [m, setM] = useState(money === null ? "" : String(money));
  const [p, setP] = useState(profit === null ? "" : String(profit));
  const { pending, run } = useServerAction();
  return (
    <Dialog open={open} onOpenChange={setOpen} title="Adjust matrix position" description="Positions are estimates. Your values replace the AI estimate." trigger={<Button size="sm" variant="ghost" className="text-accent">Adjust</Button>}>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Ease (0–10)"><Input type="number" min={0} max={10} step={0.5} value={e} onChange={(x) => setE(x.target.value)} /></Field>
        <Field label="Money (0–10)"><Input type="number" min={0} max={10} step={0.5} value={m} onChange={(x) => setM(x.target.value)} /></Field>
        <Field label="Annual profit £"><Input type="number" min={0} step={1000} value={p} onChange={(x) => setP(x.target.value)} /></Field>
      </div>
      <Button className="mt-3" disabled={pending} onClick={() => run(() => updateMatrixPosition(opportunityId, e === "" ? null : Number(e), m === "" ? null : Number(m), p === "" ? null : Number(p)), "Updated", (r) => r.ok && setOpen(false))}>Save</Button>
    </Dialog>
  );
}
