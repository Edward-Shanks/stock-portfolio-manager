"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowRightLeft,
  Bell,
  Plus,
  Trash2,
  Folder,
  FolderPlus,
  Pencil,
  Star,
  X,
} from "lucide-react";
import { useWatchlistBucket, useWatchlists } from "@/hooks/use-portfolio";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StockTradeHistoryPanel } from "@/components/watchlist/stock-trade-history";
import { cn, formatINR, formatPct, formatNumber, pnlClass } from "@/lib/utils";
import type { WatchlistItem } from "@/types";

const MAX_ITEMS = 100;

function money(v: number | null | undefined) {
  return formatINR(v);
}

function pctFromLtp(target: number | null | undefined, ltp: number | null | undefined) {
  if (target == null || ltp == null || ltp === 0) return null;
  return ((target - ltp) / ltp) * 100;
}

function HlCell({
  high,
  low,
}: {
  high: number | null | undefined;
  low: number | null | undefined;
}) {
  return (
    <div className="leading-tight tabular-nums">
      <p className="text-[11px] font-medium text-gain">{money(high)}</p>
      <p className="text-[11px] font-medium text-loss">{money(low)}</p>
    </div>
  );
}

function TickerAvatar({ ticker }: { ticker: string }) {
  const initials = ticker.slice(0, 2).toUpperCase();
  return (
    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-muted font-heading text-[10px] font-semibold text-foreground">
      {initials}
    </div>
  );
}

function AlertPill({
  item,
  field,
  triggered,
}: {
  item: WatchlistItem;
  field: "alert_buy_price" | "alert_sell_price";
  triggered?: boolean;
}) {
  const qc = useQueryClient();
  const [value, setValue] = useState(item[field] != null ? String(item[field]) : "");

  useEffect(() => {
    setValue(item[field] != null ? String(item[field]) : "");
  }, [item.id, item[field], field]);

  const save = async () => {
    const parsed = value.trim() === "" ? null : Number(value);
    if (parsed !== null && (Number.isNaN(parsed) || parsed < 0)) {
      toast.error("Enter a valid alert price");
      return;
    }
    if (parsed === item[field] || (parsed === null && item[field] == null)) return;
    try {
      await api.patch(`/watchlist/items/${item.id}`, { [field]: parsed });
      qc.invalidateQueries({ queryKey: ["watchlist-bucket"] });
      toast.success("Alert updated");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to save alert");
    }
  };

  return (
    <div
      className={cn(
        "inline-flex h-7 max-w-full items-center gap-1 rounded-md border px-1.5",
        triggered
          ? "border-loss/50 bg-loss/15"
          : "border-border/70 bg-muted/40"
      )}
    >
      <input
        className="w-[58px] min-w-0 bg-transparent text-[11px] tabular-nums outline-none placeholder:text-muted-foreground"
        type="number"
        placeholder="Set"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
      <Bell
        className={cn("h-3 w-3 shrink-0", triggered ? "fill-loss text-loss" : "text-muted-foreground")}
        aria-label={triggered ? "Alert triggered" : "Alert"}
      />
    </div>
  );
}

export default function WatchlistPage() {
  const qc = useQueryClient();
  const router = useRouter();
  const searchParams = useSearchParams();
  const bucketParam = searchParams.get("bucket");
  const tickerParam = searchParams.get("ticker");

  const { data: buckets, isLoading: loadingBuckets } = useWatchlists();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [focusTicker, setFocusTicker] = useState<string | null>(null);
  const [ticker, setTicker] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [newBucket, setNewBucket] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [deletingIds, setDeletingIds] = useState<Set<string>>(new Set());
  const [historyStock, setHistoryStock] = useState<{
    ticker: string;
    companyName?: string | null;
    isin?: string | null;
    ltp?: number | null;
    dayChangePercent?: number | null;
    recommendedBuyPrice?: number | null;
    recommendedSellPrice?: number | null;
  } | null>(null);

  // Deep-link from global search: /watchlist?bucket=…&ticker=…
  useEffect(() => {
    if (bucketParam) {
      setActiveId(bucketParam);
    } else if (!activeId && buckets?.length) {
      setActiveId(buckets[0].id);
    }
  }, [buckets, activeId, bucketParam]);

  useEffect(() => {
    if (tickerParam) setFocusTicker(tickerParam.toUpperCase());
  }, [tickerParam]);

  const { data: bucket, isLoading: loadingBucket, isFetching, dataUpdatedAt } =
    useWatchlistBucket(activeId);
  const items = bucket?.items || [];
  const maxItems = bucket?.max_items ?? MAX_ITEMS;
  const count = bucket?.item_count ?? items.length;
  const atLimit = count >= maxItems;

  const displayItems = useMemo(() => {
    if (!focusTicker) return items;
    const needle = focusTicker.toUpperCase();
    const match = items.filter((i) => i.ticker.toUpperCase() === needle);
    const rest = items.filter((i) => i.ticker.toUpperCase() !== needle);
    return [...match, ...rest];
  }, [items, focusTicker]);

  useEffect(() => {
    if (!focusTicker || loadingBucket) return;
    const el = document.getElementById(`wl-row-${focusTicker}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [focusTicker, loadingBucket, displayItems]);

  const clearFocus = () => {
    setFocusTicker(null);
    router.replace("/watchlist", { scroll: false });
  };

  const activeMeta = useMemo(
    () => buckets?.find((b) => b.id === activeId),
    [buckets, activeId]
  );
  const bucketName = bucket?.name || activeMeta?.name || "Select a bucket";

  const createBucket = async () => {
    const name = newBucket.trim();
    if (!name) return;
    try {
      const created = await api.post<{ id: string; name: string }>("/watchlist", { name });
      setNewBucket("");
      setShowCreate(false);
      await qc.invalidateQueries({ queryKey: ["watchlists"] });
      setActiveId(created.id);
      toast.success(`Bucket “${created.name}” created`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not create bucket");
    }
  };

  const renameBucket = async () => {
    if (!activeId || !renameValue.trim()) return;
    try {
      await api.patch(`/watchlist/${activeId}`, { name: renameValue.trim() });
      setRenaming(false);
      qc.invalidateQueries({ queryKey: ["watchlists"] });
      qc.invalidateQueries({ queryKey: ["watchlist-bucket", activeId] });
      toast.success("Bucket renamed");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Rename failed");
    }
  };

  const deleteBucket = async () => {
    if (!activeId) return;
    if (!confirm("Delete this bucket and all its stocks?")) return;
    try {
      await api.delete(`/watchlist/${activeId}`);
      setActiveId(null);
      await qc.invalidateQueries({ queryKey: ["watchlists"] });
      toast.success("Bucket deleted");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delete failed");
    }
  };

  const addStock = async () => {
    if (!activeId || !ticker.trim()) return;
    if (atLimit) {
      toast.error(`Limit is ${maxItems} stocks per bucket`);
      return;
    }
    try {
      await api.post(`/watchlist/${activeId}/items`, {
        ticker: ticker.trim().toUpperCase(),
        exchange: "NSE",
      });
      setTicker("");
      setShowAdd(false);
      qc.invalidateQueries({ queryKey: ["watchlists"] });
      qc.invalidateQueries({ queryKey: ["watchlist-bucket", activeId] });
      toast.success("Stock added");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to add");
    }
  };

  const removeStock = async (id: string) => {
    if (!id) {
      toast.error("Missing stock id");
      return;
    }
    if (deletingIds.has(id)) return;
    setDeletingIds((prev) => new Set(prev).add(id));

    // Optimistic remove so the row disappears before the slow price refetch finishes
    const previous = qc.getQueryData(["watchlist-bucket", activeId]);
    qc.setQueryData(["watchlist-bucket", activeId], (old: typeof bucket) => {
      if (!old) return old;
      const nextItems = (old.items || []).filter((i) => i.id !== id);
      return {
        ...old,
        items: nextItems,
        item_count: nextItems.length,
      };
    });
    qc.setQueryData(["watchlists"], (old: typeof buckets) => {
      if (!old || !activeId) return old;
      return old.map((b) =>
        b.id === activeId
          ? { ...b, item_count: Math.max(0, (b.item_count ?? 1) - 1) }
          : b
      );
    });

    try {
      await api.delete<{ ok: boolean }>(`/watchlist/items/${id}`);
      toast.success("Removed from watchlist");
      void qc.invalidateQueries({ queryKey: ["watchlists"] });
      void qc.invalidateQueries({ queryKey: ["watchlist-bucket", activeId] });
    } catch (e) {
      qc.setQueryData(["watchlist-bucket", activeId], previous);
      void qc.invalidateQueries({ queryKey: ["watchlists"] });
      toast.error(e instanceof Error ? e.message : "Failed to remove");
    } finally {
      setDeletingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const moveStock = async (itemId: string, targetWatchlistId: string) => {
    if (!targetWatchlistId || targetWatchlistId === activeId) return;
    const target = buckets?.find((b) => b.id === targetWatchlistId);
    try {
      await api.post(`/watchlist/items/${itemId}/move`, {
        watchlist_id: targetWatchlistId,
      });
      qc.invalidateQueries({ queryKey: ["watchlists"] });
      qc.invalidateQueries({ queryKey: ["watchlist-bucket"] });
      toast.success(`Moved to ${target?.name || "bucket"}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Move failed");
    }
  };

  const otherBuckets = useMemo(
    () => (buckets || []).filter((b) => b.id !== activeId),
    [buckets, activeId]
  );

  return (
    <div className="flex h-[calc(100vh-7.5rem)] min-h-[560px] flex-col gap-3">
      {historyStock && (
        <StockTradeHistoryPanel
          stock={historyStock}
          onClose={() => setHistoryStock(null)}
        />
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-3xl tracking-tight">Watchlist</h1>
          <p className="text-sm text-muted-foreground">
            Buckets as tabs · up to {MAX_ITEMS} stocks each
          </p>
        </div>
      </div>

      {/* Horizontal bucket tabs */}
      <div className="rounded-2xl border border-border/60 bg-card/80">
        <div className="flex items-center gap-2 border-b border-border/50 px-2 py-2">
          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
            {loadingBuckets && (
              <span className="px-3 text-sm text-muted-foreground">Loading buckets…</span>
            )}
            {(buckets || []).map((b) => {
              const selected = activeId === b.id;
              const n = b.item_count ?? 0;
              const max = b.max_items ?? MAX_ITEMS;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    setActiveId(b.id);
                    setFocusTicker(null);
                    setRenaming(false);
                    setShowAdd(false);
                    if (bucketParam || tickerParam) {
                      router.replace("/watchlist", { scroll: false });
                    }
                  }}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-sm transition-colors",
                    selected
                      ? "border-primary/50 bg-primary/10 text-foreground"
                      : "border-transparent text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                  )}
                >
                  <Folder
                    className={cn("h-3.5 w-3.5", selected ? "text-primary" : "text-muted-foreground")}
                  />
                  <span className="font-heading font-semibold whitespace-nowrap">{b.name}</span>
                  <span className="rounded-md bg-muted/80 px-1.5 py-0.5 text-[10px] tabular-nums text-muted-foreground">
                    {n}/{max}
                  </span>
                  {selected && (
                    <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                  )}
                </button>
              );
            })}
          </div>
          <Button
            size="sm"
            variant="outline"
            className="shrink-0 border-dashed"
            onClick={() => setShowCreate((v) => !v)}
          >
            <FolderPlus className="h-3.5 w-3.5" />
            New bucket
          </Button>
        </div>

        {showCreate && (
          <div className="flex flex-wrap items-center gap-2 border-b border-border/40 px-3 py-2.5">
            <Input
              autoFocus
              className="max-w-[220px]"
              placeholder="Bucket name"
              value={newBucket}
              onChange={(e) => setNewBucket(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && createBucket()}
            />
            <Button size="sm" onClick={createBucket}>
              Create
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setShowCreate(false)}>
              Cancel
            </Button>
          </div>
        )}
      </div>

      {/* Full-width table */}
      <section className="flex min-h-0 min-w-0 flex-1 flex-col rounded-2xl border border-border/60 bg-card/80">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/50 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <Folder className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              {renaming ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && renameBucket()}
                    className="h-8 max-w-[220px]"
                    autoFocus
                  />
                  <Button size="sm" onClick={renameBucket}>
                    Save
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setRenaming(false)}>
                    Cancel
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <h2 className="font-heading truncate text-lg font-semibold">{bucketName}</h2>
                  <button
                    type="button"
                    className="text-muted-foreground hover:text-foreground"
                    onClick={() => {
                      setRenameValue(bucketName);
                      setRenaming(true);
                    }}
                    aria-label="Rename"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              <p className="text-xs tabular-nums text-muted-foreground">
                {count} / {maxItems} stocks
                {isFetching ? " · refreshing…" : ""}
              </p>
              {focusTicker && (
                <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-2 py-1 text-[11px]">
                  <span>
                    Focused from search:{" "}
                    <span className="font-semibold">{focusTicker}</span>
                  </span>
                  <button
                    type="button"
                    className="rounded p-0.5 text-muted-foreground hover:bg-background/60 hover:text-foreground"
                    onClick={clearFocus}
                    aria-label="Clear search focus"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={!activeId}
              onClick={() => {
                setRenameValue(bucketName);
                setRenaming(true);
              }}
            >
              <Pencil className="h-3.5 w-3.5" />
              Rename
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={!activeId || (buckets?.length || 0) <= 1}
              onClick={deleteBucket}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </Button>
            <Button
              size="sm"
              disabled={!activeId || atLimit}
              onClick={() => setShowAdd((v) => !v)}
            >
              <Plus className="h-3.5 w-3.5" />
              Add Ticker
            </Button>
          </div>
        </div>

        {showAdd && (
          <div className="flex flex-wrap items-center gap-2 border-b border-border/40 bg-muted/20 px-4 py-3">
            <Input
              className="max-w-[200px]"
              placeholder="Ticker e.g. TCS"
              value={ticker}
              autoFocus
              onChange={(e) => setTicker(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addStock()}
            />
            <Button size="sm" onClick={addStock} disabled={!ticker.trim()}>
              Add
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setShowAdd(false)}>
              Cancel
            </Button>
            {atLimit && (
              <span className="text-xs text-amber-400">Bucket full ({maxItems})</span>
            )}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full table-fixed border-collapse text-[12px]">
            <colgroup>
              <col className="w-[14%]" />
              <col className="w-[8%]" />
              <col className="w-[7%]" />
              <col className="w-[6%]" />
              <col className="w-[6%]" />
              <col className="w-[6%]" />
              <col className="w-[6%]" />
              <col className="w-[6%]" />
              <col className="w-[6%]" />
              <col className="w-[7%]" />
              <col className="w-[7%]" />
              <col className="w-[9%]" />
              <col className="w-[9%]" />
              <col className="w-[3%]" />
            </colgroup>
            <thead className="sticky top-0 z-[1] bg-muted/95 backdrop-blur">
              <tr className="border-b border-border/60 text-left text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                <th className="px-2 py-2.5 pl-3">Ticker</th>
                <th className="px-1.5 py-2.5">
                  LTP
                  <span className="mt-0.5 block font-normal normal-case tracking-normal opacity-70">
                    Chg
                  </span>
                </th>
                <th className="px-1.5 py-2.5">
                  Today
                  <span className="mt-0.5 block font-normal normal-case tracking-normal opacity-70">
                    H/L
                  </span>
                </th>
                {["3M", "6M", "1Y", "3Y", "5Y", "All"].map((label) => (
                  <th key={label} className="px-1.5 py-2.5">
                    {label}
                    <span className="mt-0.5 block font-normal normal-case tracking-normal opacity-70">
                      H/L
                    </span>
                  </th>
                ))}
                <th className="px-1.5 py-2.5">
                  Rec Buy
                  <span className="mt-0.5 block font-normal normal-case tracking-normal opacity-70">
                    Dip
                  </span>
                </th>
                <th className="px-1.5 py-2.5">
                  Rec Sell
                  <span className="mt-0.5 block font-normal normal-case tracking-normal opacity-70">
                    Target
                  </span>
                </th>
                <th className="px-1.5 py-2.5">Alert Buy</th>
                <th className="px-1.5 py-2.5">Alert Sell</th>
                <th className="px-1 py-2.5 pr-2 text-right" />
              </tr>
            </thead>
            <tbody>
              {loadingBucket && (
                <tr>
                  <td colSpan={14} className="px-4 py-12 text-center text-muted-foreground">
                    Loading prices & ranges…
                  </td>
                </tr>
              )}
              {!loadingBucket && items.length === 0 && (
                <tr>
                  <td colSpan={14} className="px-4 py-12 text-center text-muted-foreground">
                    No stocks in this bucket — click Add Ticker to begin
                  </td>
                </tr>
              )}
              {displayItems.map((item) => {
                const buyPct = pctFromLtp(item.recommended_buy_price, item.ltp);
                const sellPct = pctFromLtp(item.recommended_sell_price, item.ltp);
                const absChange =
                  item.ltp != null && item.day_change_percent != null
                    ? (item.ltp * item.day_change_percent) / (100 + item.day_change_percent)
                    : null;
                const isFocused =
                  !!focusTicker && item.ticker.toUpperCase() === focusTicker.toUpperCase();

                return (
                  <tr
                    key={item.id}
                    id={`wl-row-${item.ticker.toUpperCase()}`}
                    className={cn(
                      "border-b border-border/30 transition-colors hover:bg-muted/20",
                      isFocused && "bg-primary/10 ring-1 ring-inset ring-primary/40"
                    )}
                  >
                    <td className="px-2 py-2 pl-3">
                      <button
                        type="button"
                        className="flex min-w-0 max-w-full items-center gap-2 rounded-lg text-left hover:bg-accent/40"
                        title="View LTP, recommendations & trade history"
                        onClick={() =>
                          setHistoryStock({
                            ticker: item.ticker,
                            companyName: item.company_name,
                            isin: item.isin,
                            ltp: item.ltp,
                            dayChangePercent: item.day_change_percent,
                            recommendedBuyPrice: item.recommended_buy_price,
                            recommendedSellPrice: item.recommended_sell_price,
                          })
                        }
                      >
                        <TickerAvatar ticker={item.ticker} />
                        <div className="min-w-0">
                          <p className="font-heading truncate text-[12px] font-semibold leading-tight">
                            {item.ticker}
                          </p>
                          <p className="truncate text-[10px] text-muted-foreground">
                            {item.company_name || item.exchange}
                          </p>
                        </div>
                      </button>
                    </td>
                    <td className="px-1.5 py-2">
                      <p className="font-semibold tabular-nums">{money(item.ltp)}</p>
                      <p className={cn("text-[10px] tabular-nums", pnlClass(item.day_change_percent))}>
                        {absChange != null
                          ? `${absChange >= 0 ? "+" : ""}${formatNumber(absChange, 1)} `
                          : ""}
                        {formatPct(item.day_change_percent, 1)}
                      </p>
                    </td>
                    <td className="px-1.5 py-2">
                      <HlCell high={item.day_high} low={item.day_low} />
                    </td>
                    <td className="px-1.5 py-2">
                      <HlCell high={item.high_3m} low={item.low_3m} />
                    </td>
                    <td className="px-1.5 py-2">
                      <HlCell high={item.high_6m} low={item.low_6m} />
                    </td>
                    <td className="px-1.5 py-2">
                      <HlCell high={item.high_1y} low={item.low_1y} />
                    </td>
                    <td className="px-1.5 py-2">
                      <HlCell high={item.high_3y} low={item.low_3y} />
                    </td>
                    <td className="px-1.5 py-2">
                      <HlCell high={item.high_5y} low={item.low_5y} />
                    </td>
                    <td className="px-1.5 py-2">
                      <HlCell high={item.high_all} low={item.low_all} />
                    </td>
                    <td className="px-1.5 py-2">
                      <p className="font-medium tabular-nums text-gain">
                        {money(item.recommended_buy_price)}
                      </p>
                      <p className="text-[10px] tabular-nums text-muted-foreground">
                        {buyPct != null ? `(${formatPct(buyPct, 1)})` : "—"}
                      </p>
                    </td>
                    <td className="px-1.5 py-2">
                      <p className="font-medium tabular-nums text-loss">
                        {money(item.recommended_sell_price)}
                      </p>
                      <p className="text-[10px] tabular-nums text-muted-foreground">
                        {sellPct != null ? `(${formatPct(sellPct, 1)})` : "—"}
                      </p>
                    </td>
                    <td className="px-1.5 py-2">
                      <AlertPill
                        item={item}
                        field="alert_buy_price"
                        triggered={item.alert_buy_triggered}
                      />
                    </td>
                    <td className="px-1.5 py-2">
                      <AlertPill
                        item={item}
                        field="alert_sell_price"
                        triggered={item.alert_sell_triggered}
                      />
                    </td>
                    <td className="px-1 py-2 pr-2">
                      <div className="relative z-10 flex items-center justify-end gap-0.5">
                        {otherBuckets.length > 0 && (
                          <div
                            className="relative h-7 w-7 shrink-0 overflow-hidden rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
                            title="Move to another list"
                          >
                            <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                              <ArrowRightLeft className="h-3.5 w-3.5" />
                            </span>
                            <select
                              className="absolute inset-0 z-0 h-7 w-7 cursor-pointer opacity-0"
                              defaultValue=""
                              aria-label={`Move ${item.ticker} to another watchlist`}
                              onChange={(e) => {
                                const targetId = e.target.value;
                                e.target.value = "";
                                if (targetId) void moveStock(item.id, targetId);
                              }}
                            >
                              <option value="" disabled>
                                Move to…
                              </option>
                              {otherBuckets.map((b) => {
                                const count = b.item_count ?? b.items?.length ?? 0;
                                const full = count >= MAX_ITEMS;
                                return (
                                  <option key={b.id} value={b.id} disabled={full}>
                                    {b.name}
                                    {full ? " (full)" : ` (${count})`}
                                  </option>
                                );
                              })}
                            </select>
                          </div>
                        )}
                        <button
                          type="button"
                          disabled={deletingIds.has(item.id)}
                          className="relative z-20 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-loss hover:bg-loss/10 disabled:opacity-40"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            void removeStock(item.id);
                          }}
                          aria-label={`Remove ${item.ticker}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/50 px-4 py-2.5 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-gain" /> Green: High
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-loss" /> Red: Low
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Bell className="h-3 w-3" /> Bell: Alert Triggered
            </span>
          </div>
          <div className="tabular-nums">
            {dataUpdatedAt
              ? `Last updated ${new Date(dataUpdatedAt).toLocaleTimeString("en-IN")}`
              : null}
            {" · "}
            LTP delayed ~1–2 min
          </div>
        </div>
      </section>
    </div>
  );
}
