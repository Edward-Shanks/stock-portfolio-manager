"use client";

import { useState } from "react";
import { ArrowUpFromLine } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatTimestamp } from "@/lib/reports-format";
import type { ExportFormat } from "@/lib/reports-export";
import { cn } from "@/lib/utils";

export function ExportCard({
  name,
  description,
  formats,
  lastGenerated,
  actionLabel = "Generate",
  onGenerate,
}: {
  name: string;
  description: string;
  formats: ExportFormat[];
  lastGenerated?: string | null;
  actionLabel?: string;
  onGenerate: (format: ExportFormat) => Promise<void>;
}) {
  const [format, setFormat] = useState<ExportFormat>(formats[0]);
  const [busy, setBusy] = useState(false);

  return (
    <article className="flex h-full flex-col rounded-2xl border border-border/60 bg-card/80 p-6 shadow-sm transition-shadow hover:shadow-md">
      <div className="flex items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10 text-amber-700 dark:text-amber-300">
          <ArrowUpFromLine className="h-4 w-4" />
        </span>
        <h3 className="font-heading text-base font-semibold">{name}</h3>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">{description}</p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {formats.map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFormat(f)}
            className={cn(
              "rounded-full border px-2 py-0.5 text-[11px] font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
              format === f
                ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                : "border-border text-muted-foreground"
            )}
          >
            {f}
          </button>
        ))}
      </div>
      <p className="mt-3 text-[11px] text-muted-foreground">
        Last generated {formatTimestamp(lastGenerated)}
      </p>
      <p className="mt-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">Export</p>
      <Button
        className="mt-4 w-full bg-amber-600 text-white hover:bg-amber-600/90"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await onGenerate(format);
            toast.success(`${name} downloaded`);
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Export failed");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Generating…" : actionLabel}
      </Button>
    </article>
  );
}
