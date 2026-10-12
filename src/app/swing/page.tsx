"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Loader2, Target, Zap } from "lucide-react";
import { useSwingDesk, useWatchlists } from "@/hooks/use-portfolio";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn, formatINR, formatNumber, pnlClass } from "@/lib/utils";
import type { SwingCard, Watchlist } from "@/types";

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

function BiasBadge({ bias }: { bias: string }) {
  const b = bias.toUpperCase();
  return (
    <span
      className={cn(
        "inline-flex rounded-md px-2 py-0.5 text-xs font-semibold uppercase tracking-wide",
        b === "LONG" && "bg-emerald-500/15 text-emerald-500",
        b === "WAIT" && "bg-amber-500/15 text-amber-500",
        b === "AVOID" && "bg-rose-500/15 text-rose-500",
        !["LONG", "WAIT", "AVOID"].includes(b) && "bg-muted text-muted-foreground"
      )}
    >
      {b}
    </span>
  );
}

export default function SwingDeskPage() {
  const { data: buckets } = useWatchlists();
  const swing = useSwingDesk();
  const [bucketId, setBucketId] = useState("");
  const [manual, setManual] = useState("RELIANCE, TCS, INFY, HDFCBANK, ITC");
  const [stopPct, setStopPct] = useState(2.5);
  const [maxHold, setMaxHold] = useState(7);
  const [biasFilter, setBiasFilter] = useState<string>("");
  const [results, setResults] = useState<SwingCard[]>([]);
  const [disclaimer, setDisclaimer] = useState("");

  useEffect(() => {
    if (!bucketId && buckets && buckets.length > 0) setBucketId(buckets[0].id);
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
      if (!tickers.length) {
        toast.message("This bucket has no tickers yet");
        return;
      }
      setManual(tickers.join(", "));
      toast.success(`Loaded ${tickers.length} from ${full.name}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load bucket");
    }
  };

  const run = async () => {
    const tickers = parseTickers(manual);
    if (!tickers.length) {
      toast.error("Enter at least one ticker");
      return;
    }
    if (tickers.length > 40) {
      toast.error("Max 40 tickers per run");
      return;
    }
    try {
      const res = await swing.mutateAsync({
        tickers,
        stop_pct: stopPct,
        max_hold_days: maxHold,
        take_profit_pcts: [2, 3, 5],
        bias_filter: biasFilter || null,
      });
      setResults(res.results);
      setDisclaimer(res.disclaimer);
      toast.success(`Swing desk ready — ${res.count} cards`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Swing desk failed");
    }
  };

  const longs = results.filter((r) => r.bias === "LONG").length;
  const waits = results.filter((r) => r.bias === "WAIT").length;
  const avoids = results.filter((r) => r.bias === "AVOID").length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-3xl tracking-tight md:text-4xl">Swing Desk</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Daily swing plan (1–7 days): buy zone, −{stopPct}% stop, +2% / +3% / +5% targets
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-foreground">
            <Zap className="h-4 w-4" /> Morning run
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[160px] flex-1 space-y-1.5">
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
              Load bucket
            </Button>
            <div className="w-28 space-y-1.5">
              <label className="text-xs text-muted-foreground">Stop %</label>
              <Input
                type="number"
                step="0.5"
                min={0.5}
                max={8}
                value={stopPct}
                onChange={(e) => setStopPct(Number(e.target.value) || 2.5)}
              />
            </div>
            <div className="w-28 space-y-1.5">
              <label className="text-xs text-muted-foreground">Max hold days</label>
              <Input
                type="number"
                min={1}
                max={15}
                value={maxHold}
                onChange={(e) => setMaxHold(Number(e.target.value) || 7)}
              />
            </div>
            <div className="w-36 space-y-1.5">
              <label className="text-xs text-muted-foreground">Show bias</label>
              <select
                className="h-9 w-full rounded-lg border border-border bg-background px-3 text-sm"
                value={biasFilter}
                onChange={(e) => setBiasFilter(e.target.value)}
              >
                <option value="">All</option>
                <option value="LONG">LONG only</option>
                <option value="WAIT">WAIT only</option>
                <option value="AVOID">AVOID only</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-muted-foreground">
              Tickers to plan today (comma / space separated)
            </label>
            <textarea
              className="min-h-[88px] w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              placeholder="KRISHANA, RELIANCE, TCS"
            />
            {selectedBucket && (
              <p className="text-[11px] text-muted-foreground">
                Tip: keep your daily swing candidates in “{selectedBucket.name}”, then Load bucket.
              </p>
            )}
          </div>

          <Button onClick={run} disabled={swing.isPending}>
            {swing.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Building cards…
              </>
            ) : (
              <>
                <Target className="h-4 w-4" /> Build swing cards
              </>
            )}
          </Button>
        </CardContent>
      </Card>

      {results.length > 0 && (
        <div className="flex flex-wrap gap-3 text-sm">
          <span className="rounded-lg bg-emerald-500/10 px-3 py-1.5 text-emerald-500">
            LONG {longs}
          </span>
          <span className="rounded-lg bg-amber-500/10 px-3 py-1.5 text-amber-500">
            WAIT {waits}
          </span>
          <span className="rounded-lg bg-rose-500/10 px-3 py-1.5 text-rose-500">
            AVOID {avoids}
          </span>
        </div>
      )}

      {disclaimer && (
        <p className="text-xs text-amber-600 dark:text-amber-400">{disclaimer}</p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {results.map((r) => (
          <Link
            key={`${r.ticker}-${r.symbol || ""}`}
            href={`/stock/${encodeURIComponent(r.ticker)}`}
            className="block rounded-xl outline-none transition hover:ring-1 hover:ring-primary/40 focus-visible:ring-2 focus-visible:ring-ring"
          >
          <Card className="h-full border-border/60">
            <CardContent className="space-y-3 p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-heading text-xl font-semibold">{r.ticker}</p>
                    <BiasBadge bias={r.bias} />
                    {r.setup_score != null && (
                      <span className="text-xs text-muted-foreground">
                        score {r.setup_score}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">{r.company}</p>
                  <p className="mt-1 text-[11px] text-primary">Open full analyst report →</p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-muted-foreground">LTP</p>
                  <p className="font-semibold tabular-nums">{formatINR(r.ltp)}</p>
                </div>
              </div>

              {r.error ? (
                <p className="text-sm text-loss">{r.error}</p>
              ) : (
                <>
                  <p className="text-sm leading-relaxed">{r.action}</p>

                  <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                    <div>
                      <p className="text-[11px] text-muted-foreground">Buy zone</p>
                      <p className="tabular-nums">
                        {formatINR(r.buy_zone_low)}–{formatINR(r.buy_zone_high)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">Plan entry</p>
                      <p className="font-medium tabular-nums">{formatINR(r.planned_entry)}</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">
                        Stop (−{r.stop_pct ?? stopPct}%)
                      </p>
                      <p className="font-medium tabular-nums text-loss">
                        {formatINR(r.stop_loss)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">Hold</p>
                      <p className="text-xs">{r.hold_days_hint}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {(r.targets || []).map((t) => (
                      <div
                        key={t.label}
                        className="rounded-lg border border-border/70 bg-muted/30 px-2.5 py-1.5"
                      >
                        <p className="text-[10px] uppercase text-muted-foreground">
                          Book {t.label}
                        </p>
                        <p className="font-medium tabular-nums text-gain">
                          {formatINR(t.price)}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                    <span>Trend: {r.trend || "—"}</span>
                    <span>RSI: {formatNumber(r.rsi_14, 1)}</span>
                    <span className={cn(pnlClass(r.return_1m_pct))}>
                      1M:{" "}
                      {r.return_1m_pct != null ? `${r.return_1m_pct.toFixed(1)}%` : "—"}
                    </span>
                  </div>

                  {(r.reasons || []).length > 0 && (
                    <ul className="list-inside list-disc text-xs text-muted-foreground">
                      {r.reasons!.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                  )}
                  {(r.risk_flags || []).length > 0 && (
                    <ul className="list-inside list-disc text-xs text-amber-600 dark:text-amber-400">
                      {r.risk_flags!.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </CardContent>
          </Card>
          </Link>
        ))}
      </div>

      {!swing.isPending && results.length === 0 && (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            Paste your daily candidate list (or load a watchlist), then{" "}
            <strong className="text-foreground">Build swing cards</strong> to see LONG / WAIT /
            AVOID with 2–5% book levels.
          </CardContent>
        </Card>
      )}
    </div>
  );
}
