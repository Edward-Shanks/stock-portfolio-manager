"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useWatchlists } from "@/hooks/use-portfolio";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatINR, formatPct, pnlClass } from "@/lib/utils";
import { useQueryClient } from "@tanstack/react-query";

export default function WatchlistPage() {
  const { data, isLoading } = useWatchlists();
  const qc = useQueryClient();
  const [ticker, setTicker] = useState("");
  const list = data?.[0];

  const add = async () => {
    if (!list || !ticker.trim()) return;
    try {
      await api.post(`/watchlist/${list.id}/items`, {
        ticker: ticker.trim().toUpperCase(),
        exchange: "NSE",
      });
      setTicker("");
      qc.invalidateQueries({ queryKey: ["watchlists"] });
      toast.success("Added to watchlist");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  };

  const remove = async (id: string) => {
    await api.delete(`/watchlist/items/${id}`);
    qc.invalidateQueries({ queryKey: ["watchlists"] });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-3xl tracking-tight">
          Watchlist
        </h1>
        <p className="text-sm text-muted-foreground">Track tickers outside your portfolio</p>
      </div>

      <div className="flex gap-2">
        <Input
          className="max-w-xs"
          placeholder="Add ticker e.g. RELIANCE"
          value={ticker}
          onChange={(e) => setTicker(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
        />
        <Button onClick={add}>Add</Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-foreground">{list?.name || "Default"}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {isLoading && <p className="text-muted-foreground">Loading…</p>}
          {(list?.items || []).map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between rounded-xl bg-muted/30 px-3 py-2"
            >
              <div>
                <p className="font-medium">{item.ticker}</p>
                <p className="text-xs text-muted-foreground">
                  {item.company_name || item.exchange}
                </p>
              </div>
              <div className="flex items-center gap-4">
                <div className="text-right">
                  <p className="tabular-nums">{formatINR(item.ltp)}</p>
                  <p className={`text-xs tabular-nums ${pnlClass(item.day_change_percent)}`}>
                    {formatPct(item.day_change_percent)}
                  </p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => remove(item.id)}>
                  Remove
                </Button>
              </div>
            </div>
          ))}
          {!isLoading && (list?.items || []).length === 0 && (
            <p className="text-sm text-muted-foreground">Watchlist is empty</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
