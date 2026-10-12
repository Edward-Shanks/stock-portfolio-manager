"use client";

import Link from "next/link";
import { History } from "lucide-react";
import { cn } from "@/lib/utils";

function isRealIsin(value?: string | null) {
  return /^IN[A-Z0-9]{10}$/i.test((value || "").trim());
}

/** Additive link to broker-imported trade history (does not replace sell trade_history). */
export function BrokerHistoryLink({
  isin,
  symbol,
  className,
  label = "Broker history",
}: {
  isin?: string | null;
  symbol?: string | null;
  className?: string;
  label?: string;
}) {
  const realIsin = isRealIsin(isin) ? isin!.trim().toUpperCase() : null;
  const sym = symbol?.trim().toUpperCase() || null;
  if (!realIsin && !sym) return null;
  const href = `/reports/trading/${encodeURIComponent(realIsin || `SYM:${sym}`)}`;

  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] text-muted-foreground hover:bg-accent hover:text-foreground",
        className
      )}
      title="View imported broker trade history"
      onClick={(e) => e.stopPropagation()}
    >
      <History className="h-3 w-3" />
      {label}
    </Link>
  );
}
