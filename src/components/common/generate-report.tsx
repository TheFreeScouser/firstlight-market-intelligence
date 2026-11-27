"use client";

import { useRouter } from "next/navigation";
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { useServerAction } from "./use-action";
import { generateReport } from "@/app/(app)/reports/actions";

export function GenerateReportButton(props: { type: string; marketId?: string; opportunityId?: string; blueprintId?: string; label: string }) {
  const router = useRouter();
  const { pending, run } = useServerAction();
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() =>
        run(
          () => generateReport({ type: props.type as never, marketId: props.marketId, opportunityId: props.opportunityId, blueprintId: props.blueprintId }),
          "Report generated",
          (r) => {
            if (r.ok && r.data) router.push(`/reports/${r.data}`);
          },
        )
      }
    >
      <FileText />
      {pending ? "Generating…" : props.label}
    </Button>
  );
}
