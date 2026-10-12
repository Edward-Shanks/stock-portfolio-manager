"use client";

import Link from "next/link";
import { CheckCircle2, Loader2, X, XCircle } from "lucide-react";
import { useImportProgressStore } from "@/store/import-progress-store";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function ImportProgressBanner() {
  const jobs = useImportProgressStore((s) => s.jobs);
  const dismissJob = useImportProgressStore((s) => s.dismissJob);

  if (jobs.length === 0) return null;

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[min(100vw-2rem,22rem)] flex-col gap-2">
      {jobs.map((job) => {
        const processed = job.done + job.failed + job.skipped;
        const pending = Math.max(0, job.total - processed);
        const pct = job.total > 0 ? Math.min(100, Math.round((processed / job.total) * 100)) : 0;
        const running = job.status === "running";

        return (
          <div
            key={job.id}
            className="pointer-events-auto rounded-2xl border border-border/60 bg-card/95 p-4 shadow-xl backdrop-blur-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  {running ? (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />
                  ) : job.status === "completed" ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-gain" />
                  ) : (
                    <XCircle className="h-4 w-4 shrink-0 text-loss" />
                  )}
                  <p className="truncate text-sm font-medium text-foreground">{job.label}</p>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {running
                    ? `Uploading ${processed} of ${job.total} · ${pending} pending`
                    : job.message ||
                      (job.status === "completed"
                        ? `Done — ${job.done} uploaded`
                        : "Import failed")}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 w-7 shrink-0 p-0"
                onClick={() => dismissJob(job.id)}
                aria-label="Dismiss"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>

            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className={cn(
                  "h-full rounded-full transition-all duration-300",
                  job.status === "error"
                    ? "bg-loss"
                    : job.status === "completed"
                      ? "bg-gain"
                      : "bg-primary"
                )}
                style={{ width: `${pct}%` }}
              />
            </div>

            <div className="mt-2 flex items-center justify-between text-[11px] tabular-nums text-muted-foreground">
              <span>
                {job.done} ok
                {job.failed > 0 ? ` · ${job.failed} failed` : ""}
                {job.skipped > 0 ? ` · ${job.skipped} skipped` : ""}
              </span>
              <span>{pct}%</span>
            </div>

            {!running && (
              <Link
                href="/reports?tab=import"
                className="mt-2 inline-block text-[11px] text-primary hover:underline"
                onClick={() => dismissJob(job.id)}
              >
                Open Reports / Import
              </Link>
            )}
          </div>
        );
      })}
    </div>
  );
}
