import { Download } from "lucide-react";
import { buttonVariants } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

/** File download from an API route (a plain anchor, not client-side navigation). */
export function ExportLink({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <a href={href} download className={cn(buttonVariants({ variant: "outline" }), className)}>
      <Download />
      {children}
    </a>
  );
}
