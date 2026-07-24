from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


@dataclass
class RecommendationResult:
    status: str
    recommended_sell_price: float | None
    recommended_buy_price: float | None
    suggested_buy_qty: float | None
    new_avg_price: float | None
    new_breakeven_pct: float | None
    reasoning: str
    extras: dict[str, Any] = field(default_factory=dict)


class RecommendationEngine:
    """Rule-based decision support for Indian equity holdings."""

    def evaluate(
        self,
        *,
        avg_buy: float,
        current_price: float | None,
        quantity: float,
        target_gain_pct: float = 25.0,
        stop_loss_pct: float = 10.0,
        dip_threshold_pct: float = 8.0,
        watch_band_pct: float = 5.0,
        week52_high: float | None = None,
        week52_low: float | None = None,
        previous_close: float | None = None,
        sma20: float | None = None,
        rsi: float | None = None,
        needs_confirmation: bool = False,
        ticker: str | None = None,
    ) -> RecommendationResult:
        if current_price is None or current_price <= 0 or avg_buy <= 0:
            return RecommendationResult(
                status="UNAVAILABLE" if ticker is None else "REVIEW",
                recommended_sell_price=None,
                recommended_buy_price=None,
                suggested_buy_qty=None,
                new_avg_price=None,
                new_breakeven_pct=None,
                reasoning="Missing price or average buy data. Needs confirmation.",
            )

        if needs_confirmation:
            return RecommendationResult(
                status="REVIEW",
                recommended_sell_price=round(avg_buy * (1 + target_gain_pct / 100), 2),
                recommended_buy_price=round(avg_buy * (1 - dip_threshold_pct / 100), 2),
                suggested_buy_qty=None,
                new_avg_price=None,
                new_breakeven_pct=None,
                reasoning="Holding flagged for confirmation. Review ISIN match and quantity.",
            )

        pnl_pct = ((current_price - avg_buy) / avg_buy) * 100
        target_price = avg_buy * (1 + target_gain_pct / 100)
        stop_price = avg_buy * (1 - stop_loss_pct / 100)
        buy_zone = avg_buy * (1 - dip_threshold_pct / 100)

        near_resistance = False
        near_support = False
        if week52_high and week52_high > 0:
            near_resistance = current_price >= week52_high * (1 - watch_band_pct / 100)
        if week52_low and week52_low > 0:
            near_support = current_price <= week52_low * (1 + watch_band_pct / 100)

        sideways = False
        if previous_close and previous_close > 0:
            day_move = abs((current_price - previous_close) / previous_close) * 100
            sideways = day_move < 0.5 and abs(pnl_pct) < watch_band_pct

        overbought = rsi is not None and rsi >= 70
        oversold = rsi is not None and rsi <= 30
        above_sma = sma20 is not None and current_price >= sma20
        below_sma = sma20 is not None and current_price < sma20

        reasons: list[str] = []
        status = "HOLD"
        suggested_qty: float | None = None
        new_avg: float | None = None
        breakeven: float | None = None

        # Priority order of rules
        if current_price <= stop_price:
            status = "REVIEW"
            reasons.append(f"Price below stop-loss zone (₹{stop_price:.2f}).")
            reasons.append("Abnormal drawdown — review thesis before adding.")
        elif pnl_pct >= target_gain_pct and (near_resistance or overbought):
            status = "SELL_NOW"
            reasons.append(f"Target gain of {target_gain_pct:.1f}% achieved (now {pnl_pct:.1f}%).")
            if near_resistance:
                reasons.append("Trading near 52-week high / resistance.")
            if overbought:
                reasons.append(f"RSI elevated ({rsi:.0f}) — consider partial profit booking.")
            reasons.append("Suggested: book partial or full profits.")
        elif near_resistance or sideways:
            status = "WATCH"
            if near_resistance:
                reasons.append("Near resistance — wait for breakout or rejection.")
            if sideways:
                reasons.append("Sideways price action — no strong edge.")
            reasons.append("Monitor closely; avoid chasing.")
        elif current_price < avg_buy and pnl_pct <= -dip_threshold_pct * 0.5:
            if near_support or oversold or (below_sma is False or below_sma):
                # Accumulate if within dip threshold (not crash)
                if pnl_pct >= -dip_threshold_pct * 1.5:
                    status = "ACCUMULATE"
                    reasons.append(f"Price below average by {abs(pnl_pct):.1f}%.")
                    reasons.append(f"Within dip threshold ({dip_threshold_pct:.1f}%).")
                    if oversold:
                        reasons.append(f"RSI oversold ({rsi:.0f}).")
                    if near_support:
                        reasons.append("Near support / 52-week low zone.")
                    # Suggest qty to bring avg closer to current
                    desired = (avg_buy + current_price) / 2
                    suggested_qty, new_avg, breakeven = self._buy_more_math(
                        quantity, avg_buy, current_price, desired
                    )
                    reasons.append(
                        f"Suggested buy ~{suggested_qty:.0f} shares to avg down toward ₹{new_avg:.2f}."
                    )
                else:
                    status = "AVOID_ADDING"
                    reasons.append(f"Deep drawdown ({pnl_pct:.1f}%) beyond dip threshold.")
                    reasons.append("Avoid averaging until thesis reconfirmed.")
            else:
                status = "HOLD"
                reasons.append("Below cost but no clear accumulate signal yet.")
        elif pnl_pct > target_gain_pct * 0.7 and not near_resistance:
            status = "AVOID_ADDING"
            reasons.append(f"Extended from cost (+{pnl_pct:.1f}%).")
            reasons.append("Avoid adding at stretched valuations; trail stop.")
        elif above_sma or pnl_pct > 0:
            status = "HOLD"
            reasons.append("Healthy trend / positive momentum vs cost.")
            if above_sma:
                reasons.append("Trading above short-term moving average.")
            reasons.append("Continue holding; reassess at target.")
        else:
            status = "HOLD"
            reasons.append("No strong sell or accumulate signal.")
            reasons.append("Maintain position and monitor.")

        recommended_buy = round(buy_zone, 2)
        if status == "ACCUMULATE":
            recommended_buy = round(min(buy_zone, current_price), 2)

        return RecommendationResult(
            status=status,
            recommended_sell_price=round(target_price, 2),
            recommended_buy_price=recommended_buy,
            suggested_buy_qty=suggested_qty,
            new_avg_price=new_avg,
            new_breakeven_pct=breakeven,
            reasoning=" ".join(reasons),
            extras={
                "pnl_pct": round(pnl_pct, 2),
                "target_price": round(target_price, 2),
                "stop_price": round(stop_price, 2),
                "near_resistance": near_resistance,
                "near_support": near_support,
                "rsi": rsi,
                "sma20": sma20,
            },
        )

    def _buy_more_math(
        self,
        current_qty: float,
        avg_price: float,
        current_price: float,
        desired_avg: float,
    ) -> tuple[float, float, float]:
        if desired_avg >= avg_price or desired_avg <= 0 or current_price <= 0:
            # Default: buy enough that new lot equals 25% of existing value
            qty = max(1.0, round((current_qty * avg_price * 0.25) / current_price))
        else:
            # Solve: (q*avg + x*price)/(q+x) = desired
            # q*avg + x*price = desired*q + desired*x
            # x*(price - desired) = desired*q - q*avg
            denom = current_price - desired_avg
            if denom <= 0:
                qty = max(1.0, round(current_qty * 0.25))
            else:
                qty = (desired_avg * current_qty - current_qty * avg_price) / denom
                qty = max(1.0, round(qty))

        total_qty = current_qty + qty
        new_avg = ((current_qty * avg_price) + (qty * current_price)) / total_qty
        breakeven = ((new_avg - current_price) / current_price) * 100 if current_price else 0
        return float(qty), round(new_avg, 2), round(breakeven, 2)


recommendation_engine = RecommendationEngine()
