"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function ValueFlash({
  value,
  className,
  children,
}: {
  value: string | number | null | undefined;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span key={String(value ?? "")} className={cn("value-flash", className)}>
      {children}
    </span>
  );
}
