"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useBuyCalc, useSellCalc } from "@/hooks/use-portfolio";
import { formatINR, formatPct, formatNumber, pnlClass } from "@/lib/utils";

export function BuyMoreCalculator({
  defaults,
}: {
  defaults?: {
    qty?: number;
    avg?: number;
    ltp?: number;
  };
}) {
  const [qty, setQty] = useState(defaults?.qty ?? 100);
  const [avg, setAvg] = useState(defaults?.avg ?? 100);
  const [ltp, setLtp] = useState(defaults?.ltp ?? 90);
  const [desired, setDesired] = useState(95);
  const calc = useBuyCalc();

  useEffect(() => {
    const t = setTimeout(() => {
      calc.mutate({
        current_qty: qty,
        avg_price: avg,
        current_price: ltp,
        desired_avg: desired,
      });
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qty, avg, ltp, desired]);

  const r = calc.data;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-foreground">Buy More Calculator</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Current Qty" value={qty} onChange={setQty} />
          <Field label="Average Price" value={avg} onChange={setAvg} />
          <Field label="Current Price" value={ltp} onChange={setLtp} />
          <Field label="Desired Average" value={desired} onChange={setDesired} />
        </div>
        <div className="grid grid-cols-2 gap-3 rounded-xl bg-muted/40 p-4 text-sm">
          <Result label="Suggested Qty" value={formatNumber(r?.suggested_qty, 0)} />
          <Result label="New Average" value={formatINR(r?.new_avg)} />
          <Result label="Break-even %" value={formatPct(r?.breakeven_pct)} />
          <Result label="Investment Required" value={formatINR(r?.investment_required)} />
          <Result label="Total Qty" value={formatNumber(r?.total_qty, 2)} />
          <Result label="Total Invested" value={formatINR(r?.total_invested)} />
        </div>
      </CardContent>
    </Card>
  );
}

export function SellCalculator({
  defaults,
}: {
  defaults?: { qty?: number; avg?: number; sell?: number };
}) {
  const [qty, setQty] = useState(defaults?.qty ?? 100);
  const [avg, setAvg] = useState(defaults?.avg ?? 100);
  const [sell, setSell] = useState(defaults?.sell ?? 125);
  const [sellQty, setSellQty] = useState(defaults?.qty ?? 50);
  const [ltcg, setLtcg] = useState(false);
  const calc = useSellCalc();

  useEffect(() => {
    const t = setTimeout(() => {
      calc.mutate({
        quantity: qty,
        avg_price: avg,
        sell_price: sell,
        sell_qty: sellQty,
        is_long_term: ltcg,
      });
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qty, avg, sell, sellQty, ltcg]);

  const r = calc.data;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-foreground">Sell Calculator</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Holdings Qty" value={qty} onChange={setQty} />
          <Field label="Avg Price" value={avg} onChange={setAvg} />
          <Field label="Sell Price" value={sell} onChange={setSell} />
          <Field label="Sell Qty" value={sellQty} onChange={setSellQty} />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={ltcg} onChange={(e) => setLtcg(e.target.checked)} />
          Long-term (LTCG 12.5%)
        </label>
        <div className="grid grid-cols-2 gap-3 rounded-xl bg-muted/40 p-4 text-sm">
          <Result label="Proceeds" value={formatINR(r?.proceeds)} />
          <Result label="Cost Basis" value={formatINR(r?.cost_basis)} />
          <Result label="Profit" value={formatINR(r?.profit)} className={pnlClass(r?.profit)} />
          <Result label="Profit %" value={formatPct(r?.profit_pct)} className={pnlClass(r?.profit)} />
          <Result label="Tax Estimate" value={formatINR(r?.tax_estimate)} />
          <Result label="Net Profit" value={formatINR(r?.net_profit)} className={pnlClass(r?.net_profit)} />
          <Result label="Remaining Qty" value={formatNumber(r?.remaining_qty, 0)} />
        </div>
      </CardContent>
    </Card>
  );
}

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Input
        type="number"
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

function Result({
  label,
  value,
  className,
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div>
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className={`font-semibold tabular-nums ${className || ""}`}>{value}</p>
    </div>
  );
}
