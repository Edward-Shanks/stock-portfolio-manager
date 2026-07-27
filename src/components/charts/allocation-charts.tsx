"use client";

import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import { Card, CardContent } from "@/components/ui/card";
import { formatINR, formatPct, pnlClass, cn } from "@/lib/utils";
import type { AllocationSlice, PortfolioSummary } from "@/types";

type DonutCardProps = {
  title: string;
  categoryHeader: string;
  rows: AllocationSlice[];
};

function signedINR(value: number) {
  const abs = formatINR(Math.abs(value));
  if (value > 0) return `+${abs}`;
  if (value < 0) return `-${abs}`;
  return abs;
}

function signedPctParen(value: number) {
  return `(${formatPct(value)})`;
}

function AllocationDonutCard({ title, categoryHeader, rows }: DonutCardProps) {
  const chartData = rows
    .filter((r) => (r.current_value || 0) > 0)
    .map((r) => ({
      ...r,
      value: r.current_value,
    }));

  return (
    <Card className="overflow-hidden border-border/50 bg-card/90">
      <CardContent className="p-5 sm:p-6">
        <h3 className="font-heading text-base font-semibold tracking-tight text-foreground">
          {title}
        </h3>

        <div className="relative mx-auto mt-2 h-[220px] w-full max-w-[280px]">
          {chartData.length === 0 ? (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
              No allocation data
            </div>
          ) : (
            <>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={chartData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={68}
                    outerRadius={96}
                    paddingAngle={1.5}
                    stroke="transparent"
                  >
                    {chartData.map((entry, i) => (
                      <Cell key={`${entry.name}-${i}`} fill={entry.color || "#64748b"} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(v) => formatINR(Number(v))}
                    contentStyle={{
                      background: "var(--popover)",
                      border: "1px solid var(--border)",
                      borderRadius: 12,
                      fontSize: 12,
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <p className="max-w-[88px] text-center text-[13px] font-medium leading-tight text-muted-foreground">
                  {title}
                </p>
              </div>
            </>
          )}
        </div>

        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[320px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-border/60 text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="pb-3 pr-3 text-left font-medium">{categoryHeader}</th>
                <th className="pb-3 px-2 text-right font-medium">
                  Current
                  <span className="block normal-case tracking-normal text-[10px] opacity-70">
                    (Allocation)
                  </span>
                </th>
                <th className="pb-3 pl-2 text-right font-medium">
                  Returns
                  <span className="block normal-case tracking-normal text-[10px] opacity-70">
                    (%)
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.name} className="border-b border-border/30 last:border-0">
                  <td className="py-3.5 pr-3 align-middle">
                    <div className="flex items-start gap-2.5">
                      <span
                        className="mt-0.5 h-9 w-1 shrink-0 rounded-full"
                        style={{ background: row.color || "#64748b" }}
                      />
                      <div>
                        <p className="font-medium leading-tight text-foreground">{row.name}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {row.count} {row.count === 1 ? "stock" : "stocks"}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-2 py-3.5 text-right align-middle">
                    <p className="font-medium tabular-nums text-foreground">
                      {formatINR(row.current_value)}
                    </p>
                    <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                      {row.allocation_pct.toFixed(2)}%
                    </p>
                  </td>
                  <td className="py-3.5 pl-2 text-right align-middle">
                    <p className={cn("font-medium tabular-nums", pnlClass(row.pnl))}>
                      {signedINR(row.pnl)}
                    </p>
                    <p className={cn("mt-0.5 text-xs tabular-nums", pnlClass(row.pnl_percent))}>
                      {signedPctParen(row.pnl_percent)}
                    </p>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={3} className="py-8 text-center text-muted-foreground">
                    Import holdings to see breakdown
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

export function AllocationCharts({ data }: { data?: PortfolioSummary }) {
  const market = data?.market_cap_allocation || [];
  const sectors = data?.sector_allocation || [];
  const industries = data?.industry_allocation || [];

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <AllocationDonutCard
          title="Market cap"
          categoryHeader="Market cap"
          rows={market}
        />
        <AllocationDonutCard
          title="Sector allocation"
          categoryHeader="Sectors"
          rows={sectors}
        />
        <AllocationDonutCard
          title="Industry allocation"
          categoryHeader="Industries"
          rows={industries}
        />
      </div>
    </div>
  );
}
