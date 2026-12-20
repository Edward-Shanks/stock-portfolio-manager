"use client";

import { useMasterStatus } from "@/hooks/use-portfolio";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCount } from "@/lib/reports-format";
import { cn } from "@/lib/utils";

export function StatusStrip({ className }: { className?: string }) {
  const master = useMasterStatus();
  if (master.isLoading) {
    return <Skeleton className={cn("h-7 w-56", className)} />;
  }
  const ready = !!master.data?.ready;
  const count = master.data?.count;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium",
        ready
          ? "border-gain/30 bg-gain/10 text-gain"
          : "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
        className
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", ready ? "bg-gain" : "bg-amber-500")} />
      NSE Master: {ready ? "Ready" : "Not loaded"}
      {count != null ? ` · ${formatCount(count)} stocks` : ""}
    </span>
  );
}
