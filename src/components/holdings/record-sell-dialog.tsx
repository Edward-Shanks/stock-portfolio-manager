"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Power, X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Holding, TradeHistory } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatINR, formatNumber, pnlClass } from "@/lib/utils";

export function RecordSellDialog({
  holding,
  open,
  onClose,
}: {
  holding: Holding | null;
  open: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [qty, setQty] = useState("");
  const [price, setPrice] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!holding || !open) return;
    setQty(String(holding.quantity));
    setPrice(
      holding.current_price != null
        ? String(holding.current_price)
        : holding.recommended_sell != null
          ? String(holding.recommended_sell)
          : ""
    );
    setNotes("");
  }, [holding, open]);

  if (!open || !holding) return null;

  const qtyN = Number(qty);
  const priceN = Number(price);
  const valid =
    Number.isFinite(qtyN) &&
    qtyN > 0 &&
    qtyN <= holding.quantity + 1e-9 &&
    Number.isFinite(priceN) &&
    priceN > 0;
  const invested = valid ? qtyN * holding.avg_buy_price : 0;
  const proceeds = valid ? qtyN * priceN : 0;
  const pnl = proceeds - invested;

  const submit = async () => {
    if (!valid) {
      toast.error("Enter a valid quantity and sell price");
      return;
    }
    setSaving(true);
    try {
      const res = await api.post<{
        ok: boolean;
        closed: boolean;
        remaining_qty: number;
        trade: TradeHistory;
      }>(`/holdings/${holding.id}/sell`, {
        quantity: qtyN,
        sell_price: priceN,
        notes: notes.trim() || null,
      });
      toast.success(
        res.closed
          ? `Sold all ${holding.ticker || "shares"} — position closed`
          : `Sold ${formatNumber(qtyN, 2)} ${holding.ticker || ""} · ${formatNumber(res.remaining_qty, 2)} left`
      );
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["holdings"] }),
        qc.invalidateQueries({ queryKey: ["portfolio-summary"] }),
        qc.invalidateQueries({ queryKey: ["recommendations"] }),
        qc.invalidateQueries({ queryKey: ["trades"] }),
      ]);
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Sell failed");
    } finally {
      setSaving(false);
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
      <div className="relative z-10 w-full max-w-md rounded-2xl border border-border/60 bg-card p-5 shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Power className="h-4 w-4 text-loss" />
              <h2 className="font-heading text-lg font-semibold text-foreground">Record sell</h2>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {holding.ticker || "—"} · {holding.company_name || "Holding"}
            </p>
          </div>
          <button
            type="button"
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Quantity (max {formatNumber(holding.quantity, 2)})</Label>
            <Input
              type="number"
              min={0}
              step="any"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Sell price</Label>
            <Input
              type="number"
              min={0}
              step="any"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Notes (optional)</Label>
            <Input
              value={notes}
              placeholder="Reason / broker / order id"
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-border/50 bg-muted/30 p-3 text-xs">
          <div>
            <p className="text-muted-foreground">Invested</p>
            <p className="font-medium tabular-nums">{formatINR(invested, 0)}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Proceeds</p>
            <p className="font-medium tabular-nums">{formatINR(proceeds, 0)}</p>
          </div>
          <div>
            <p className="text-muted-foreground">P&amp;L</p>
            <p className={`font-medium tabular-nums ${pnlClass(pnl)}`}>{formatINR(pnl, 0)}</p>
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" variant="destructive" disabled={!valid || saving} onClick={submit}>
            <Power className="h-4 w-4" />
            {saving ? "Recording…" : "Confirm sell"}
          </Button>
        </div>
      </div>
    </div>
  );
}
