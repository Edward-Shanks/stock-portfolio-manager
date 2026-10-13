"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, History, RefreshCw, X } from "lucide-react";
import { api } from "@/lib/api";
import { useBrokerInstrument } from "@/hooks/use-broker-trades";
import {
  analyzeStockTrades,
  buildAiRecommendation,
  normalizeCombinedTrades,
} from "@/lib/trade-analytics";
import type { TradeHistory } from "@/types";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/watchlist/stock-detail/empty-state";
import {
  KpiCard,
  KpiSection,
  moneyOrDash,
  qtyOrDash,
} from "@/components/watchlist/stock-detail/kpi-card";
import { RecommendationPanel } from "@/components/watchlist/stock-detail/recommendation-panel";
import { TradeLedgerTable } from "@/components/watchlist/stock-detail/trade-ledger-table";
import { formatINR, formatPct, pnlClass, cn } from "@/lib/utils";

export type WatchlistHistoryStock = {
  ticker: string;
  companyName?: string | null;
  isin?: string | null;
  ltp?: number | null;
  dayChangePercent?: number | null;
  recommendedBuyPrice?: number | null;
  recommendedSellPrice?: number | null;
};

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
  const loading = broker.isLoading || portalTrades.isLoading;
  const holdingsTrades = portalTrades.data || [];
  const brokerData = broker.data;

  const { ledger, kpis, ai } = useMemo(() => {
    const trades = normalizeCombinedTrades({
      brokerTimeline: brokerData?.timeline,
      portalTrades: holdingsTrades,
    });
    const analyzed = analyzeStockTrades(trades, {
      ltp: stock.ltp,
      costBasis: "weighted_average",
    });
    const histBuyPrices =
      brokerData?.timeline
        ?.filter((t) => (t.side || "").toUpperCase() === "BUY")
        .map((t) => t.price) || [];
    const histSellPrices =
      brokerData?.timeline
        ?.filter((t) => (t.side || "").toUpperCase() === "SELL")
        .map((t) => t.price) || [];
    const aiRec = buildAiRecommendation({
      ltp: stock.ltp,
      avgBuyPrice: analyzed.kpis.avgBuyPrice ?? analyzed.kpis.openAvgCost,
      openQty: analyzed.kpis.openQty,
      recommendedBuy: stock.recommendedBuyPrice,
      recommendedSell: stock.recommendedSellPrice,
      historyBuyLow: histBuyPrices.length ? Math.min(...histBuyPrices) : null,
      historyBuyHigh: histBuyPrices.length ? Math.max(...histBuyPrices) : null,
      historySellLow: histSellPrices.length ? Math.min(...histSellPrices) : null,
      historySellHigh: histSellPrices.length ? Math.max(...histSellPrices) : null,
    });
    return { ledger: analyzed.ledger, kpis: analyzed.kpis, ai: aiRec };
  }, [
    brokerData,
    holdingsTrades,
    stock.ltp,
    stock.recommendedBuyPrice,
    stock.recommendedSellPrice,
  ]);

  const retryQuotes = () => {
    void broker.refetch();
    void portalTrades.refetch();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-5">
      <button
        type="button"
        className="absolute inset-0 bg-black/55 backdrop-blur-sm"
        aria-label="Close stock detail"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="wl-stock-dialog-title"
        className="relative z-10 flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-border/60 bg-card shadow-2xl"
      >
        <header className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 border-b border-border/50 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,auto)_minmax(0,1fr)] sm:px-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 shrink-0 text-primary" />
              <h2
                id="wl-stock-dialog-title"
                className="font-heading truncate text-xl font-semibold"
              >
                {ticker}
              </h2>
            </div>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {stock.companyName || "Stock detail"}
              {isRealIsin(stock.isin) ? ` · ${stock.isin}` : ""}
              {" · "}
              This account · Broker + Manual holdings + Portal sells
            </p>
          </div>

          <div className="flex flex-col items-center justify-center px-2 text-center sm:px-4">
            {stock.ltp == null ? (
              <div className="flex flex-col items-center gap-1">
                <p className="text-sm font-medium text-muted-foreground">LTP unavailable</p>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-[11px]"
                  onClick={retryQuotes}
                >
                  <RefreshCw className="h-3 w-3" /> Retry
                </Button>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-baseline justify-center gap-x-2 gap-y-0.5">
                  <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                    LTP
                  </span>
                  <span className="font-heading text-2xl font-semibold tabular-nums tracking-tight sm:text-3xl">
                    {formatINR(stock.ltp)}
                  </span>
                  {stock.dayChangePercent != null && (
                    <span
                      className={cn(
                        "text-sm font-medium tabular-nums",
                        pnlClass(stock.dayChangePercent)
                      )}
                    >
                      {formatPct(stock.dayChangePercent, 2)}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-[10px] uppercase tracking-[0.12em] text-muted-foreground/80">
                  Live market data
                </p>
              </>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              className="rounded-lg p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
              onClick={onClose}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {kpis.reconciliationWarnings.length > 0 && (
          <div className="flex items-start gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-200 sm:px-5">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <div className="space-y-0.5">
              {kpis.reconciliationWarnings.map((w) => (
                <p key={w}>{w}</p>
              ))}
            </div>
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="grid min-h-full gap-0 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
            {/* LEFT — KPI panel */}
            <div className="space-y-5 border-b border-border/50 p-4 sm:p-5 lg:border-b-0 lg:border-r">
              <KpiSection title="Position & P&L">
                <KpiCard
                  label="Last bought"
                  value={moneyOrDash(kpis.lastBuyPrice)}
                  source="All trade history"
                  loading={loading}
                />
                <KpiCard
                  label="Last sell"
                  value={moneyOrDash(kpis.lastSellPrice)}
                  source="All trade history"
                  loading={loading}
                />
                <KpiCard
                  label="Realized P&L"
                  value={moneyOrDash(kpis.realizedPnl, 0)}
                  tone={kpis.realizedPnl}
                  source="Weighted avg cost · this account"
                  loading={loading}
                />
                <KpiCard
                  label="Unrealized P&L"
                  value={
                    kpis.unrealizedPnl == null && kpis.openQty > 0 && stock.ltp == null
                      ? "NA"
                      : moneyOrDash(kpis.unrealizedPnl, 0)
                  }
                  tone={kpis.unrealizedPnl}
                  sub={
                    kpis.openQty > 0 && kpis.openAvgCost != null
                      ? `Open ${qtyOrDash(kpis.openQty)} @ ${formatINR(kpis.openAvgCost)}`
                      : "No open quantity"
                  }
                  source="(LTP − avg buy) × open qty"
                  loading={loading}
                />
                <KpiCard
                  label="Total P&L"
                  value={moneyOrDash(kpis.totalPnl, 0)}
                  tone={kpis.totalPnl}
                  source="Realized + unrealized"
                  loading={loading}
                />
                <KpiCard
                  label="Open qty"
                  value={qtyOrDash(kpis.openQty)}
                  source="Bought − sold"
                  loading={loading}
                />
              </KpiSection>

              <KpiSection title="Buy Summary">
                <KpiCard
                  label="Total bought qty"
                  value={qtyOrDash(kpis.buyQty)}
                  source="All trade history"
                  loading={loading}
                />
                <KpiCard
                  label="Average buy"
                  value={moneyOrDash(kpis.avgBuyPrice)}
                  source="Total buy value ÷ qty"
                  loading={loading}
                />
                <KpiCard
                  label="Total buy value"
                  value={moneyOrDash(kpis.buyValue, 0)}
                  source="Broker + portal"
                  loading={loading}
                />
                <KpiCard
                  label="Buy trades"
                  value={loading ? "…" : String(kpis.buyTradeCount)}
                  source="This account"
                  loading={loading}
                />
              </KpiSection>

              <KpiSection title="Sell Summary">
                <KpiCard
                  label="Total sold qty"
                  value={qtyOrDash(kpis.sellQty)}
                  source="All trade history"
                  loading={loading}
                />
                <KpiCard
                  label="Average sell"
                  value={moneyOrDash(kpis.avgSellPrice)}
                  source="Total sell value ÷ qty"
                  loading={loading}
                />
                <KpiCard
                  label="Total sell value"
                  value={moneyOrDash(kpis.sellValue, 0)}
                  source="Broker + portal"
                  loading={loading}
                />
                <KpiCard
                  label="Sell trades"
                  value={loading ? "…" : String(kpis.sellTradeCount)}
                  source="This account"
                  loading={loading}
                />
              </KpiSection>

              <RecommendationPanel ai={ai} loading={loading} />

              {!loading && kpis.includedTradeCount === 0 && (
                <EmptyState
                  title="No trade history yet"
                  description="Import a trading file, use Holdings → Add holding, or record a sell from Holdings."
                />
              )}
            </div>

            {/* RIGHT — Trade ledger */}
            <div className="flex min-h-[420px] flex-col p-4 sm:p-5">
              <TradeLedgerTable rows={ledger} loading={loading} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
