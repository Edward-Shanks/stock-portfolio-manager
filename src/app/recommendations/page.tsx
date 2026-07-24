"use client";

import { useRecommendations } from "@/hooks/use-portfolio";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatINR, formatNumber } from "@/lib/utils";

export default function RecommendationsPage() {
  const { data, isLoading } = useRecommendations();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-3xl tracking-tight">
          Recommendations
        </h1>
        <p className="text-sm text-muted-foreground">
          Rule-based hold / sell / accumulate signals with reasoning
        </p>
      </div>

      {isLoading && <p className="text-muted-foreground">Loading…</p>}

      <div className="space-y-3">
        {(data || []).map((r) => (
          <Card key={r.holding_id}>
            <CardContent className="flex flex-col gap-3 p-5 md:flex-row md:items-start md:justify-between">
              <div className="space-y-2">
                <div className="flex items-center gap-3">
                  <p className="font-heading text-xl">
                    {r.ticker || "—"}
                  </p>
                  <StatusBadge status={r.status} />
                </div>
                <p className="text-sm text-muted-foreground">{r.company_name}</p>
                <p className="max-w-3xl text-sm leading-relaxed">{r.reasoning}</p>
              </div>
              <div className="grid min-w-[220px] grid-cols-2 gap-2 text-sm">
                <div>
                  <p className="text-[11px] text-muted-foreground">Sell</p>
                  <p className="font-medium tabular-nums">
                    {formatINR(r.recommended_sell_price)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">Buy</p>
                  <p className="font-medium tabular-nums">
                    {formatINR(r.recommended_buy_price)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">Sug. Qty</p>
                  <p className="font-medium tabular-nums">
                    {r.suggested_buy_qty != null
                      ? formatNumber(r.suggested_buy_qty, 0)
                      : "—"}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">New Avg</p>
                  <p className="font-medium tabular-nums">{formatINR(r.new_avg_price)}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
        {!isLoading && (data || []).length === 0 && (
          <p className="text-muted-foreground">
            No recommendations yet. Import holdings and refresh prices.
          </p>
        )}
      </div>
    </div>
  );
}
