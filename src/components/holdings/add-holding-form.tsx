"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, Plus, Search, X } from "lucide-react";
import {
  searchMasterStocks,
  type MasterSearchHit,
} from "@/hooks/use-broker-trades";
import { useCreateHolding } from "@/hooks/use-portfolio";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatINR, formatNumber, cn } from "@/lib/utils";

function useDebounced(value: string, ms: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

export function AddHoldingForm({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const createMut = useCreateHolding();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<MasterSearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [selected, setSelected] = useState<MasterSearchHit | null>(null);
  const [qty, setQty] = useState("");
  const [avg, setAvg] = useState("");
  const [notes, setNotes] = useState("");
  const debounced = useDebounced(query.trim(), 220);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setHits([]);
    setSelected(null);
    setQty("");
    setAvg("");
    setNotes("");
  }, [open]);

  useEffect(() => {
    if (!open || selected || debounced.length < 1) {
      if (!selected) setHits([]);
      return;
    }
    let cancelled = false;
    setSearching(true);
    void searchMasterStocks(debounced, 12)
      .then((res) => {
        if (!cancelled) setHits(res);
      })
      .catch(() => {
        if (!cancelled) setHits([]);
      })
      .finally(() => {
        if (!cancelled) setSearching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debounced, open, selected]);

  if (!open) return null;

  const qtyN = Number(qty);
  const avgN = Number(avg);
  const validQty = Number.isFinite(qtyN) && qtyN > 0;
  const validAvg = Number.isFinite(avgN) && avgN > 0;
  const invested = validQty && validAvg ? qtyN * avgN : null;
  const canSave = !!selected && validQty && validAvg && !createMut.isPending;

  const pick = (hit: MasterSearchHit) => {
    setSelected(hit);
    setQuery(hit.symbol);
    setHits([]);
    setPanelOpen(false);
  };

  const submit = async () => {
    if (!selected || !canSave) {
      toast.error("Select a symbol and enter qty + average buy price");
      return;
    }
    try {
      const h = await createMut.mutateAsync({
        ticker: selected.symbol,
        isin: selected.isin,
        company_name: selected.name,
        exchange: selected.exchange || "NSE",
        sector: selected.sector || null,
        quantity: qtyN,
        avg_buy_price: avgN,
        notes: notes.trim() || null,
      });
      toast.success(
        `Saved ${h.ticker} · qty ${formatNumber(h.quantity, 2)} · invested ${formatINR(h.invested, 0)}`
      );
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to add holding");
    }
  };

  return (
    <Card className="border-primary/30">
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0 pb-3">
        <div>
          <CardTitle className="text-foreground">Add holding</CardTitle>
          <p className="mt-1 text-xs text-muted-foreground">
            Type a symbol — ISIN and company autofill from NSE master. Enter qty and avg
            buy; invested and live P&amp;L fill after save.
          </p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          <X className="h-4 w-4" />
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative sm:col-span-2">
            <Label className="text-xs text-muted-foreground">Symbol</Label>
            <div className="relative mt-1">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                className="pl-8"
                placeholder="Search symbol / ISIN / name…"
                value={query}
                onFocus={() => setPanelOpen(true)}
                onChange={(e) => {
                  setSelected(null);
                  setQuery(e.target.value);
                  setPanelOpen(true);
                }}
              />
            </div>
            {panelOpen && !selected && debounced.length >= 1 && (
              <div className="absolute z-30 mt-1 max-h-52 w-full overflow-auto rounded-lg border border-border bg-background shadow-md">
                {searching && (
                  <p className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Searching…
                  </p>
                )}
                {!searching && hits.length === 0 && (
                  <p className="px-3 py-2 text-xs text-muted-foreground">No master matches</p>
                )}
                {hits.map((h) => (
                  <button
                    key={h.isin}
                    type="button"
                    className="flex w-full flex-col items-start gap-0.5 px-3 py-2 text-left text-sm hover:bg-muted/60"
                    onClick={() => pick(h)}
                  >
                    <span className="font-medium">
                      {h.symbol} · {h.isin}
                    </span>
                    <span className="text-xs text-muted-foreground">{h.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <Label className="text-xs text-muted-foreground">ISIN</Label>
            <Input
              className="mt-1 font-mono text-xs"
              value={selected?.isin || ""}
              readOnly
              placeholder="Autofilled"
            />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">Company</Label>
            <Input
              className="mt-1"
              value={selected?.name || ""}
              readOnly
              placeholder="Autofilled"
            />
          </div>

          <div>
            <Label className="text-xs text-muted-foreground">Quantity</Label>
            <Input
              className="mt-1"
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              placeholder="e.g. 10"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
            />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">Avg buy price</Label>
            <Input
              className="mt-1"
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              placeholder="e.g. 189.96"
              value={avg}
              onChange={(e) => setAvg(e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <Label className="text-xs text-muted-foreground">Notes (optional)</Label>
            <Input
              className="mt-1"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional note"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-border/50 bg-muted/20 px-3 py-3">
          <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
            <div>
              <p className="text-[11px] uppercase text-muted-foreground">Exchange</p>
              <p className="font-medium">{selected?.exchange || "—"}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase text-muted-foreground">Invested</p>
              <p className="font-medium tabular-nums">
                {invested != null ? formatINR(invested, 0) : "—"}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase text-muted-foreground">Qty × Avg</p>
              <p className="font-medium tabular-nums text-muted-foreground">
                {validQty && validAvg
                  ? `${formatNumber(qtyN, 2)} × ${formatINR(avgN)}`
                  : "—"}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase text-muted-foreground">After save</p>
              <p className="text-xs text-muted-foreground">LTP, value, P&amp;L, targets</p>
            </div>
          </div>
          <Button type="button" disabled={!canSave} onClick={() => void submit()}>
            {createMut.isPending ? (
              <>
                <Loader2 className={cn("h-4 w-4 animate-spin")} /> Saving…
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" /> Save holding
              </>
            )}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
