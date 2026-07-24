"""Classify Indian equities into Large / Mid / Small cap."""

from __future__ import annotations

# Approximate SEBI buckets via popular constituents + market-cap thresholds (₹).
LARGE_CAP_SYMBOLS = {
    "RELIANCE", "TCS", "HDFCBANK", "INFY", "ICICIBANK", "HINDUNILVR", "ITC", "SBIN",
    "BHARTIARTL", "LT", "BAJFINANCE", "HCLTECH", "AXISBANK", "KOTAKBANK", "ASIANPAINT",
    "MARUTI", "SUNPHARMA", "TITAN", "ULTRACEMCO", "NTPC", "POWERGRID", "TATAMOTORS",
    "TATASTEEL", "WIPRO", "ONGC", "ADANIENT", "ADANIPORTS", "JSWSTEEL", "BAJAJFINSV",
    "NESTLEIND", "TECHM", "M&M", "COALINDIA", "CIPLA", "DRREDDY", "GRASIM", "INDUSINDBK",
    "BPCL", "EICHERMOT", "DIVISLAB", "HEROMOTOCO", "BRITANNIA", "APOLLOHOSP", "HDFCLIFE",
    "SBILIFE", "TATACONSUM", "BAJAJ-AUTO", "HINDALCO", "LTIM", "BEL",
}

MID_CAP_SYMBOLS = {
    "PERSISTENT", "POLYCAB", "DIXON", "CUMMINSIND", "AUBANK", "FEDERALBNK", "YESBANK",
    "INDIGO", "PAGEIND", "VOLTAS", "TRENT", "GODREJCP", "PIDILITIND", "DABUR", "MARICO",
    "HAVELLS", "BERGEPAINT", "MRF", "TVSMOTOR", "BALKRISIND", "ASHOKLEY", "BANKBARODA",
    "PNB", "CANBK", "UNIONBANK", "IDFCFIRSTB", "MUTHOOTFIN", "CHOLAFIN", "LICHSGFIN",
    "RECLTD", "PFC", "IRCTC", "CONCOR", "NMDC", "SAIL", "VEDL", "JINDALSTEL", "ABCAPITAL",
}

# Market cap thresholds in INR (approx SEBI cutoffs)
LARGE_MIN = 20_000 * 10_000_000  # ₹20,000 Cr
MID_MIN = 5_000 * 10_000_000  # ₹5,000 Cr


def classify_market_cap(
    ticker: str | None,
    asset_type: str | None = None,
    market_cap: float | None = None,
) -> str:
    if asset_type and asset_type.upper() in {"ETF", "MF", "GOLD", "BOND", "REIT", "INVIT"}:
        # Index/ETF exposure treated as large-cap style allocation for visuals
        if asset_type.upper() == "ETF":
            return "Large cap"
        return "Others"

    sym = (ticker or "").upper().strip()
    if market_cap is not None and market_cap > 0:
        if market_cap >= LARGE_MIN:
            return "Large cap"
        if market_cap >= MID_MIN:
            return "Mid cap"
        return "Small cap"

    if sym in LARGE_CAP_SYMBOLS:
        return "Large cap"
    if sym in MID_CAP_SYMBOLS:
        return "Mid cap"
    if sym:
        return "Small cap"
    return "Others"
