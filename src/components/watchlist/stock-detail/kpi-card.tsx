"use client";

import type { ReactNode } from "react";
import { cn, formatINR, formatNumber, pnlClass } from "@/lib/utils";

export function KpiCard({
  label,
  value,
  sub,
  source,
  tone,
  loading,
}: {
  label: string;
  value: string;
  sub?: string;
  source?: string;
  tone?: number | null;
  loading?: boolean;
}) {
  return (
    <div className="rounded-xl border border-border/50 bg-muted/15 px-3 py-2.5">
      <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      {loading ? (
        <div className="mt-1.5 h-6 w-24 animate-pulse rounded bg-muted/50" />
      ) : (
        <p
          className={cn(
            "mt-0.5 text-base font-semibold tabular-nums sm:text-lg",
            tone != null && tone !== 0 ? pnlClass(tone) : "text-foreground"
          )}
        >
          {value}
        </p>
      )}
      {sub && !loading && (
        <p className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">{sub}</p>
      )}
      {source && (
        <p className="mt-1 text-[10px] text-muted-foreground/80">{source}</p>
      )}
    </div>
  );
}

export function KpiSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-2">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </h3>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{children}</div>
    </section>
  );
}

export function moneyOrDash(v: number | null | undefined, decimals = 2) {
  if (v == null || Number.isNaN(v)) return "—";
  return formatINR(v, decimals);
}

export function qtyOrDash(v: number | null | undefined) {
  if (v == null || Number.isNaN(v)) return "—";
  return formatNumber(v, 0);
}
