"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Folder, Loader2, Search } from "lucide-react";
import { api } from "@/lib/api";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type WatchlistSearchHit = {
  item_id: string;
  ticker: string;
  company_name: string | null;
  isin: string | null;
  exchange: string;
  watchlist_id: string;
  watchlist_name: string | null;
};

function useDebounced(value: string, ms: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

export function GlobalWatchlistSearch({ className }: { className?: string }) {
  const router = useRouter();
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const debounced = useDebounced(query.trim(), 220);

  const search = useQuery({
    queryKey: ["watchlist-search", debounced],
    queryFn: () =>
      api.get<WatchlistSearchHit[]>(
        `/watchlist/search?q=${encodeURIComponent(debounced)}&limit=12`
      ),
    enabled: debounced.length >= 1,
    staleTime: 15_000,
  });

  const hits = search.data ?? [];

  useEffect(() => {
    setActiveIdx(0);
  }, [debounced, hits.length]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const goTo = (hit: WatchlistSearchHit) => {
    setOpen(false);
    setQuery("");
    const params = new URLSearchParams({
      bucket: hit.watchlist_id,
      ticker: hit.ticker,
    });
    router.push(`/watchlist?${params.toString()}`);
  };

  const showPanel = open && debounced.length >= 1;

  return (
    <div ref={rootRef} className={cn("relative", className)}>
      <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
      <Input
        className="w-64 pl-8 lg:w-72"
        placeholder="Search watchlists…"
        value={query}
        role="combobox"
        aria-expanded={showPanel}
        aria-controls={listId}
        aria-autocomplete="list"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (!showPanel) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActiveIdx((i) => Math.min(i + 1, Math.max(hits.length - 1, 0)));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActiveIdx((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter" && hits[activeIdx]) {
            e.preventDefault();
            goTo(hits[activeIdx]);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />

      {showPanel && (
        <div
          id={listId}
          role="listbox"
          className="absolute right-0 z-50 mt-1 w-[min(100vw-2rem,22rem)] overflow-hidden rounded-xl border border-border/70 bg-card shadow-lg"
        >
          {search.isFetching && (
            <p className="flex items-center gap-2 px-3 py-2.5 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Searching…
            </p>
          )}
          {!search.isFetching && hits.length === 0 && (
            <p className="px-3 py-3 text-xs text-muted-foreground">
              No watchlist matches for “{debounced}”
            </p>
          )}
          {hits.map((hit, idx) => (
            <button
              key={hit.item_id}
              type="button"
              role="option"
              aria-selected={idx === activeIdx}
              className={cn(
                "flex w-full items-start gap-2.5 px-3 py-2.5 text-left transition-colors",
                idx === activeIdx ? "bg-accent" : "hover:bg-accent/60"
              )}
              onMouseEnter={() => setActiveIdx(idx)}
              onClick={() => goTo(hit)}
            >
              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-muted font-heading text-[10px] font-semibold">
                {(hit.ticker || "?").slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold leading-tight">
                  {hit.ticker}
                  {hit.exchange ? (
                    <span className="ml-1.5 text-[10px] font-normal uppercase text-muted-foreground">
                      {hit.exchange}
                    </span>
                  ) : null}
                </p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {hit.company_name || "—"}
                </p>
                <p className="mt-0.5 flex items-center gap-1 truncate text-[10px] text-muted-foreground">
                  <Folder className="h-3 w-3 shrink-0" />
                  {hit.watchlist_name || "Watchlist"}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
