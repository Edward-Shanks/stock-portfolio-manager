"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Filter, Loader2, Radar } from "lucide-react";
import { useScreenTickers, useWatchlists } from "@/hooks/use-portfolio";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatINR, formatNumber, cn, pnlClass } from "@/lib/utils";
import type { ScreenerResult, Watchlist } from "@/types";

function parseTickers(raw: string): string[] {
  return [
    ...new Set(
      raw
        .split(/[\s,;]+/)
        .map((t) => t.trim().toUpperCase().replace(/\.NS$|\.BO$/i, ""))
        .filter(Boolean)
    ),
  ];
}

export default function ScreenerPage() {
  const { data: buckets } = useWatchlists();
  const screen = useScreenTickers();
  const [bucketId, setBucketId] = useState<string>("");
  const [manual, setManual] = useState("RELIANCE, TCS, INFY, HDFCBANK, ITC");
  const [top, setTop] = useState(15);
  const [results, setResults] = useState<ScreenerResult[]>([]);
  const [disclaimer, setDisclaimer] = useState("");

  useEffect(() => {
    if (!bucketId && buckets && buckets.length > 0) {
      setBucketId(buckets[0].id);
    }
  }, [buckets, bucketId]);

  const selectedBucket = useMemo(
    () => (buckets || []).find((b) => b.id === bucketId) || null,
    [buckets, bucketId]
  );

  const loadBucketTickers = async () => {
    if (!bucketId) {
      toast.message("Pick a watchlist bucket first");
      return;
    }
    try {
      const full = await api.get<Watchlist>(`/watchlist/${bucketId}`);
      const tickers = (full.items || []).map((i) => i.ticker).filter(Boolean);
      if (tickers.length === 0) {
        toast.message("This bucket has no tickers yet");
        return;
      }
      setManual(tickers.join(", "));
      toast.success(`Loaded ${tickers.length} tickers from ${full.name}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load bucket");
    }
  };

  const runScreen = async () => {
    const tickers = parseTickers(manual);
    if (tickers.length === 0) {
      toast.error("Enter at least one ticker");
      return;
    }
    if (tickers.length > 50) {
      toast.error("Limit is 50 tickers per run (keep it snappy)");
      return;
    }
    try {
      const res = await screen.mutateAsync({ tickers, exchange: "NSE", top });
      setResults(res.results);
      setDisclaimer(res.disclaimer);
      toast.success(`Screened ${res.count} symbols`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Screen failed");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-3xl tracking-tight md:text-4xl">Screener</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Rank tickers by technical + fundamental score (research shortlist — not a buy signal)
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-foreground">
            <Radar className="h-4 w-4" /> Run screen
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[180px] flex-1 space-y-1.5">
              <label className="text-xs text-muted-foreground">Watchlist bucket</label>
              <select
                className="h-9 w-full rounded-lg border border-border bg-background px-3 text-sm"
                value={bucketId}
                onChange={(e) => setBucketId(e.target.value)}
              >
                {(buckets || []).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                    {b.item_count != null ? ` (${b.item_count})` : ""}
                  </option>
                ))}
              </select>
            </div>
            <Button type="button" variant="outline" onClick={loadBucketTickers}>
              Load bucket tickers
            </Button>
            <div className="w-28 space-y-1.5">
              <label className="text-xs text-muted-foreground">Top N</label>
              <Input
                type="number"
                min={1}
                max={50}
                value={top}
                onChange={(e) => setTop(Number(e.target.value) || 15)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-muted-foreground">
              Tickers (comma or space separated)
            </label>
            <textarea
              className="min-h-[88px] w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              placeholder="RELIANCE, TCS, INFY"
            />
            {selectedBucket && (
              <p className="text-[11px] text-muted-foreground">
                Tip: load from “{selectedBucket.name}”, or paste any NSE symbols.
              </p>
            )}
          </div>

          <Button onClick={runScreen} disabled={screen.isPending}>
            {screen.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Screening…
              </>
            ) : (
              <>
                <Filter className="h-4 w-4" /> Rank tickers
              </>
            )}
          </Button>
        </CardContent>
      </Card>

      {disclaimer && (
        <p className="text-xs text-amber-600 dark:text-amber-400">{disclaimer}</p>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-foreground">
            Results {results.length ? `(${results.length})` : ""}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {results.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Run a screen to see ranked scores, RSI, entry / stop / target levels.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="border-b border-border text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3">#</th>
                    <th className="py-2 pr-3">Ticker</th>
                    <th className="py-2 pr-3">Score</th>
                    <th className="py-2 pr-3">LTP</th>
                    <th className="py-2 pr-3">Trend</th>
                    <th className="py-2 pr-3">RSI</th>
                    <th className="py-2 pr-3">1M</th>
                    <th className="py-2 pr-3">Entry</th>
                    <th className="py-2 pr-3">Stop</th>
                    <th className="py-2 pr-3">Target</th>
                    <th className="py-2">Why / risk</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((r, i) => (
                    <tr key={`${r.symbol}-${i}`} className="border-b border-border/60 align-top">
                      <td className="py-2.5 pr-3 tabular-nums text-muted-foreground">{i + 1}</td>
                      <td className="py-2.5 pr-3">
                        <Link
                          href={`/stock/${encodeURIComponent(r.ticker || r.symbol)}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {r.ticker || r.symbol}
                        </Link>
                        <p className="text-[11px] text-muted-foreground">{r.company}</p>
                        {r.error && (
                          <p className="text-[11px] text-loss">{r.error}</p>
                        )}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={cn(
                            "inline-flex min-w-8 justify-center rounded-md px-1.5 py-0.5 font-semibold tabular-nums",
                            (r.score ?? 0) >= 4
                              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                              : (r.score ?? 0) <= 0
                                ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                                : "bg-muted text-foreground"
                          )}
                        >
                          {r.score ?? "—"}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 tabular-nums">{formatINR(r.close)}</td>
                      <td className="py-2.5 pr-3 text-xs">{r.trend || "—"}</td>
                      <td className="py-2.5 pr-3 tabular-nums">{formatNumber(r.rsi_14, 1)}</td>
                      <td className={cn("py-2.5 pr-3 tabular-nums", pnlClass(r.return_1m_pct))}>
                        {r.return_1m_pct != null ? `${r.return_1m_pct.toFixed(1)}%` : "—"}
                      </td>
                      <td className="py-2.5 pr-3 tabular-nums">{formatINR(r.suggested_entry_near)}</td>
                      <td className="py-2.5 pr-3 tabular-nums">{formatINR(r.suggested_stop_loss)}</td>
                      <td className="py-2.5 pr-3 tabular-nums">{formatINR(r.suggested_target)}</td>
                      <td className="max-w-[280px] py-2.5 text-[11px] leading-snug text-muted-foreground">
                        <p>{r.reasons}</p>
                        {r.risk_flags && r.risk_flags !== "None flagged" && (
                          <p className="mt-1 text-amber-600 dark:text-amber-400">{r.risk_flags}</p>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
