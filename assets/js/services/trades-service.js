// Portal & manual trade history service (IndexedDB trade_history store)
window.SWTrades = (function () {
  async function list(portfolioId, limit = 500) {
    const rows = await window.SWDB.getByIndex("trade_history", "portfolio_id", portfolioId);
    return rows
      .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
      .slice(0, limit);
  }

  async function record(entry) {
    const rec = Object.assign({
      id: window.SWDB.uuid(),
      created_at: window.SWDB.nowIso(),
    }, entry);
    await window.SWDB.put("trade_history", rec);
    return rec;
  }

  return { list, record };
})();
