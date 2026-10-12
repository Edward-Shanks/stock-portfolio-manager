"""Match broker trades to holdings / watchlist items."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Iterable

from backend.services.broker_trades.parser import normalize_name


@dataclass
class MatchTarget:
    kind: str  # holding | watchlist
    id: str
    ticker: str | None
    isin: str | None
    company_name: str | None


@dataclass
class MatchResult:
    holding_id: str | None = None
    watchlist_item_id: str | None = None
    method: str = "unmatched"


def build_targets(
    holdings: Iterable[Any],
    watchlist_items: Iterable[Any],
) -> list[MatchTarget]:
    targets: list[MatchTarget] = []
    for h in holdings:
        targets.append(
            MatchTarget(
                kind="holding",
                id=h.id,
                ticker=(h.ticker or None),
                isin=(h.isin or None),
                company_name=(h.company_name or None),
            )
        )
    for w in watchlist_items:
        targets.append(
            MatchTarget(
                kind="watchlist",
                id=w.id,
                ticker=(w.ticker or None),
                isin=(getattr(w, "isin", None) or None),
                company_name=(getattr(w, "company_name", None) or None),
            )
        )
    return targets


def match_trade(
    *,
    isin: str | None,
    symbol: str | None,
    stock_name: str | None,
    targets: list[MatchTarget],
    manual: dict[str, Any] | None = None,
) -> MatchResult:
    """Symbol → ISIN → normalized name. Manual map wins when provided.

    Symbol is the primary cross-portfolio link; real ISIN is secondary identity.
    """
    if manual:
        return MatchResult(
            holding_id=manual.get("holding_id"),
            watchlist_item_id=manual.get("watchlist_item_id"),
            method="manual",
        )

    isin_u = (isin or "").strip().upper() or None
    if isin_u and not (
        len(isin_u) == 12 and isin_u.startswith("IN") and isin_u.isalnum()
    ):
        isin_u = None
    sym_u = (symbol or "").strip().upper() or None
    name_n = normalize_name(stock_name)

    result = MatchResult()

    def apply(t: MatchTarget, method: str) -> None:
        if t.kind == "holding" and result.holding_id is None:
            result.holding_id = t.id
            result.method = method
        elif t.kind == "watchlist" and result.watchlist_item_id is None:
            result.watchlist_item_id = t.id
            if result.method in {"unmatched", ""}:
                result.method = method
            elif result.method != method and "holding" not in result.method:
                result.method = method

    if sym_u:
        for t in targets:
            if (t.ticker or "").strip().upper() == sym_u:
                apply(t, "symbol")
        if result.holding_id or result.watchlist_item_id:
            return result

    if isin_u:
        for t in targets:
            if (t.isin or "").strip().upper() == isin_u:
                apply(t, "isin")
        if result.holding_id or result.watchlist_item_id:
            return result

    if name_n:
        for t in targets:
            if normalize_name(t.company_name) == name_n:
                apply(t, "name")
        if result.holding_id or result.watchlist_item_id:
            return result

    result.method = "unmatched"
    return result
