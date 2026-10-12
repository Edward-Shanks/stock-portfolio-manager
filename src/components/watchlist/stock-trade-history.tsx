"use client";

import { useQuery } from "@tanstack/react-query";
import { History, Sparkles, TrendingUp, X } from "lucide-react";
import { api } from "@/lib/api";
import { useBrokerInstrument } from "@/hooks/use-broker-trades";
import type { TradeHistory } from "@/types";
import { formatINR, formatNumber, formatPct, pnlClass, cn } from "@/lib/utils";

export type WatchlistHistoryStock = {
  ticker: string;
  companyName?: string | null;
  isin?: string | null;
  ltp?: number | null;
  dayChangePercent?: number | null;
  recommendedBuyPrice?: number | null;
  recommendedSellPrice?: number | null;
};

/** NSE/BSE ISIN like INE509F01029 — not BSE scrip codes (530843.0). */
function isRealIsin(value?: string | null) {
  return /^IN[A-Z0-9]{10}$/i.test((value || "").trim());
}

function brokerLookupKey(isin?: string | null, ticker?: string | null) {
  const i = (isin || "").trim().toUpperCase();
  if (isRealIsin(i)) return i;
  const t = ticker?.trim();
  return t ? t.toUpperCase() : i || null;
}

export function StockTradeHistoryPanel({
  stock,
  onClose,
}: {
  stock: WatchlistHistoryStock;
  onClose: () => void;
}) {
  const ticker = stock.ticker;
  const brokerKey = brokerLookupKey(stock.isin, ticker);

  const portalTrades = useQuery({
    queryKey: ["trades", ticker],
    queryFn: () =>
      api.get<TradeHistory[]>(`/trades?ticker=${encodeURIComponent(ticker)}&limit=100`),
    enabled: !!ticker,
  });

  const broker = useBrokerInstrument(brokerKey, { symbol: ticker });
  const sells = portalTrades.data || [];
  const brokerData = broker.data;
  const brokerMissing =
    broker.isError || (!broker.isLoading && !brokerData && !!brokerKey);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        aria-label="Close history"
        onClick={onClose}
      />
      <aside className="relative z-10 flex h-full w-full max-w-lg flex-col border-l border-border/60 bg-card shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-border/50 px-4 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 shrink-0 text-primary" />
              <h2 className="font-heading truncate text-lg font-semibold">{ticker}</h2>
            </div>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {stock.companyName || "Stock detail"}
              {stock.isin ? ` · ${stock.isin}` : ""}
            </p>
          </div>
          <button
            type="button"
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
          {/* LTP */}
          <section className="rounded-xl border border-border/50 bg-muted/20 px-3 py-3">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
              Current LTP
            </p>
            <div className="mt-1 flex flex-wrap items-baseline gap-2">
              <p className="text-2xl font-semibold tabular-nums">{formatINR(stock.ltp)}</p>
              {stock.dayChangePercent != null && (
                <span className={cn("text-sm tabular-nums", pnlClass(stock.dayChangePercent))}>
                  {formatPct(stock.dayChangePercent, 2)}
                </span>
              )}
            </div>
          </section>

          {/* Market / range analytics recs (watchlist “AI” columns) */}
          <section>
            <div className="mb-2 flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              <h3 className="text-sm font-semibold">Recommended buy / sell</h3>
            </div>
            <p className="mb-2 text-[11px] text-muted-foreground">
              From range analytics (targets &amp; dips vs recent price history).
            </p>
            <div className="grid grid-cols-2 gap-2">
              <RecCard
                label="Rec. buy"
                price={stock.recommendedBuyPrice}
                ltp={stock.ltp}
                tone="buy"
              />
              <RecCard
                label="Rec. sell"
                price={stock.recommendedSellPrice}
                ltp={stock.ltp}
                tone="sell"
              />
            </div>
          </section>

          {/* History-based recs from imported trading file */}
          <section>
            <div className="mb-2 flex items-center gap-2">
              <TrendingUp className="h-3.5 w-3.5 text-primary" />
              <h3 className="text-sm font-semibold">From your trading history</h3>
            </div>
            {broker.isLoading && (
              <p className="text-xs text-muted-foreground">Loading broker trades…</p>
            )}
            {brokerMissing && (
              <p className="text-xs text-muted-foreground">
                No imported broker trades for this stock yet. Import a trading file under Reports
                → Import data.
              </p>
            )}
            {brokerData && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                  <MiniStat label="Avg buy" value={formatINR(brokerData.avg_buy_price)} />
                  <MiniStat label="Avg sell" value={formatINR(brokerData.avg_sell_price)} />
                  <MiniStat label="Open qty" value={formatNumber(brokerData.open_qty, 0)} />
                  <MiniStat
                    label="Realized"
                    value={formatINR(brokerData.realized_pnl, 0)}
                    tone={brokerData.realized_pnl}
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {brokerData.recommendations.disclaimer}
                </p>
                <ul className="space-y-2">
                  {brokerData.recommendations.suggestions.map((s, i) => (
                    <li
                      key={i}
                      className="rounded-xl border border-border/50 bg-muted/20 px-3 py-2.5"
                    >
                      <p className="text-sm font-medium">
                        {s.label}
                        {s.price != null && (
                          <span className="ml-1.5 font-normal tabular-nums text-muted-foreground">
                            ~{formatINR(s.price)}
                            {s.low != null && s.high != null
                              ? ` (${formatINR(s.low)}–${formatINR(s.high)})`
                              : ""}
                          </span>
                        )}
                      </p>
                      <p className="mt-1 text-[11px] text-muted-foreground">{s.reasoning}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* Broker trade timeline — dates from trading-file "Execution date and time" */}
          <section>
            <h3 className="mb-2 text-sm font-semibold">Broker trade history</h3>
            <p className="mb-2 text-[11px] text-muted-foreground">
              Execution date and time from your trading file (this account only).
            </p>
            {broker.isLoading && (
              <p className="text-xs text-muted-foreground">Loading timeline…</p>
            )}
            {brokerData && brokerData.timeline.length === 0 && (
              <p className="text-xs text-muted-foreground">No executions recorded.</p>
            )}
            {brokerData && brokerData.timeline.length > 0 && (
              <ul className="space-y-2">
                {brokerData.timeline.map((p, i) => (
                  <li
                    key={`${p.exchange_order_id}-${i}`}
                    className="rounded-xl border border-border/50 bg-muted/20 px-3 py-2.5 text-sm"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          "rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider",
                          p.side === "SELL" ? "bg-loss/15 text-loss" : "bg-gain/15 text-gain"
                        )}
                      >
                        {p.side}
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {p.executed_at
                          ? new Date(p.executed_at).toLocaleString("en-IN", {
                              dateStyle: "medium",
                              timeStyle: "short",
                            })
                          : "—"}
                      </span>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <p className="text-muted-foreground">Qty</p>
                        <p className="font-medium tabular-nums">
                          {formatNumber(p.quantity, 0)}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Price</p>
                        <p className="font-medium tabular-nums">{formatINR(p.price)}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">{p.exchange}</p>
                        <p className="font-medium tabular-nums">
                          Pos {formatNumber(p.position_after, 0)}
                        </p>
                      </div>
                    </div>
                    {p.realized_pnl != null && (
                      <p className={cn("mt-1.5 text-[11px] tabular-nums", pnlClass(p.realized_pnl))}>
                        Realized {formatINR(p.realized_pnl, 0)}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Portal holdings sells (secondary) */}
          <section>
            <h3 className="mb-2 text-sm font-semibold">Portal sell records</h3>
            <p className="mb-2 text-[11px] text-muted-foreground">
              Sells recorded from Holdings (separate from broker file import).
            </p>
            {portalTrades.isLoading && (
              <p className="text-xs text-muted-foreground">Loading…</p>
            )}
            {!portalTrades.isLoading && sells.length === 0 && (
              <p className="text-xs text-muted-foreground">No portal sells for this ticker.</p>
            )}
            <ul className="space-y-2">
              {sells.map((t) => (
                <li
                  key={t.id}
                  className="rounded-xl border border-border/50 bg-muted/20 px-3 py-2.5 text-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md bg-loss/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-loss">
                      {t.side}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {t.created_at
                        ? new Date(t.created_at).toLocaleString("en-IN", {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })
                        : "—"}
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <p className="text-muted-foreground">Qty</p>
                      <p className="font-medium tabular-nums">{formatNumber(t.quantity, 2)}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Sell price</p>
                      <p className="font-medium tabular-nums">{formatINR(t.price)}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Avg buy</p>
                      <p className="font-medium tabular-nums">{formatINR(t.avg_buy_price)}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">P&amp;L</p>
                      <p className={cn("font-medium tabular-nums", pnlClass(t.pnl))}>
                        {formatINR(t.pnl, 0)}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </aside>
    </div>
  );
}

function RecCard({
  label,
  price,
  ltp,
  tone,
}: {
  label: string;
  price: number | null | undefined;
  ltp: number | null | undefined;
  tone: "buy" | "sell";
}) {
  const pct =
    price != null && ltp != null && ltp !== 0 ? ((price - ltp) / ltp) * 100 : null;
  return (
    <div
      className={cn(
        "rounded-xl border px-3 py-2.5",
        tone === "buy" ? "border-gain/30 bg-gain/5" : "border-loss/30 bg-loss/5"
      )}
    >
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-0.5 text-lg font-semibold tabular-nums",
          tone === "buy" ? "text-gain" : "text-loss"
        )}
      >
        {formatINR(price)}
      </p>
      {pct != null && (
        <p className={cn("text-[11px] tabular-nums", pnlClass(pct))}>
          {formatPct(pct, 1)} vs LTP
        </p>
      )}
    </div>
  );
}

function MiniStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: number | null;
}) {
  return (
    <div className="rounded-lg border border-border/40 bg-background/40 px-2 py-1.5">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={cn("text-sm font-medium tabular-nums", tone != null && pnlClass(tone))}>
        {value}
      </p>
    </div>
  );
}
