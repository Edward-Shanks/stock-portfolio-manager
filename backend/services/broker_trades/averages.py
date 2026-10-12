"""Quantity-weighted averages, running position, and realized P&L."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from datetime import datetime
from typing import Any, Iterable, Protocol


class TradeLike(Protocol):
    side: str
    quantity: float
    value: float
    price: float
    exchange: str
    exchange_order_id: str
    executed_at: datetime
    symbol: str
    isin: str | None
    stock_name: str | None
    instrument_key: str


@dataclass
class TimelinePoint:
    side: str
    quantity: float
    value: float
    price: float
    exchange: str
    exchange_order_id: str
    executed_at: datetime
    symbol: str
    isin: str | None
    stock_name: str | None
    position_after: float
    avg_cost_after: float | None
    realized_pnl: float | None = None
    running_realized_pnl: float = 0.0

    def to_dict(self) -> dict[str, Any]:
        d = asdict(self)
        d["executed_at"] = self.executed_at.isoformat() if self.executed_at else None
        return d


@dataclass
class InstrumentAnalysis:
    instrument_key: str
    symbol: str | None
    isin: str | None
    stock_name: str | None
    buy_qty: float = 0.0
    buy_value: float = 0.0
    sell_qty: float = 0.0
    sell_value: float = 0.0
    avg_buy_price: float | None = None
    avg_sell_price: float | None = None
    open_qty: float = 0.0
    open_avg_cost: float | None = None
    open_invested: float | None = None
    realized_pnl: float = 0.0
    trade_count: int = 0
    timeline: list[TimelinePoint] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "instrument_key": self.instrument_key,
            "symbol": self.symbol,
            "isin": self.isin,
            "stock_name": self.stock_name,
            "buy_qty": round(self.buy_qty, 6),
            "buy_value": round(self.buy_value, 4),
            "sell_qty": round(self.sell_qty, 6),
            "sell_value": round(self.sell_value, 4),
            "avg_buy_price": round(self.avg_buy_price, 4) if self.avg_buy_price is not None else None,
            "avg_sell_price": round(self.avg_sell_price, 4)
            if self.avg_sell_price is not None
            else None,
            "open_qty": round(self.open_qty, 6),
            "open_avg_cost": round(self.open_avg_cost, 4) if self.open_avg_cost is not None else None,
            "open_invested": round(self.open_invested, 4) if self.open_invested is not None else None,
            "realized_pnl": round(self.realized_pnl, 4),
            "trade_count": self.trade_count,
            "timeline": [p.to_dict() for p in self.timeline],
        }


def trade_unit_price(value: float, quantity: float) -> float:
    if quantity == 0:
        raise ValueError("quantity must be non-zero")
    return value / quantity


def _sort_key(t: TradeLike) -> tuple:
    return (t.executed_at, t.exchange_order_id or "", t.exchange or "", t.side)


def analyze_trades(
    trades: Iterable[TradeLike],
    *,
    instrument_key: str | None = None,
) -> InstrumentAnalysis:
    """Chronological weighted-average cost analysis for one instrument."""
    ordered = sorted(list(trades), key=_sort_key)
    if not ordered:
        return InstrumentAnalysis(
            instrument_key=instrument_key or "UNKNOWN",
            symbol=None,
            isin=None,
            stock_name=None,
        )

    key = instrument_key or getattr(ordered[0], "instrument_key", None) or ordered[0].symbol
    symbol = ordered[0].symbol
    isin = ordered[0].isin
    stock_name = ordered[0].stock_name

    position = 0.0
    avg_cost = 0.0
    buy_qty = buy_value = 0.0
    sell_qty = sell_value = 0.0
    realized_total = 0.0
    timeline: list[TimelinePoint] = []

    for t in ordered:
        side = (t.side or "").upper()
        qty = float(t.quantity)
        value = float(t.value)
        price = float(t.price) if t.price else trade_unit_price(value, qty)
        realized: float | None = None

        if side == "BUY":
            new_pos = position + qty
            if new_pos > 0:
                avg_cost = ((position * avg_cost) + value) / new_pos if position > 0 else price
            position = new_pos
            buy_qty += qty
            buy_value += value
        elif side == "SELL":
            if qty > position + 1e-9:
                # Allow oversell reporting; realize on available, leave negative open
                sell_from = position
            else:
                sell_from = qty
            realized = (price - avg_cost) * sell_from if sell_from > 0 else 0.0
            realized_total += realized
            position -= qty
            if position <= 1e-12:
                position = 0.0
                # avg_cost retained only while open; reset when flat
                if position == 0:
                    avg_cost = 0.0
            sell_qty += qty
            sell_value += value
        else:
            continue

        timeline.append(
            TimelinePoint(
                side=side,
                quantity=qty,
                value=value,
                price=price,
                exchange=t.exchange,
                exchange_order_id=t.exchange_order_id,
                executed_at=t.executed_at,
                symbol=t.symbol,
                isin=t.isin,
                stock_name=t.stock_name,
                position_after=round(position, 6),
                avg_cost_after=round(avg_cost, 6) if position > 0 else None,
                realized_pnl=round(realized, 4) if realized is not None else None,
                running_realized_pnl=round(realized_total, 4),
            )
        )

        # Prefer non-empty identity fields
        if t.symbol:
            symbol = t.symbol
        if t.isin:
            isin = t.isin
        if t.stock_name:
            stock_name = t.stock_name

    return InstrumentAnalysis(
        instrument_key=key,
        symbol=symbol,
        isin=isin,
        stock_name=stock_name,
        buy_qty=buy_qty,
        buy_value=buy_value,
        sell_qty=sell_qty,
        sell_value=sell_value,
        avg_buy_price=(buy_value / buy_qty) if buy_qty else None,
        avg_sell_price=(sell_value / sell_qty) if sell_qty else None,
        open_qty=position,
        open_avg_cost=avg_cost if position > 0 else None,
        open_invested=(avg_cost * position) if position > 0 else None,
        realized_pnl=realized_total,
        trade_count=len(timeline),
        timeline=timeline,
    )
