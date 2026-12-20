"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { X } from "lucide-react";
import { api } from "@/lib/api";
import { useBulkAddWatchlist } from "@/hooks/use-portfolio";
import { Button } from "@/components/ui/button";
import {
  isPennyHolding,
  loadBucketPrefs,
  saveBucketPref,
  suggestedBucket,
} from "@/lib/watchlist-bucket-pref";
import type { Holding, Watchlist } from "@/types";
import { cn } from "@/lib/utils";

type Row = {
  ticker: string;
  company: string;
  currentBucket: string | null;
  bucket: string;
  status: "will_add" | "already" | "full" | "invalid";
};

export function AddHoldingsToWatchlistDialog({
  holdings,
  onClose,
}: {
  holdings: Holding[];
  onClose: () => void;
}) {
  const bulk = useBulkAddWatchlist();
  const [buckets, setBuckets] = useState<Watchlist[]>([]);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const uniqueHoldings = useMemo(() => {
    const seen = new Set<string>();
    const out: Holding[] = [];
    for (const holding of holdings) {
      const ticker = (holding.ticker || "").trim().toUpperCase();
      const key = ticker || holding.id;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(holding);
    }
    return out;
  }, [holdings]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const lists = await api.get<Watchlist[]>("/watchlist");
        const full = await Promise.all(
          lists.map((list) => api.get<Watchlist>(`/watchlist/${list.id}?enrich=false`))
        );
        if (cancelled) return;
        setBuckets(full);
        const names = full.map((b) => b.name);
        const prefs = loadBucketPrefs();
        const next: Record<string, string> = {};
        for (const h of uniqueHoldings) {
          const ticker = (h.ticker || "").trim().toUpperCase();
          if (!ticker) continue;
          next[ticker] = suggestedBucket(
            ticker,
            isPennyHolding(h.current_price, h.avg_buy_price),
            names,
            prefs
          );
        }
        setChoices(next);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Could not load watchlist buckets");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [uniqueHoldings]);

  const membership = useMemo(() => {
    const map = new Map<string, string>();
    for (const bucket of buckets) {
      for (const item of bucket.items || []) {
        map.set(item.ticker.toUpperCase(), bucket.name);
      }
    }
    return map;
  }, [buckets]);

  const rows = useMemo(() => {
    const counts = new Map(buckets.map((b) => [b.name, b.items?.length || b.item_count || 0]));
    const planned = new Map<string, number>();
    return uniqueHoldings.map((h) => {
      const ticker = (h.ticker || "").trim().toUpperCase();
      const current = ticker ? membership.get(ticker) || null : null;
      const bucket = choices[ticker] || "";
      let status: Row["status"] = "will_add";
      if (!ticker) status = "invalid";
      else if (current) status = "already";
      else {
        const used = (counts.get(bucket) || 0) + (planned.get(bucket) || 0);
        if (!bucket || used >= 100) status = "full";
        else planned.set(bucket, (planned.get(bucket) || 0) + 1);
      }
      return {
        ticker: ticker || "—",
        company: h.company_name || "—",
        currentBucket: current,
        bucket,
        status,
      } satisfies Row;
    });
  }, [uniqueHoldings, buckets, choices, membership]);

  const willAdd = rows.filter((r) => r.status === "will_add");
  const already = rows.filter((r) => r.status === "already").length;

  const confirm = async () => {
    try {
      const res = await bulk.mutateAsync(
        willAdd.map((r) => ({ ticker: r.ticker, bucket: r.bucket }))
      );
      for (const row of willAdd) saveBucketPref(row.ticker, row.bucket);
      toast.success(`Added ${res.added} · skipped ${res.skipped.length}`);
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not add holdings");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        aria-label="Close"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-holdings-watchlist-title"
        className="relative z-10 flex max-h-[85vh] w-full max-w-3xl flex-col rounded-2xl border border-border/60 bg-card shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border/50 px-5 py-4">
          <div>
            <h2 id="add-holdings-watchlist-title" className="font-heading text-lg font-semibold">
              Add holdings to watchlist
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Missing tickers are added only. Existing watchlist stocks stay where they are.
            </p>
          </div>
          <button
            type="button"
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
            onClick={onClose}
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-auto px-5 py-3">
          {loading ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Loading buckets…</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="text-[11px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="py-2 pr-3 font-medium">Ticker</th>
                  <th className="py-2 pr-3 font-medium">Company</th>
                  <th className="py-2 pr-3 font-medium">Current bucket</th>
                  <th className="py-2 pr-3 font-medium">Add to</th>
                  <th className="py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => {
                  const muted = row.status !== "will_add";
                  return (
                    <tr
                      key={`${row.ticker}-${i}`}
                      className={cn("border-t border-border/40", muted && "opacity-55")}
                    >
                      <td className="py-2 pr-3 font-medium">{row.ticker}</td>
                      <td className="py-2 pr-3 text-muted-foreground">{row.company}</td>
                      <td className="py-2 pr-3">{row.currentBucket || "—"}</td>
                      <td className="py-2 pr-3">
                        <select
                          className="h-8 rounded-lg border border-border bg-background px-2 text-sm disabled:cursor-not-allowed"
                          value={row.bucket}
                          disabled={muted || !row.bucket}
                          onChange={(e) => {
                            const bucket = e.target.value;
                            setChoices((prev) => ({ ...prev, [row.ticker]: bucket }));
                            saveBucketPref(row.ticker, bucket);
                          }}
                        >
                          {buckets.map((b) => (
                            <option key={b.id} value={b.name}>
                              {b.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 text-xs">
                        {row.status === "already"
                          ? `Already in ${row.currentBucket}`
                          : row.status === "full"
                            ? "Bucket full"
                            : row.status === "invalid"
                              ? "No ticker"
                              : "Will add"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/50 px-5 py-3">
          <p className="text-sm text-muted-foreground">
            {willAdd.length} will be added · {already} already in watchlist
          </p>
          <Button disabled={loading || bulk.isPending || willAdd.length === 0} onClick={() => void confirm()}>
            {bulk.isPending ? "Adding…" : `Add ${willAdd.length} stocks`}
          </Button>
        </div>
      </div>
    </div>
  );
}
