"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { riskMath } from "@/lib/trade-lab";
import { formatINR, formatNumber } from "@/lib/utils";

export type PlanDraft = {
  ticker: string;
  company: string;
  entry: number;
  stop: number;
  target: number;
};

export function PlanDrawer({
  draft,
  onClose,
  onSave,
}: {
  draft: PlanDraft | null;
  onClose: () => void;
  onSave: (plan: { quantity: number; riskRupees: number; entry: number; stop: number; target: number }) => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [entry, setEntry] = useState(draft ? String(draft.entry) : "");
  const [stop, setStop] = useState(draft ? String(draft.stop) : "");
  const [target, setTarget] = useState(draft ? String(draft.target) : "");
  const [quantity, setQuantity] = useState("1");
  const [risk, setRisk] = useState("");

  useEffect(() => {
    if (!draft) return;
    const previous = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const focusable = () =>
      [...(panel?.querySelectorAll<HTMLElement>('button:not([disabled]), input, [tabindex]:not([tabindex="-1"])') || [])].filter(
        (el) => el.offsetParent !== null
      );
    focusable()[0]?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, [draft, onClose]);

  if (!draft) return null;

  const entryN = Number(entry);
  const stopN = Number(stop);
  const targetN = Number(target);
  const qtyN = Number(quantity);
  const math = riskMath(entryN, stopN, targetN, Number.isFinite(qtyN) ? qtyN : 0);

  const applyRisk = (value: string) => {
    setRisk(value);
    const budget = Number(value);
    if (!Number.isFinite(budget) || math.perShare <= 0) return;
    setQuantity(String(Math.max(1, Math.floor(budget / math.perShare))));
  };

  return (
    <div className="fixed inset-0 z-50">
      <button type="button" className="absolute inset-0 bg-black/40" aria-label="Close plan setup" onClick={onClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="plan-drawer-title"
        className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-card shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border/40 px-4 py-3">
          <div>
            <p id="plan-drawer-title" className="font-heading text-lg font-semibold">
              Plan {draft.ticker}
            </p>
            <p className="text-xs text-muted-foreground">{draft.company || "—"}</p>
          </div>
          <button
            type="button"
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Close plan setup"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
          <Field label="Entry" value={entry} onChange={setEntry} />
          <Field label="Stop" value={stop} onChange={setStop} />
          <Field label="Target" value={target} onChange={setTarget} />
          <Field label="Quantity" value={quantity} onChange={setQuantity} />
          <Field label="Risk budget ₹" value={risk} onChange={applyRisk} />
          <p className="text-xs tabular-nums text-muted-foreground">
            Entry {formatINR(entryN)} · Stop {formatINR(stopN)} · Target {formatINR(targetN)}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Stat label="Risk to reward" value={math.rr != null && Number.isFinite(math.rr) ? formatNumber(math.rr, 2) : "—"} />
            <Stat label="Rupee risk" value={formatINR(math.rupeeRisk)} />
          </div>
        </div>
        <div className="border-t border-border/40 px-4 py-3">
          <Button
            type="button"
            onClick={() =>
              onSave({
                quantity: qtyN,
                riskRupees: math.rupeeRisk,
                entry: entryN,
                stop: stopN,
                target: targetN,
              })
            }
          >
            Save to Track
          </Button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="block text-xs text-muted-foreground">
      {label}
      <Input className="mt-1 tabular-nums" inputMode="decimal" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-muted/40 px-3 py-2">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="font-medium tabular-nums">{value}</p>
    </div>
  );
}
