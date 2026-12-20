"use client";

import { cn } from "@/lib/utils";

export type ChipStatus = "success" | "partial" | "failed" | "ready" | "pending";

const LABEL: Record<ChipStatus, string> = {
  success: "Success",
  partial: "Partial",
  failed: "Failed",
  ready: "Ready",
  pending: "Pending",
};

export function StatusChip({
  status,
  label,
}: {
  status: ChipStatus;
  label?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium",
        status === "success" || status === "ready"
          ? "bg-gain/15 text-gain"
          : status === "partial" || status === "pending"
            ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
            : "bg-loss/15 text-loss"
      )}
    >
      {label || LABEL[status]}
    </span>
  );
}
