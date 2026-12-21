"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Line, LineChart, ResponsiveContainer, Tooltip } from "recharts";
import { X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PriceBand } from "@/components/recommendations/price-band";
import { RecordSellDialog } from "@/components/holdings/record-sell-dialog";
import { addRecommendationToWatchlist } from "@/components/recommendations/signal-card";
import {
  STATUS_PILL,
  extraNumber,
  ruleTriggers,
  statusLabel,
} from "@/lib/recommendation-view";
import { formatINR, formatNumber, formatPct, pnlClass, cn } from "@/lib/utils";
import type { Holding, Recommendation } from "@/types";

type AnalystChart = { chart?: { date: string; close: number }[] };

function smaSeries(closes: number[], window = 20): (number | null)[] {
  return closes.map((_, index) => {
    if (index < window - 1) return null;
    const slice = closes.slice(index - window + 1, index + 1);
    return slice.reduce((sum, value) => sum + value, 0) / window;
  });
}

export function RecommendationDrawer({
  rec,
  holding,
  onClose,
}: {
  rec: Recommendation | null;
  holding?: Holding;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const qc = useQueryClient();
  const [note, setNote] = useState(holding?.notes || "");
  const [savingNote, setSavingNote] = useState(false);
  const [sellOpen, setSellOpen] = useState(false);
  const [buyQty, setBuyQty] = useState("");
  const [buyPrice, setBuyPrice] = useState("");
  const [savingBuy, setSavingBuy] = useState(false);

  const ticker = rec?.ticker || "";
  const chart = useQuery({
    queryKey: ["holding-sparkline", ticker, holding?.exchange],
    queryFn: () =>
      api.get<AnalystChart>(
        `/research/analyst/${encodeURIComponent(ticker)}?exchange=${encodeURIComponent(holding?.exchange || "NSE")}`
      ),
    enabled: !!rec && !!ticker,
    staleTime: 5 * 60_000,
    retry: 0,
  });

  useEffect(() => {
    if (!rec) return;
    const previous = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const focusable = () =>
      [...(panel?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])'
      ) || [])].filter((el) => el.offsetParent !== null);

    focusable()[0]?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (sellOpen) return;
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
  }, [rec, onClose, sellOpen]);

  if (!rec) return null;

  const closes = (chart.data?.chart || []).map((point) => point.close).filter((value) => Number.isFinite(value));
  const sma = smaSeries(closes);
  const points = closes.slice(-60).map((close, index, list) => {
    const sourceIndex = closes.length - list.length + index;
    return { close, sma20: sma[sourceIndex] };
  });
  const stop = extraNumber(rec, "stop_price");
  const target = extraNumber(rec, "target_price") ?? rec.recommended_sell_price;
  const suggested = rec.suggested_buy_qty != null ? Number(rec.suggested_buy_qty) : null;
  const ltp = holding?.current_price ?? null;
  const impactCapital = suggested != null && suggested > 0 && ltp != null ? suggested * ltp : null;

  const saveNote = async () => {
    if (!holding) return;
    setSavingNote(true);
    try {
      await api.patch(`/holdings/${holding.id}`, { notes: note.trim() || null });
      await qc.invalidateQueries({ queryKey: ["holdings"] });
      toast.success("Note saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save note");
    } finally {
      setSavingNote(false);
    }
  };

  const logBuy = async () => {
    if (!holding) return;
    const qty = Number(buyQty);
    const price = Number(buyPrice);
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price <= 0) {
      toast.error("Enter a valid buy quantity and price");
      return;
    }
    const nextQty = holding.quantity + qty;
    const nextAvg = (holding.quantity * holding.avg_buy_price + qty * price) / nextQty;
    setSavingBuy(true);
    try {
      await api.patch(`/holdings/${holding.id}`, { quantity: nextQty, avg_buy_price: nextAvg });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["holdings"] }),
        qc.invalidateQueries({ queryKey: ["recommendations"] }),
        qc.invalidateQueries({ queryKey: ["portfolio-summary"] }),
        qc.invalidateQueries({ queryKey: ["trades"] }),
      ]);
      toast.success(`Logged buy of ${formatNumber(qty, 0)} ${holding.ticker || ""}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not log buy");
    } finally {
      setSavingBuy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50">
      <button type="button" className="absolute inset-0 bg-black/40" aria-label="Close recommendation details" onClick={onClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="recommendation-drawer-title"
        className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-card shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border/40 px-4 py-3">
          <div>
            <p id="recommendation-drawer-title" className="font-heading text-lg font-semibold">
              {rec.ticker || "Holding"}
            </p>
            <p className="text-xs text-muted-foreground">{rec.company_name || "—"}</p>
          </div>
          <div className="flex items-center gap-2">
            <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-medium", STATUS_PILL[rec.status])}>
              {statusLabel(rec.status)}
            </span>
            <button
              type="button"
              className="rounded-lg p-1.5 text-muted-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Close details"
              onClick={onClose}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
          <section>
            <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Reasoning</h3>
            <p className="mt-1 text-sm leading-6">{rec.reasoning || "No reasoning recorded."}</p>
          </section>

          <section>
            <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Rule triggers</h3>
            <ul className="mt-2 space-y-1 text-sm">
              {ruleTriggers(rec, holding).map((trigger) => (
                <li key={trigger} className="rounded-xl bg-muted/40 px-3 py-1.5">
                  {trigger}
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Price band</h3>
            <PriceBand
              buy={rec.recommended_buy_price}
              ltp={ltp}
              sell={rec.recommended_sell_price}
              stop={stop}
              target={target}
              showZones
            />
          </section>

          <section>
            <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Trend</h3>
            <div className="mt-2 h-36">
              {chart.isLoading ? (
                <p className="text-xs text-muted-foreground">Loading sparkline…</p>
              ) : points.length > 1 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={points}>
                    <Tooltip
                      formatter={(value) => formatINR(Number(value))}
                      labelFormatter={() => ""}
                    />
                    <Line type="monotone" dataKey="close" stroke="var(--primary)" dot={false} strokeWidth={1.6} name="Close" />
                    <Line type="monotone" dataKey="sma20" stroke="var(--muted-foreground)" dot={false} strokeWidth={1.2} name="SMA20" connectNulls />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {extraNumber(rec, "sma20") != null ? `SMA20 ${formatINR(extraNumber(rec, "sma20"))}` : "Price history is unavailable."}
                </p>
              )}
            </div>
          </section>

          <section>
            <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Position impact</h3>
            <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
              <Impact label="Qty" value={holding ? formatNumber(holding.quantity, 0) : "—"} />
              <Impact label="Return" value={formatPct(holding?.pnl_percent)} className={pnlClass(holding?.pnl_percent)} />
              <Impact label="Suggested qty" value={suggested != null ? formatNumber(suggested, 0) : "—"} />
              <Impact label="Capital" value={impactCapital != null ? formatINR(impactCapital, 0) : "—"} />
              <Impact label="New avg" value={formatINR(rec.new_avg_price)} />
              <Impact label="New breakeven" value={formatPct(rec.new_breakeven_pct)} />
            </div>
          </section>

          <section className="space-y-2">
            <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Log a trade</h3>
            <div className="grid grid-cols-2 gap-2">
              <Input aria-label="Buy quantity" inputMode="decimal" placeholder="Buy qty" value={buyQty} onChange={(e) => setBuyQty(e.target.value)} />
              <Input aria-label="Buy price" inputMode="decimal" placeholder="Buy price" value={buyPrice} onChange={(e) => setBuyPrice(e.target.value)} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" onClick={logBuy} disabled={savingBuy || !holding}>
                Log buy
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setSellOpen(true)} disabled={!holding}>
                Log sell
              </Button>
            </div>
          </section>

          <section className="space-y-2">
            <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Note</h3>
            <textarea
              aria-label="Holding note"
              className="min-h-20 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <Button type="button" size="sm" variant="outline" onClick={saveNote} disabled={savingNote || !holding}>
              Save note
            </Button>
          </section>
        </div>

        <div className="flex flex-wrap gap-2 border-t border-border/40 px-4 py-3">
          <Button type="button" size="sm" variant="outline" onClick={() => addRecommendationToWatchlist(rec, holding)}>
            Add to watchlist
          </Button>
          {ticker ? (
            <Link
              href={`/stock/${encodeURIComponent(ticker)}?exchange=${encodeURIComponent(holding?.exchange || "NSE")}`}
              className="inline-flex h-7 items-center rounded-2xl px-3 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Open chart
            </Link>
          ) : null}
        </div>
      </div>
      <RecordSellDialog holding={holding || null} open={sellOpen} onClose={() => setSellOpen(false)} />
    </div>
  );
}

function Impact({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className="rounded-xl bg-muted/40 px-3 py-2">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className={cn("font-medium tabular-nums", className)}>{value}</p>
    </div>
  );
}
