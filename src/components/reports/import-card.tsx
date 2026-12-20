"use client";

import { useRef, useState, type ReactNode } from "react";
import { ArrowDownToLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatFileSize } from "@/lib/reports-format";

const MAX_BYTES = 10 * 1024 * 1024;

export function ImportCard({
  icon,
  title,
  description,
  templateHref,
  accept,
  acceptLabel,
  requiredHint,
  details,
  primaryLabel,
  onFile,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  templateHref?: string;
  accept: string;
  acceptLabel: string;
  requiredHint: string;
  details: ReactNode;
  primaryLabel: string;
  onFile: (file: File) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const take = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_BYTES) {
      setError(`File is ${formatFileSize(file.size)}. Limit is ${formatFileSize(MAX_BYTES)}.`);
      return;
    }
    const lower = file.name.toLowerCase();
    const allowed = accept
      .split(",")
      .map((part) => part.trim().toLowerCase())
      .filter((part) => part.startsWith("."));
    if (allowed.length && !allowed.some((ext) => lower.endsWith(ext))) {
      setError(`Use ${acceptLabel}.`);
      return;
    }
    setError(null);
    onFile(file);
  };

  return (
    <article className="flex h-full flex-col rounded-2xl border border-border/60 bg-card/80 p-6 shadow-sm transition-shadow hover:shadow-md">
      <div className="flex items-center gap-2 text-sky-700 dark:text-sky-300">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/10">
          {icon}
        </span>
        <h2 className="font-heading text-lg font-semibold text-foreground">{title}</h2>
      </div>
      <p className="mt-3 text-sm text-muted-foreground">{description}</p>
      {templateHref && (
        <a
          href={templateHref}
          download
          className="mt-2 inline-flex w-fit text-xs font-medium text-primary hover:underline focus-visible:ring-3 focus-visible:ring-ring/40"
        >
          Download template
        </a>
      )}
      <p className="mt-2 text-[11px] text-muted-foreground">
        {acceptLabel} · max {formatFileSize(MAX_BYTES)} · {requiredHint}
      </p>

      <div
        tabIndex={0}
        role="button"
        aria-label={`Drop or browse ${title} file`}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          take(e.dataTransfer.files?.[0]);
        }}
        onPaste={(e) => {
          const file = e.clipboardData.files?.[0];
          if (file) {
            e.preventDefault();
            take(file);
            return;
          }
          const text = e.clipboardData.getData("text");
          if (text.includes(",")) {
            e.preventDefault();
            take(new File([text], `${title.toLowerCase().replace(/\s+/g, "-")}-pasted.csv`, { type: "text/csv" }));
          }
        }}
        onClick={() => inputRef.current?.click()}
        className={cn(
          "mt-4 flex min-h-[140px] cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed px-4 py-6 text-center outline-none",
          "focus-visible:ring-3 focus-visible:ring-ring/40",
          dragOver ? "border-sky-500 bg-sky-500/10" : "border-border hover:bg-accent/40"
        )}
      >
        <ArrowDownToLine className="h-6 w-6 text-sky-600 dark:text-sky-300" />
        <span className="text-sm">Drop a file, click to browse, or paste</span>
        <span className="text-[11px] text-muted-foreground">Import · cool accent</span>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          take(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {error && <p className="mt-2 text-xs text-loss">{error}</p>}

      <Button className="mt-4 w-full" onClick={() => inputRef.current?.click()}>
        {primaryLabel}
      </Button>

      <button
        type="button"
        className="mt-3 text-left text-xs font-medium text-muted-foreground underline-offset-2 hover:underline focus-visible:ring-3 focus-visible:ring-ring/40"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        What&apos;s required?
      </button>
      {open && <div className="mt-2 text-xs leading-relaxed text-muted-foreground">{details}</div>}
    </article>
  );
}
