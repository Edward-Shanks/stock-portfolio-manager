import { statusMeta } from "@/lib/status";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const meta = statusMeta(status);
  return (
    <Badge className={cn(meta.className, className)} title={meta.description}>
      {meta.label}
    </Badge>
  );
}
