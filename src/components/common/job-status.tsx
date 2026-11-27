import { Badge, type BadgeTone } from "@/components/ui/primitives";

const TONES: Record<string, BadgeTone> = {
  queued: "info",
  awaiting_approval: "warning",
  running: "accent",
  succeeded: "positive",
  failed: "negative",
  cancelled: "neutral",
  paused: "warning",
};

const LABELS: Record<string, string> = {
  queued: "Queued",
  awaiting_approval: "Awaiting approval",
  running: "Running",
  succeeded: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
  paused: "Paused",
};

export function JobStatusBadge({ status }: { status: string }) {
  return <Badge tone={TONES[status] ?? "neutral"}>{LABELS[status] ?? status}</Badge>;
}
