"""Analytical buy/sell suggestions from historical broker trades (not advice)."""

from __future__ import annotations

from dataclasses import asdict, dataclass
from statistics import mean, median
from typing import Any

from backend.services.broker_trades.averages import InstrumentAnalysis

DISCLAIMER = (
    "Analytical suggestions derived from your past broker executions only — "
    "not financial advice. Past patterns do not predict future results."
)


@dataclass
class Suggestion:
    action: str  # BUY_ZONE | SELL_ZONE | HOLD_CONTEXT
    label: str
    price: float | None
    low: float | None
    high: float | None
    reasoning: str

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def suggest_from_history(analysis: InstrumentAnalysis) -> dict[str, Any]:
    buys = [p for p in analysis.timeline if p.side == "BUY"]
    sells = [p for p in analysis.timeline if p.side == "SELL"]
    buy_prices = [p.price for p in buys]
    sell_prices = [p.price for p in sells]
    suggestions: list[Suggestion] = []

    if buy_prices:
        lo, hi = min(buy_prices), max(buy_prices)
        med = median(buy_prices)
        suggestions.append(
            Suggestion(
                action="BUY_ZONE",
                label="Typical historical entry zone",
                price=round(med, 2),
                low=round(lo, 2),
                high=round(hi, 2),
                reasoning=(
                    f"Based on {len(buy_prices)} past buy execution(s), entries ranged "
                    f"₹{lo:.2f}–₹{hi:.2f} (median ₹{med:.2f}). Average buy cost across "
                    f"all buys is ₹{(analysis.avg_buy_price or 0):.2f}."
                ),
            )
        )

    if sell_prices:
        lo, hi = min(sell_prices), max(sell_prices)
        med = median(sell_prices)
        suggestions.append(
            Suggestion(
                action="SELL_ZONE",
                label="Typical historical exit zone",
                price=round(med, 2),
                low=round(lo, 2),
                high=round(hi, 2),
                reasoning=(
                    f"Based on {len(sell_prices)} past sell execution(s), exits ranged "
                    f"₹{lo:.2f}–₹{hi:.2f} (median ₹{med:.2f}). Quantity-weighted average "
                    f"sell price is ₹{(analysis.avg_sell_price or 0):.2f}."
                ),
            )
        )

    if analysis.open_qty > 0 and analysis.open_avg_cost is not None:
        cost = analysis.open_avg_cost
        # Suggest a reference exit near historical sell median or +target from cost
        ref = median(sell_prices) if sell_prices else cost * 1.08
        suggestions.append(
            Suggestion(
                action="HOLD_CONTEXT",
                label="Open position cost basis",
                price=round(cost, 2),
                low=round(cost * 0.95, 2),
                high=round(max(ref, cost * 1.05), 2),
                reasoning=(
                    f"Open quantity {analysis.open_qty:g} at average cost ₹{cost:.2f} "
                    f"(invested ≈ ₹{(analysis.open_invested or 0):.2f}). "
                    f"Cumulative realized P&L from closed lots: ₹{analysis.realized_pnl:.2f}. "
                    f"A reference exit near ₹{ref:.2f} is shown from past sells or ~8% above cost "
                    f"when no sells exist."
                ),
            )
        )
    elif analysis.realized_pnl != 0:
        suggestions.append(
            Suggestion(
                action="HOLD_CONTEXT",
                label="Closed position outcome",
                price=None,
                low=None,
                high=None,
                reasoning=(
                    f"No open quantity. Realized P&L across sells: ₹{analysis.realized_pnl:.2f}. "
                    f"Avg buy ₹{(analysis.avg_buy_price or 0):.2f} vs avg sell "
                    f"₹{(analysis.avg_sell_price or 0):.2f}."
                ),
            )
        )

    if not suggestions:
        suggestions.append(
            Suggestion(
                action="HOLD_CONTEXT",
                label="Insufficient history",
                price=None,
                low=None,
                high=None,
                reasoning="Not enough executed buys/sells to derive entry/exit ranges yet.",
            )
        )

    win_sells = [p for p in sells if (p.realized_pnl or 0) > 0]
    loss_sells = [p for p in sells if (p.realized_pnl or 0) < 0]
    pattern = {
        "winning_sells": len(win_sells),
        "losing_sells": len(loss_sells),
        "avg_realized_per_sell": round(mean([p.realized_pnl or 0 for p in sells]), 4)
        if sells
        else None,
    }

    return {
        "disclaimer": DISCLAIMER,
        "suggestions": [s.to_dict() for s in suggestions],
        "pattern": pattern,
    }
