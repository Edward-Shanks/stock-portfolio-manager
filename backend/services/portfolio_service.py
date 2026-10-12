from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy.orm import Session

from backend.database.models import Holding, MasterStock, Portfolio, Recommendation, Settings, Watchlist, WatchlistItem
from backend.pricing.service import price_service
from backend.recommendation_engine.engine import recommendation_engine
from backend.research.technicals import get_momentum_signals
from backend.services.market_cap import classify_market_cap


MARKET_CAP_ORDER = ["Large cap", "Mid cap", "Small cap", "Others"]
MARKET_CAP_COLORS = {
    "Large cap": "#3B4A9A",
    "Mid cap": "#7EB8DA",
    "Small cap": "#2DD4A8",
    "Others": "#94A3B8",
}

SECTOR_COLORS = [
    "#2DD4A8",
    "#A3E635",
    "#FACC15",
    "#FB923C",
    "#F97316",
    "#60A5FA",
    "#A78BFA",
    "#F472B6",
    "#34D399",
    "#F87171",
    "#38BDF8",
    "#C084FC",
]


class PortfolioService:
    def refresh_prices_and_recs(
        self,
        db: Session,
        force: bool = False,
        portfolio_id: str | None = None,
        settings_id: str | None = None,
    ) -> dict[str, Any]:
        settings = db.get(Settings, settings_id or "default") or db.get(Settings, "default")
        q = db.query(Holding)
        if portfolio_id:
            q = q.filter(Holding.portfolio_id == portfolio_id)
        holdings = q.all()
        updated = 0
        failed = 0

        for h in holdings:
            if not h.ticker and h.status == "UNAVAILABLE":
                failed += 1
                continue

            quote = None
            if h.ticker or h.isin:
                quote = price_service.get_quote(
                    ticker=h.ticker or "",
                    exchange=h.exchange or "NSE",
                    scheme_code=h.scheme_code,
                    asset_type=h.asset_type or "EQUITY",
                    db=db,
                    force=force,
                    isin=h.isin,
                )

            if quote:
                ltp = quote["ltp"]
                h.current_price = ltp
                h.current_value = ltp * h.quantity
                h.pnl = h.current_value - h.invested
                h.pnl_percent = (h.pnl / h.invested * 100) if h.invested else 0
                prev = quote.get("previous_close")
                if prev:
                    h.day_change = (ltp - prev) * h.quantity
                    h.day_change_percent = ((ltp - prev) / prev) * 100
                else:
                    h.day_change = 0
                    h.day_change_percent = 0

                # Yahoo fundamentals: sector / industry / market cap (cached 24h)
                needs_meta = (
                    force
                    or not h.sector
                    or not h.industry
                    or h.market_cap is None
                )
                if needs_meta and (h.asset_type or "EQUITY").upper() == "EQUITY":
                    fund = price_service.get_fundamentals(
                        ticker=h.ticker,
                        exchange=h.exchange or "NSE",
                        force=force,
                    )
                    if fund:
                        if fund.get("sector"):
                            h.sector = fund["sector"]
                        if fund.get("industry"):
                            h.industry = fund["industry"]
                        if fund.get("market_cap") is not None:
                            h.market_cap = fund["market_cap"]
                        # Keep shared master in sync for other users / future imports
                        master = (
                            db.query(MasterStock)
                            .filter(MasterStock.symbol == h.ticker.upper())
                            .first()
                        )
                        if master:
                            if fund.get("sector"):
                                master.sector = fund["sector"]
                            if fund.get("industry"):
                                master.industry = fund["industry"]
                            if fund.get("market_cap") is not None:
                                master.market_cap = fund["market_cap"]

                # RSI / SMA from research technicals (feeds SELL_NOW / ACCUMULATE rules)
                momentum = {"rsi": None, "sma20": None}
                if (h.asset_type or "EQUITY").upper() in {"EQUITY", "ETF"}:
                    momentum = get_momentum_signals(
                        h.ticker,
                        h.exchange or "NSE",
                        force=force,
                    )

                rec = recommendation_engine.evaluate(
                    avg_buy=h.avg_buy_price,
                    current_price=ltp,
                    quantity=h.quantity,
                    target_gain_pct=h.target_gain_pct or (settings.target_gain_pct if settings else 25),
                    stop_loss_pct=h.stop_loss_pct or (settings.stop_loss_pct if settings else 10),
                    dip_threshold_pct=h.dip_threshold_pct
                    or (settings.dip_threshold_pct if settings else 8),
                    watch_band_pct=h.watch_band_pct or (settings.watch_band_pct if settings else 5),
                    week52_high=quote.get("week52_high"),
                    week52_low=quote.get("week52_low"),
                    previous_close=quote.get("previous_close"),
                    sma20=momentum.get("sma20"),
                    rsi=momentum.get("rsi"),
                    needs_confirmation=h.needs_confirmation,
                    ticker=h.ticker,
                )
                h.status = rec.status
                h.recommended_sell = rec.recommended_sell_price
                h.recommended_buy = rec.recommended_buy_price
                h.suggested_buy_qty = rec.suggested_buy_qty
                h.new_avg_price = rec.new_avg_price
                h.reasoning = rec.reasoning

                existing_rec = (
                    db.query(Recommendation).filter(Recommendation.holding_id == h.id).first()
                )
                extras = json.dumps(rec.extras)
                if existing_rec:
                    existing_rec.recommended_sell_price = rec.recommended_sell_price
                    existing_rec.recommended_buy_price = rec.recommended_buy_price
                    existing_rec.suggested_buy_qty = rec.suggested_buy_qty
                    existing_rec.new_avg_price = rec.new_avg_price
                    existing_rec.new_breakeven_pct = rec.new_breakeven_pct
                    existing_rec.status = rec.status
                    existing_rec.reasoning = rec.reasoning
                    existing_rec.extras = extras
                else:
                    db.add(
                        Recommendation(
                            id=str(uuid.uuid4()),
                            holding_id=h.id,
                            recommended_sell_price=rec.recommended_sell_price,
                            recommended_buy_price=rec.recommended_buy_price,
                            suggested_buy_qty=rec.suggested_buy_qty,
                            new_avg_price=rec.new_avg_price,
                            new_breakeven_pct=rec.new_breakeven_pct,
                            status=rec.status,
                            reasoning=rec.reasoning,
                            extras=extras,
                        )
                    )
                updated += 1
            else:
                if not h.ticker:
                    h.status = "UNAVAILABLE"
                    h.reasoning = "No ticker matched — upload NSE master or fix ISIN."
                else:
                    h.status = "REVIEW"
                    h.reasoning = "Unable to fetch live price. Retry refresh."
                failed += 1

            h.updated_at = datetime.now(timezone.utc)

        db.commit()
        return {"updated": updated, "failed": failed, "total": len(holdings)}

    def summary(
        self,
        db: Session,
        portfolio_id: str | None = None,
        settings_id: str | None = None,
    ) -> dict[str, Any]:
        settings = db.get(Settings, settings_id or "default") or db.get(Settings, "default")
        if portfolio_id:
            portfolio = db.get(Portfolio, portfolio_id)
            holdings = db.query(Holding).filter(Holding.portfolio_id == portfolio_id).all()
        else:
            portfolio = db.get(Portfolio, "primary")
            holdings = db.query(Holding).all()

        invested = sum(h.invested or 0 for h in holdings)
        current = sum(h.current_value or h.invested or 0 for h in holdings)
        overall_pnl = current - invested
        today_pnl = sum(h.day_change or 0 for h in holdings)
        cash = (settings.cash_balance if settings else 0) or (portfolio.cash if portfolio else 0)

        winners = [h for h in holdings if (h.pnl or 0) > 0]
        losers = [h for h in holdings if (h.pnl or 0) < 0]

        sector_buckets: dict[str, dict[str, float | int]] = {}
        industry_buckets: dict[str, dict[str, float | int]] = {}
        market_buckets: dict[str, dict[str, float | int]] = {}
        asset_map: dict[str, float] = {}

        for h in holdings:
            val = float(h.current_value or h.invested or 0)
            inv = float(h.invested or 0)
            pnl = float(h.pnl if h.pnl is not None else val - inv)
            asset_map[h.asset_type or "EQUITY"] = asset_map.get(h.asset_type or "EQUITY", 0) + val

            sector = h.sector or "Unknown"
            if sector not in sector_buckets:
                sector_buckets[sector] = {"count": 0, "current": 0.0, "invested": 0.0, "pnl": 0.0}
            sector_buckets[sector]["count"] = int(sector_buckets[sector]["count"]) + 1
            sector_buckets[sector]["current"] = float(sector_buckets[sector]["current"]) + val
            sector_buckets[sector]["invested"] = float(sector_buckets[sector]["invested"]) + inv
            sector_buckets[sector]["pnl"] = float(sector_buckets[sector]["pnl"]) + pnl

            industry = h.industry or "Unknown"
            if industry not in industry_buckets:
                industry_buckets[industry] = {"count": 0, "current": 0.0, "invested": 0.0, "pnl": 0.0}
            industry_buckets[industry]["count"] = int(industry_buckets[industry]["count"]) + 1
            industry_buckets[industry]["current"] = float(industry_buckets[industry]["current"]) + val
            industry_buckets[industry]["invested"] = float(industry_buckets[industry]["invested"]) + inv
            industry_buckets[industry]["pnl"] = float(industry_buckets[industry]["pnl"]) + pnl

            mcap = classify_market_cap(h.ticker, h.asset_type, market_cap=h.market_cap)
            if mcap not in market_buckets:
                market_buckets[mcap] = {"count": 0, "current": 0.0, "invested": 0.0, "pnl": 0.0}
            market_buckets[mcap]["count"] = int(market_buckets[mcap]["count"]) + 1
            market_buckets[mcap]["current"] = float(market_buckets[mcap]["current"]) + val
            market_buckets[mcap]["invested"] = float(market_buckets[mcap]["invested"]) + inv
            market_buckets[mcap]["pnl"] = float(market_buckets[mcap]["pnl"]) + pnl

        def _breakdown(
            buckets: dict[str, dict[str, float | int]],
            *,
            colors: dict[str, str] | list[str],
            order: list[str] | None = None,
            total_value: float,
        ) -> list[dict[str, Any]]:
            names = order or sorted(buckets.keys(), key=lambda n: -float(buckets[n]["current"]))
            # include only names that exist, then any extras
            ordered = [n for n in names if n in buckets]
            ordered += [n for n in buckets if n not in ordered]
            rows: list[dict[str, Any]] = []
            for i, name in enumerate(ordered):
                b = buckets[name]
                cur = float(b["current"])
                inv = float(b["invested"])
                pnl = float(b["pnl"])
                color = (
                    colors[name]
                    if isinstance(colors, dict)
                    else colors[i % len(colors)]
                )
                rows.append(
                    {
                        "name": name,
                        "count": int(b["count"]),
                        "current_value": round(cur, 2),
                        "invested": round(inv, 2),
                        "allocation_pct": round((cur / total_value * 100) if total_value else 0, 2),
                        "pnl": round(pnl, 2),
                        "pnl_percent": round((pnl / inv * 100) if inv else 0, 2),
                        "color": color,
                        "value": round(cur, 2),
                    }
                )
            return rows

        sector_allocation = _breakdown(
            sector_buckets,
            colors=SECTOR_COLORS,
            total_value=current,
        )
        industry_allocation = _breakdown(
            industry_buckets,
            colors=SECTOR_COLORS,
            total_value=current,
        )
        market_cap_allocation = _breakdown(
            market_buckets,
            colors=MARKET_CAP_COLORS,
            order=MARKET_CAP_ORDER,
            total_value=current,
        )

        sorted_by_pnl = sorted(holdings, key=lambda x: x.pnl_percent or 0, reverse=True)

        def _short(h: Holding) -> dict[str, Any]:
            return {
                "id": h.id,
                "ticker": h.ticker,
                "company_name": h.company_name,
                "pnl": h.pnl,
                "pnl_percent": h.pnl_percent,
                "day_change_percent": h.day_change_percent,
                "current_value": h.current_value,
                "status": h.status,
            }

        last_updated = max((h.updated_at for h in holdings if h.updated_at), default=None)

        return {
            "portfolio_value": current + cash,
            "invested_amount": invested,
            "current_value": current,
            "overall_pnl": overall_pnl,
            "overall_return_pct": (overall_pnl / invested * 100) if invested else 0,
            "today_pnl": today_pnl,
            "today_return_pct": (today_pnl / current * 100) if current else 0,
            "cash": cash,
            "total_holdings": len(holdings),
            "winning_stocks": len(winners),
            "losing_stocks": len(losers),
            "average_cagr": None,
            "sector_allocation": sector_allocation,
            "industry_allocation": industry_allocation,
            "market_cap_allocation": market_cap_allocation,
            "asset_allocation": [
                {"name": k, "value": round(v, 2), "current_value": round(v, 2)}
                for k, v in sorted(asset_map.items(), key=lambda x: -x[1])
            ],
            "top_gainers": [_short(h) for h in sorted_by_pnl[:5] if (h.pnl_percent or 0) > 0],
            "top_losers": [_short(h) for h in reversed(sorted_by_pnl[-5:]) if (h.pnl_percent or 0) < 0],
            "last_updated": last_updated,
        }

    def _holding_ids(self, db: Session, portfolio_id: str) -> list[str]:
        return [
            hid
            for (hid,) in db.query(Holding.id).filter(Holding.portfolio_id == portfolio_id).all()
        ]

    def delete_holdings(
        self,
        db: Session,
        portfolio_id: str,
        settings_id: str | None = None,
        *,
        commit: bool = True,
    ) -> dict[str, Any]:
        """Permanently remove holdings (and their recommendation rows). Resets cash."""
        holding_ids = self._holding_ids(db, portfolio_id)
        deleted_recs = 0
        if holding_ids:
            deleted_recs = (
                db.query(Recommendation)
                .filter(Recommendation.holding_id.in_(holding_ids))
                .delete(synchronize_session=False)
            )
        deleted_holdings = (
            db.query(Holding)
            .filter(Holding.portfolio_id == portfolio_id)
            .delete(synchronize_session=False)
        )

        portfolio = db.get(Portfolio, portfolio_id)
        if portfolio:
            portfolio.cash = 0.0
        settings = db.get(Settings, settings_id) if settings_id else None
        if settings:
            settings.cash_balance = 0.0

        if commit:
            db.commit()
        return {
            "ok": True,
            "deleted_holdings": deleted_holdings,
            "deleted_recommendations": deleted_recs,
        }

    def delete_recommendations(
        self,
        db: Session,
        portfolio_id: str,
        *,
        commit: bool = True,
    ) -> dict[str, Any]:
        """Permanently remove recommendation rows for this portfolio's holdings."""
        holding_ids = self._holding_ids(db, portfolio_id)
        deleted_recs = 0
        if holding_ids:
            deleted_recs = (
                db.query(Recommendation)
                .filter(Recommendation.holding_id.in_(holding_ids))
                .delete(synchronize_session=False)
            )
        if commit:
            db.commit()
        return {"ok": True, "deleted_recommendations": deleted_recs}

    def delete_watchlists(
        self,
        db: Session,
        portfolio_id: str,
        *,
        commit: bool = True,
    ) -> dict[str, Any]:
        """Permanently remove all watchlist buckets/items; recreate empty Default."""
        watchlists = db.query(Watchlist).filter(Watchlist.portfolio_id == portfolio_id).all()
        deleted_watch_items = 0
        deleted_buckets = 0
        for wl in watchlists:
            deleted_watch_items += (
                db.query(WatchlistItem)
                .filter(WatchlistItem.watchlist_id == wl.id)
                .delete(synchronize_session=False)
            )
            db.delete(wl)
            deleted_buckets += 1

        db.add(Watchlist(id=str(uuid.uuid4()), portfolio_id=portfolio_id, name="Default"))
        if commit:
            db.commit()
        return {
            "ok": True,
            "deleted_watchlist_items": deleted_watch_items,
            "deleted_watchlists": deleted_buckets,
        }

    def delete_portfolio_data(
        self,
        db: Session,
        portfolio_id: str,
        settings_id: str | None = None,
    ) -> dict[str, Any]:
        """Remove holdings, recommendations, and watchlists. Keeps master + settings."""
        holdings = self.delete_holdings(db, portfolio_id, settings_id, commit=False)
        watch = self.delete_watchlists(db, portfolio_id, commit=False)
        db.commit()
        return {
            "ok": True,
            "deleted_holdings": holdings["deleted_holdings"],
            "deleted_recommendations": holdings["deleted_recommendations"],
            "deleted_watchlist_items": watch["deleted_watchlist_items"],
            "deleted_watchlists": watch["deleted_watchlists"],
        }


portfolio_service = PortfolioService()
