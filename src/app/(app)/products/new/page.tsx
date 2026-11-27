import { requireSession } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { Card, CardContent, Notice, PageHeader } from "@/components/ui/primitives";
import { StageBadge } from "@/components/common/badges";
import { NewBlueprintForm } from "./form";

export default async function NewBlueprintPage({ searchParams }: { searchParams: Promise<{ opportunity?: string }> }) {
  const s = await requireSession();
  const { opportunity } = await searchParams;
  const supabase = await createUserClient();
  const { data: opps } = await supabase.from("mi_opportunities").select("id, name, validation_stage").eq("org_id", s.org.id).eq("archived", false).order("name");
  const selected = (opps ?? []).find((o) => o.id === opportunity);
  return (
    <>
      <PageHeader title="New product blueprint" description="Start from an opportunity (fields are pre-filled from its research) or from scratch." />
      <Card className="max-w-2xl">
        <CardContent className="flex flex-col gap-3">
          {selected && !["validated", "productised", "scaling"].includes(selected.validation_stage) ? (
            <Notice tone="warning">This opportunity is at stage <StageBadge stage={selected.validation_stage} />. Productising before customer validation risks building something nobody pays for.</Notice>
          ) : null}
          <NewBlueprintForm opportunities={(opps ?? []).map((o) => ({ id: o.id, name: o.name }))} initialOpportunity={selected?.id ?? ""} initialName={selected ? selected.name.slice(0, 120) : ""} />
        </CardContent>
      </Card>
    </>
  );
}
