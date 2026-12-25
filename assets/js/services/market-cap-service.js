// Exact port of backend/services/market_cap.py
window.SWMarketCap = (function () {
  const LARGE = new Set([
    "RELIANCE","TCS","HDFCBANK","INFY","ICICIBANK","HINDUNILVR","ITC","SBIN",
    "BHARTIARTL","LT","BAJFINANCE","HCLTECH","AXISBANK","KOTAKBANK","ASIANPAINT",
    "MARUTI","SUNPHARMA","TITAN","ULTRACEMCO","NTPC","POWERGRID","TATAMOTORS",
    "TATASTEEL","WIPRO","ONGC","ADANIENT","ADANIPORTS","JSWSTEEL","BAJAJFINSV",
    "NESTLEIND","TECHM","M&M","COALINDIA","CIPLA","DRREDDY","GRASIM","INDUSINDBK",
    "BPCL","EICHERMOT","DIVISLAB","HEROMOTOCO","BRITANNIA","APOLLOHOSP","HDFCLIFE",
    "SBILIFE","TATACONSUM","BAJAJ-AUTO","HINDALCO","LTIM","BEL",
  ]);
  const MID = new Set([
    "PERSISTENT","POLYCAB","DIXON","CUMMINSIND","AUBANK","FEDERALBNK","YESBANK",
    "INDIGO","PAGEIND","VOLTAS","TRENT","GODREJCP","PIDILITIND","DABUR","MARICO",
    "HAVELLS","BERGEPAINT","MRF","TVSMOTOR","BALKRISIND","ASHOKLEY","BANKBARODA",
    "PNB","CANBK","UNIONBANK","IDFCFIRSTB","MUTHOOTFIN","CHOLAFIN","LICHSGFIN",
    "RECLTD","PFC","IRCTC","CONCOR","NMDC","SAIL","VEDL","JINDALSTEL","ABCAPITAL",
  ]);
  const LARGE_MIN = 20000 * 10000000;
  const MID_MIN = 5000 * 10000000;

  function classify(ticker, assetType, marketCap) {
    const at = String(assetType || "").toUpperCase();
    if (["ETF","MF","GOLD","BOND","REIT","INVIT"].includes(at)) {
      return at === "ETF" ? "Large cap" : "Others";
    }
    const sym = String(ticker || "").toUpperCase().trim();
    if (marketCap != null && Number(marketCap) > 0) {
      if (Number(marketCap) >= LARGE_MIN) return "Large cap";
      if (Number(marketCap) >= MID_MIN) return "Mid cap";
      return "Small cap";
    }
    if (LARGE.has(sym)) return "Large cap";
    if (MID.has(sym)) return "Mid cap";
    if (sym) return "Small cap";
    return "Others";
  }

  return { classify, LARGE_MIN, MID_MIN };
})();
