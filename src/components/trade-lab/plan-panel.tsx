"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatINR, formatNumber, cn } from "@/lib/utils";
import type { ScreenerResult, SwingCard } from "@/types";

export function PlanPanel({
  shortlist,
  swing,
  stopPct,
  maxHold,
  bias,
  building,
  onStopPct,
  onMaxHold,
  onBias,
  onBuild,
  onPlan,
}: {
  shortlist: ScreenerResult[];
  swing: SwingCard[];
  stopPct: number;
  maxHold: number;
  bias: string;
  building: boolean;
  onStopPct: (value: number) => void;
  onMaxHold: (value: number) => void;
  onBias: (value: string) => void;
  onBuild: () => void;
  onPlan: (ticker: string) => void;
}) {
  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-card/70 p-4 shadow-sm shadow-black/5">
        <p className="text-sm text-muted-foreground">
          Swing plan for the shortlist: buy zone, stop, and +2% / +3% / +5% targets. Limits stay at 40 tickers.
        </p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="text-xs text-muted-foreground">
            Stop %
            <Input
              className="mt-1 w-24 tabular-nums"
              type="number"
              min={0.5}
              max={8}
              step={0.5}
              aria-label="Swing stop percent"
              value={stopPct}
              onChange={(event) => onStopPct(Number(event.target.value) || 2.5)}
            />
          </label>
          <label className="text-xs text-muted-foreground">
            Max hold days
            <Input
              className="mt-1 w-24 tabular-nums"
              type="number"
              min={1}
              max={15}
              aria-label="Maximum hold days"
              value={maxHold}
              onChange={(event) => onMaxHold(Number(event.target.value) || 7)}
            />
          </label>
          <label className="text-xs text-muted-foreground">
            Bias
            <select
              className="mt-1 h-9 rounded-xl border border-border/70 bg-background px-3 text-sm"
              aria-label="Filter swing bias"
              value={bias}
              onChange={(event) => onBias(event.target.value)}
            >
              <option value="">All</option>
              <option value="LONG">LONG only</option>
              <option value="WAIT">WAIT only</option>
              <option value="AVOID">AVOID only</option>
            </select>
          </label>
          <Button type="button" onClick={onBuild} disabled={building || shortlist.length === 0}>
            {building ? "Building plans…" : "Build swing plans"}
          </Button>
        </div>
      </section>

      {swing.length === 0 ? (
        <div className="rounded-2xl bg-card/70 px-6 py-10 text-center shadow-sm shadow-black/5">
          <p className="font-heading text-base font-semibold">No swing plans yet</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {shortlist.length ? "Build swing plans for the current shortlist." : "Screen candidates in Discover first."}
          </p>
        </div>
      ) : (
        <div className="grid gap-3">
          {swing.map((card) => (
            <article key={card.ticker} className="rounded-2xl bg-card/70 p-4 shadow-sm shadow-black/5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-heading text-base font-semibold">{card.ticker}</h3>
                    <span className="rounded-full border border-border/70 px-2 py-0.5 text-[11px] font-medium">{card.bias}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">{card.company || "—"}</p>
                </div>
                <p className="text-sm tabular-nums">{formatINR(card.ltp)}</p>
              </div>
              {card.error ? (
                <p className="mt-2 text-sm text-muted-foreground">{card.error}</p>
              ) : (
                <>
                  <p className="mt-2 text-sm">{card.action}</p>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                    <Metric label="Buy zone" value={`${formatINR(card.buy_zone_low)}–${formatINR(card.buy_zone_high)}`} />
                    <Metric label="Entry" value={formatINR(card.planned_entry)} />
                    <Metric label="Stop" value={formatINR(card.stop_loss)} />
                    <Metric label="RSI" value={formatNumber(card.rsi_14, 1)} />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {(card.targets || []).map((target) => (
                      <span key={target.label} className="rounded-xl border border-border/60 px-2.5 py-1 text-xs tabular-nums">
                        {target.label} {formatINR(target.price)}
                      </span>
                    ))}
                  </div>
                </>
              )}
              <Button type="button" size="sm" variant="outline" className="mt-3" onClick={() => onPlan(card.ticker)}>
                Plan setup
              </Button>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className={cn("tabular-nums")}>{value}</p>
    </div>
  );
}
