"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input, NativeSelect } from "@/components/ui/primitives";
import { useServerAction } from "@/components/common/use-action";
import { createBlueprint } from "../actions";

export function NewBlueprintForm({ opportunities, initialOpportunity, initialName }: { opportunities: { id: string; name: string }[]; initialOpportunity: string; initialName: string }) {
  const router = useRouter();
  const [opp, setOpp] = useState(initialOpportunity);
  const [name, setName] = useState(initialName);
  const { pending, run } = useServerAction();
  return (
    <>
      <Field label="From opportunity (optional)">
        <NativeSelect value={opp} onChange={(e) => { setOpp(e.target.value); if (!name) setName(opportunities.find((o) => o.id === e.target.value)?.name.slice(0, 120) ?? ""); }}>
          <option value="">— From scratch —</option>
          {opportunities.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </NativeSelect>
      </Field>
      <Field label="Product name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Practice Document Autopilot" /></Field>
      <Button variant="accent" disabled={pending || name.trim().length < 3} onClick={() => run(() => createBlueprint(opp || null, name), "Blueprint created", (r) => { if (r.ok && r.data) router.push(`/products/${r.data}`); })}>
        Create blueprint
      </Button>
    </>
  );
}
