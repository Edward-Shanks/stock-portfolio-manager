"use client";

import { useQuery } from "@tanstack/react-query";
import { Line, LineChart, ResponsiveContainer } from "recharts";
import { api } from "@/lib/api";

type AnalystChart = { chart?: { close: number }[] };

export function TickerSparkline({ ticker }: { ticker: string }) {
  const chart = useQuery({
    queryKey: ["holding-sparkline", ticker, "NSE"],
    queryFn: () => api.get<AnalystChart>(`/research/analyst/${encodeURIComponent(ticker)}?exchange=NSE`),
    enabled: !!ticker,
    staleTime: 5 * 60_000,
    retry: 0,
  });
  const points = (chart.data?.chart || []).slice(-30).map((point) => ({ close: point.close }));
  if (chart.isLoading) return <span className="text-[11px] text-muted-foreground">…</span>;
  if (points.length < 2) return <span className="text-[11px] text-muted-foreground">—</span>;
  const up = points[points.length - 1].close >= points[0].close;
  return (
    <div className="h-8 w-24" aria-label={`${ticker} 30-day sparkline`}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points}>
          <Line type="monotone" dataKey="close" stroke={up ? "var(--gain, #16a34a)" : "var(--loss, #e11d48)"} dot={false} strokeWidth={1.5} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
