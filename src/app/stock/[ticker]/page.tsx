"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowLeft, Loader2 } from "lucide-react";
import { api } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn, formatINR, formatMarketCap, formatNumber, pnlClass } from "@/lib/utils";

type ScoreBreakdown = { factor: string; points: number; meaning: string };
type ScoreBlock = { score: number; label: string; max: number; breakdown: ScoreBreakdown[] };

type AnalystReport = {
  ticker: string;
  company?: string | null;
  sector?: string | null;
  industry?: string | null;
  ltp?: number | null;
  disclaimer?: string;
  data_notes?: string[];
  decision: {
    bias: string;
    overall_score: number;
    overall_label: string;
    summary: string;
    buy_zone_low?: number;
    buy_zone_high?: number;
    planned_entry?: number;
    stop_loss?: number;
    targets?: { label: string; pct: number; price: number }[];
    why_buy_or_wait?: string[];
    cautions?: string[];
    when_to_buy?: string;
    when_to_sell?: string;
  };
  technicals: {
    indicators: Record<string, unknown>;
    returns_pct: Record<string, number | null>;
    levels: Record<string, unknown>;
    score: ScoreBlock;
  };
  fundamentals: {
    metrics: Record<string, unknown>;
    score: ScoreBlock;
  };
  peers: {
    ticker: string;
    company?: string | null;
    ltp?: number | null;
    pe_ratio?: number | null;
    return_1m_pct?: number | null;
    return_3m_pct?: number | null;
    market_cap_cr?: number | null;
  }[];
  shareholding?: {
    available?: boolean;
    latest_promoter_pct?: number | null;
    trend_flag?: string | null;
    error?: string;
  } | null;
  news: { title: string; source?: string; tone_hint?: string; link?: string; published?: string }[];
  chart: { date: string; close: number; high: number; low: number }[];
};

function BiasBadge({ bias }: { bias: string }) {
  const b = bias.toUpperCase();
  return (
    <span
      className={cn(
        "inline-flex rounded-md px-2 py-0.5 text-xs font-semibold uppercase",
        b === "LONG" && "bg-emerald-500/15 text-emerald-500",
        b === "WAIT" && "bg-amber-500/15 text-amber-500",
        b === "AVOID" && "bg-rose-500/15 text-rose-500"
      )}
    >
      {b}
    </span>
  );
}

function ScoreCard({ title, block }: { title: string; block: ScoreBlock }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center justify-between text-base text-foreground">
          <span>{title}</span>
          <span className="tabular-nums text-primary">
            {block.score}
            <span className="text-xs text-muted-foreground">/{block.max}</span>
          </span>
        </CardTitle>
        <p className="text-xs text-muted-foreground">{block.label}</p>
      </CardHeader>
      <CardContent className="space-y-2">
        {block.breakdown.map((b) => (
          <div key={b.factor} className="rounded-lg border border-border/50 px-3 py-2">
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="font-medium">{b.factor}</span>
              <span
                className={cn(
                  "tabular-nums text-xs font-semibold",
                  b.points > 0 && "text-gain",
                  b.points < 0 && "text-loss",
                  b.points === 0 && "text-muted-foreground"
                )}
              >
                {b.points > 0 ? `+${b.points}` : b.points}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">{b.meaning}</p>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function Metric({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-border/40 bg-muted/20 px-3 py-2">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-sm font-medium tabular-nums">{value ?? "—"}</p>
    </div>
  );
}

function AnalystContent() {
  const params = useParams();
  const search = useSearchParams();
  const ticker = String(params.ticker || "").toUpperCase();
  const exchange = search.get("exchange") || "NSE";

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["analyst", ticker, exchange],
    queryFn: () => api.get<AnalystReport>(`/research/analyst/${encodeURIComponent(ticker)}?exchange=${exchange}`),
    enabled: !!ticker,
    staleTime: 60_000,
  });

  const chartData = useMemo(() => data?.chart || [], [data]);

  if (!ticker) {
    return <p className="text-muted-foreground">Missing ticker</p>;
  }

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Building analyst report for {ticker}…
      </div>
    );
  }

  if (isError || !data) {
    return (
      <Card>
        <CardContent className="space-y-3 p-6">
          <p className="text-sm text-loss">
            {error instanceof Error ? error.message : "Failed to load analyst report"}
          </p>
          <Link
            href="/trade-lab?stage=plan"
            className="inline-flex h-8 items-center justify-center rounded-2xl border border-border px-3 text-sm hover:bg-muted"
          >
            Back to Trade Lab
          </Link>
        </CardContent>
      </Card>
    );
  }

  const m = data.fundamentals.metrics;
  const ind = data.technicals.indicators;
  const d = data.decision;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link
            href="/trade-lab?stage=plan"
            className="mb-2 inline-flex h-7 items-center gap-1 rounded-2xl px-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" /> Trade Lab
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-heading text-3xl tracking-tight">{data.ticker}</h1>
            <BiasBadge bias={d.bias} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {data.company}
            {(data.sector || data.industry) && (
              <> · {[data.sector, data.industry].filter(Boolean).join(" / ")}</>
            )}
          </p>
        </div>
        <div className="text-right">
          <p className="text-[11px] uppercase text-muted-foreground">LTP</p>
          <p className="font-heading text-2xl tabular-nums">{formatINR(data.ltp)}</p>
          <p className="text-xs text-muted-foreground">
            Overall {d.overall_score}/100 · {d.overall_label}
          </p>
        </div>
      </div>

      {data.disclaimer && (
        <p className="text-xs text-amber-600 dark:text-amber-400">{data.disclaimer}</p>
      )}

      {/* Decision */}
      <Card className="border-primary/30">
        <CardHeader>
          <CardTitle className="text-foreground">Analyst decision</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm leading-relaxed">{d.summary}</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Metric
              label="Buy zone"
              value={`${formatINR(d.buy_zone_low)} – ${formatINR(d.buy_zone_high)}`}
            />
            <Metric label="Plan entry" value={formatINR(d.planned_entry)} />
            <Metric label="Stop" value={<span className="text-loss">{formatINR(d.stop_loss)}</span>} />
            <Metric
              label="Book ladder"
              value={(d.targets || []).map((t) => t.label).join(" · ") || "—"}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {(d.targets || []).map((t) => (
              <div key={t.label} className="rounded-lg bg-emerald-500/10 px-3 py-1.5">
                <p className="text-[10px] text-muted-foreground">{t.label}</p>
                <p className="font-medium tabular-nums text-gain">{formatINR(t.price)}</p>
              </div>
            ))}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <p className="mb-1 text-xs font-medium uppercase text-muted-foreground">When to buy</p>
              <p className="text-sm">{d.when_to_buy}</p>
              <ul className="mt-2 list-inside list-disc text-xs text-muted-foreground">
                {(d.why_buy_or_wait || []).map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="mb-1 text-xs font-medium uppercase text-muted-foreground">When to sell</p>
              <p className="text-sm">{d.when_to_sell}</p>
              {(d.cautions || []).length > 0 && (
                <ul className="mt-2 list-inside list-disc text-xs text-amber-600 dark:text-amber-400">
                  {d.cautions!.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Chart */}
      <Card>
        <CardHeader>
          <CardTitle className="text-foreground">Price (~6 months)</CardTitle>
        </CardHeader>
        <CardContent className="h-[280px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData}>
              <defs>
                <linearGradient id="px" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
              <XAxis dataKey="date" tick={{ fontSize: 10 }} minTickGap={40} />
              <YAxis domain={["auto", "auto"]} tick={{ fontSize: 10 }} width={56} />
              <Tooltip
                contentStyle={{
                  background: "var(--popover)",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  fontSize: 12,
                }}
                formatter={(v) => formatINR(Number(v))}
              />
              <Area
                type="monotone"
                dataKey="close"
                stroke="hsl(var(--primary))"
                fill="url(#px)"
                strokeWidth={2}
              />
            </AreaChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* Scores */}
      <div className="grid gap-4 lg:grid-cols-2">
        <ScoreCard title="Technical score" block={data.technicals.score} />
        <ScoreCard title="Fundamental score" block={data.fundamentals.score} />
      </div>

      {/* Technials snapshot */}
      <Card>
        <CardHeader>
          <CardTitle className="text-foreground">Technical snapshot</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <Metric label="Trend" value={String(ind.trend ?? "—")} />
          <Metric label="RSI-14" value={formatNumber(Number(ind.rsi_14), 1)} />
          <Metric label="SMA20" value={formatINR(Number(ind.sma20))} />
          <Metric label="SMA50" value={formatINR(Number(ind.sma50))} />
          <Metric label="SMA200" value={formatINR(Number(ind.sma200))} />
          <Metric label="MACD" value={String(ind.macd_signal ?? "—")} />
          <Metric label="ATR-14" value={formatINR(Number(ind.atr_14))} />
          <Metric label="Volume" value={String(ind.volume_signal ?? "—")} />
          <Metric
            label="52w high"
            value={formatINR(Number(m.week52_high))}
          />
          <Metric label="52w low" value={formatINR(Number(m.week52_low))} />
          <Metric
            label="1M / 3M"
            value={
              <span>
                <span className={pnlClass(data.technicals.returns_pct["1M"])}>
                  {data.technicals.returns_pct["1M"] != null
                    ? `${data.technicals.returns_pct["1M"]}%`
                    : "—"}
                </span>
                {" / "}
                <span className={pnlClass(data.technicals.returns_pct["3M"])}>
                  {data.technicals.returns_pct["3M"] != null
                    ? `${data.technicals.returns_pct["3M"]}%`
                    : "—"}
                </span>
              </span>
            }
          />
          <Metric
            label="Position"
            value={String(data.technicals.levels.position_note ?? "—")}
          />
        </CardContent>
      </Card>

      {/* Fundamentals */}
      <Card>
        <CardHeader>
          <CardTitle className="text-foreground">Fundamentals</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <Metric label="Market cap" value={formatMarketCap(Number(m.market_cap))} />
          <Metric label="Mkt cap (Cr)" value={m.market_cap_cr != null ? String(m.market_cap_cr) : "—"} />
          <Metric label="P/E" value={formatNumber(Number(m.pe_ratio), 1)} />
          <Metric label="Forward P/E" value={formatNumber(Number(m.forward_pe), 1)} />
          <Metric label="P/B" value={formatNumber(Number(m.pb_ratio), 2)} />
          <Metric label="Industry P/E (peers)" value={formatNumber(Number(m.industry_pe_approx), 1)} />
          <Metric label="EPS (TTM)" value={formatNumber(Number(m.eps_ttm), 2)} />
          <Metric label="Book value" value={formatNumber(Number(m.book_value), 2)} />
          <Metric label="ROE %" value={formatNumber(Number(m.roe_pct), 1)} />
          <Metric label="Debt/Equity" value={formatNumber(Number(m.debt_to_equity), 0)} />
          <Metric label="Div yield %" value={formatNumber(Number(m.dividend_yield_pct), 2)} />
          <Metric label="Profit margin %" value={formatNumber(Number(m.profit_margin_pct), 1)} />
          <Metric label="Revenue growth %" value={formatNumber(Number(m.revenue_growth_pct), 1)} />
          <Metric label="Earnings growth %" value={formatNumber(Number(m.earnings_growth_pct), 1)} />
          <Metric label="Beta" value={formatNumber(Number(m.beta), 2)} />
          <Metric label="Insider %" value={formatNumber(Number(m.insider_holding_pct), 1)} />
          <Metric label="Institutional %" value={formatNumber(Number(m.institutional_holding_pct), 1)} />
          <Metric label="Fair (EPS×15)" value={formatINR(Number(m.fair_value_eps_x15))} />
          <Metric label="Fair (Book×1.5)" value={formatINR(Number(m.fair_value_book_x15))} />
          <Metric label="Analyst target" value={formatINR(Number(m.analyst_target))} />
        </CardContent>
        {m.long_business_summary ? (
          <CardContent className="border-t border-border/40 pt-4">
            <p className="text-xs leading-relaxed text-muted-foreground">
              {String(m.long_business_summary)}
            </p>
          </CardContent>
        ) : null}
      </Card>

      {/* Peers */}
      <Card>
        <CardHeader>
          <CardTitle className="text-foreground">Peers / sector context</CardTitle>
        </CardHeader>
        <CardContent>
          {data.peers.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No mapped peers for this industry yet (best-effort list).
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="border-b border-border text-[11px] uppercase text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3">Ticker</th>
                    <th className="py-2 pr-3">LTP</th>
                    <th className="py-2 pr-3">P/E</th>
                    <th className="py-2 pr-3">1M</th>
                    <th className="py-2 pr-3">3M</th>
                    <th className="py-2">Mcap Cr</th>
                  </tr>
                </thead>
                <tbody>
                  {data.peers.map((p) => (
                    <tr key={p.ticker} className="border-b border-border/50">
                      <td className="py-2 pr-3">
                        <Link
                          href={`/stock/${p.ticker}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {p.ticker}
                        </Link>
                        <p className="text-[11px] text-muted-foreground">{p.company}</p>
                      </td>
                      <td className="py-2 pr-3 tabular-nums">{formatINR(p.ltp)}</td>
                      <td className="py-2 pr-3 tabular-nums">{formatNumber(p.pe_ratio, 1)}</td>
                      <td className={cn("py-2 pr-3 tabular-nums", pnlClass(p.return_1m_pct))}>
                        {p.return_1m_pct != null ? `${p.return_1m_pct}%` : "—"}
                      </td>
                      <td className={cn("py-2 pr-3 tabular-nums", pnlClass(p.return_3m_pct))}>
                        {p.return_3m_pct != null ? `${p.return_3m_pct}%` : "—"}
                      </td>
                      <td className="py-2 tabular-nums">
                        {p.market_cap_cr != null ? p.market_cap_cr : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Shareholding + News */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-foreground">Shareholding</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {!data.shareholding || data.shareholding.error ? (
              <p className="text-muted-foreground">
                {data.shareholding?.error ||
                  "Install optional `nse` package or check NSE filings for promoter/FII/DII detail."}
              </p>
            ) : (
              <>
                <Metric
                  label="Latest promoter %"
                  value={formatNumber(data.shareholding.latest_promoter_pct, 2)}
                />
                <p className="text-xs text-amber-600 dark:text-amber-400">
                  {data.shareholding.trend_flag || "—"}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Yahoo insider/institutional % also shown under Fundamentals when available.
                </p>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-foreground">News</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.news.length === 0 ? (
              <p className="text-sm text-muted-foreground">No headlines fetched.</p>
            ) : (
              data.news.map((n) => (
                <a
                  key={n.title + (n.link || "")}
                  href={n.link || "#"}
                  target="_blank"
                  rel="noreferrer"
                  className="block rounded-lg border border-border/50 px-3 py-2 hover:bg-muted/40"
                >
                  <p className="text-sm font-medium leading-snug">{n.title}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    [{n.tone_hint || "Neutral"}] {n.source}
                  </p>
                </a>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {(data.data_notes || []).length > 0 && (
        <ul className="list-inside list-disc text-[11px] text-muted-foreground">
          {data.data_notes!.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function StockAnalystPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </div>
      }
    >
      <AnalystContent />
    </Suspense>
  );
}
