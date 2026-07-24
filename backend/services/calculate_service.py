from __future__ import annotations


def calculate_buy(
    current_qty: float,
    avg_price: float,
    current_price: float,
    desired_avg: float | None = None,
    additional_qty: float | None = None,
    budget: float | None = None,
) -> dict[str, float]:
    if additional_qty is not None and additional_qty > 0:
        qty = additional_qty
    elif budget is not None and budget > 0 and current_price > 0:
        qty = budget / current_price
    elif desired_avg is not None and 0 < desired_avg < avg_price and current_price > 0:
        denom = current_price - desired_avg
        if denom <= 0:
            qty = max(1.0, current_qty * 0.25)
        else:
            qty = (desired_avg * current_qty - current_qty * avg_price) / denom
            qty = max(0.0, qty)
    else:
        qty = max(1.0, round(current_qty * 0.25))

    total_qty = current_qty + qty
    total_invested = (current_qty * avg_price) + (qty * current_price)
    new_avg = total_invested / total_qty if total_qty else avg_price
    breakeven_pct = ((new_avg - current_price) / current_price) * 100 if current_price else 0

    return {
        "suggested_qty": round(qty, 4),
        "new_avg": round(new_avg, 4),
        "breakeven_pct": round(breakeven_pct, 4),
        "investment_required": round(qty * current_price, 2),
        "total_qty": round(total_qty, 4),
        "total_invested": round(total_invested, 2),
    }


def calculate_sell(
    quantity: float,
    avg_price: float,
    sell_price: float,
    sell_qty: float | None = None,
    stcg_rate: float = 0.20,
    ltcg_rate: float = 0.125,
    is_long_term: bool = False,
) -> dict[str, float]:
    sq = sell_qty if sell_qty is not None else quantity
    sq = min(max(sq, 0), quantity)
    proceeds = sq * sell_price
    cost_basis = sq * avg_price
    profit = proceeds - cost_basis
    profit_pct = (profit / cost_basis * 100) if cost_basis else 0
    rate = ltcg_rate if is_long_term else stcg_rate
    tax = max(0.0, profit) * rate
    return {
        "sell_qty": round(sq, 4),
        "remaining_qty": round(quantity - sq, 4),
        "proceeds": round(proceeds, 2),
        "cost_basis": round(cost_basis, 2),
        "profit": round(profit, 2),
        "profit_pct": round(profit_pct, 4),
        "tax_estimate": round(tax, 2),
        "net_profit": round(profit - tax, 2),
    }
