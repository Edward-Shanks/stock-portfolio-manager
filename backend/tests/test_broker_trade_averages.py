from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime

from backend.services.broker_trades.averages import analyze_trades, trade_unit_price
from backend.services.broker_trades.parser import parse_trading_file
from backend.services.broker_trades.recommendations import suggest_from_history
from backend.tests.test_broker_trade_parser import CUPID_CSV


@dataclass
class T:
    side: str
    quantity: float
    value: float
    price: float
    exchange: str
    exchange_order_id: str
    executed_at: datetime
    symbol: str = "CUPID"
    isin: str | None = "INE509F01029"
    stock_name: str | None = "CUPID LIMITED"
    instrument_key: str = "INE509F01029"


def test_unit_price():
    assert trade_unit_price(258.54, 2) == 129.27


def test_cupid_open_position_and_avgs():
    parsed = parse_trading_file(CUPID_CSV.encode("utf-8"), "cupid.csv")
    analysis = analyze_trades(parsed.valid_rows, instrument_key="INE509F01029")

    buy_qty = sum(r.quantity for r in parsed.valid_rows if r.side == "BUY")
    sell_qty = sum(r.quantity for r in parsed.valid_rows if r.side == "SELL")
    assert buy_qty == 77
    assert sell_qty == 62
    assert analysis.open_qty == 15
    assert analysis.buy_qty == 77
    assert analysis.sell_qty == 62
    assert analysis.avg_buy_price is not None
    assert analysis.avg_sell_price is not None
    # Weighted avg buy = total buy value / buy qty
    buy_value = sum(r.value for r in parsed.valid_rows if r.side == "BUY")
    assert abs(analysis.avg_buy_price - (buy_value / buy_qty)) < 1e-6


def test_multi_exchange_same_timestamp_both_count():
    parsed = parse_trading_file(CUPID_CSV.encode("utf-8"), "cupid.csv")
    analysis = analyze_trades(parsed.valid_rows)
    # After 01-09 buys (10 BSE + 10 NSE) following prior net position:
    # Prior: buy2 - sell2 + buy20 - sell20 = 0, then +20 → position 20 before 16-09 sell
    points = analysis.timeline
    sept1 = [p for p in points if p.executed_at.date().isoformat() == "2026-09-01"]
    assert len(sept1) == 2
    assert {p.exchange for p in sept1} == {"BSE", "NSE"}
    # After both 01-09 buys, position should be 20
    assert sept1[-1].position_after == 20


def test_realized_pnl_on_sell_uses_avg_cost():
    # Buy 10 @ 100, sell 10 @ 120 → realized 200
    trades = [
        T(
            side="BUY",
            quantity=10,
            value=1000,
            price=100,
            exchange="NSE",
            exchange_order_id="1",
            executed_at=datetime(2026, 1, 1, 10, 0),
        ),
        T(
            side="SELL",
            quantity=10,
            value=1200,
            price=120,
            exchange="NSE",
            exchange_order_id="2",
            executed_at=datetime(2026, 1, 2, 10, 0),
        ),
    ]
    analysis = analyze_trades(trades)
    assert analysis.open_qty == 0
    assert abs(analysis.realized_pnl - 200) < 1e-6
    assert analysis.timeline[1].realized_pnl == 200


def test_weighted_avg_cost_across_buys():
    trades = [
        T(
            side="BUY",
            quantity=10,
            value=1000,
            price=100,
            exchange="NSE",
            exchange_order_id="1",
            executed_at=datetime(2026, 1, 1, 10, 0),
        ),
        T(
            side="BUY",
            quantity=10,
            value=2000,
            price=200,
            exchange="BSE",
            exchange_order_id="2",
            executed_at=datetime(2026, 1, 1, 10, 0),
        ),
        T(
            side="SELL",
            quantity=10,
            value=1500,
            price=150,
            exchange="NSE",
            exchange_order_id="3",
            executed_at=datetime(2026, 1, 2, 10, 0),
        ),
    ]
    analysis = analyze_trades(trades)
    # Avg cost after two buys = 150; sell 10 @ 150 → realized 0; open 10 @ 150
    assert analysis.open_qty == 10
    assert abs((analysis.open_avg_cost or 0) - 150) < 1e-6
    assert abs(analysis.realized_pnl) < 1e-6


def test_recommendations_include_disclaimer():
    parsed = parse_trading_file(CUPID_CSV.encode("utf-8"), "cupid.csv")
    analysis = analyze_trades(parsed.valid_rows)
    rec = suggest_from_history(analysis)
    assert "not financial advice" in rec["disclaimer"].lower()
    assert rec["suggestions"]
    actions = {s["action"] for s in rec["suggestions"]}
    assert "BUY_ZONE" in actions
    assert "SELL_ZONE" in actions
