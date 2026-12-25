// Pure Node.js unit tests for browser-side Stock Watcher core/services logic
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

function loadScript(path, ctx) {
  const code = fs.readFileSync(path, "utf8");
  vm.runInContext(code, ctx, { filename: path });
}

const sandbox = { window: {}, console, Math, Number, String, Array, Object, Set, Date, JSON, RegExp, encodeURIComponent, decodeURIComponent };
sandbox.window = sandbox;
const ctx = vm.createContext(sandbox);

loadScript("assets/js/services/market-cap-service.js", ctx);
loadScript("assets/js/services/calculate-service.js", ctx);
loadScript("assets/js/services/recommendation-engine.js", ctx);
loadScript("assets/js/core/yaml-manager.js", ctx);

// 1. Market cap classification
assert.equal(ctx.SWMarketCap.classify("RELIANCE", "EQUITY", null), "Large cap");
assert.equal(ctx.SWMarketCap.classify("DIXON", "EQUITY", null), "Mid cap");
assert.equal(ctx.SWMarketCap.classify("TINYCO", "EQUITY", null), "Small cap");
assert.equal(ctx.SWMarketCap.classify("NIFTYBEES", "ETF", null), "Large cap");
assert.equal(ctx.SWMarketCap.classify("GOLD", "GOLD", null), "Others");

// 2. Buy calculator
const buy = ctx.SWCalc.calculateBuy({ current_qty: 10, avg_price: 1000, current_price: 800, budget: 8000 });
assert.equal(buy.suggested_qty, 10);
assert.equal(buy.new_avg, 900);
assert.equal(buy.total_qty, 20);
assert.equal(buy.investment_required, 8000);

// 3. Sell calculator (STCG 20% default, LTCG 12.5%)
const stcg = ctx.SWCalc.calculateSell({ current_qty: 10, avg_price: 1000, sell_price: 1200, sell_qty: 10, is_long_term: false });
assert.equal(stcg.profit, 2000);
assert.equal(stcg.tax_estimate, 400);
assert.equal(stcg.net_profit, 1600);

const ltcg = ctx.SWCalc.calculateSell({ current_qty: 10, avg_price: 1000, sell_price: 1200, sell_qty: 10, is_long_term: true });
assert.equal(ltcg.tax_estimate, 250);
assert.equal(ltcg.net_profit, 1750);

// 4. Recommendation engine priority rules
const stopHit = ctx.SWRecEngine.evaluate({ avg_buy: 1000, current_price: 850, quantity: 10, stop_loss_pct: 10, ticker: "TEST" });
assert.equal(stopHit.status, "REVIEW");

const sellNow = ctx.SWRecEngine.evaluate({ avg_buy: 1000, current_price: 1300, quantity: 10, target_gain_pct: 25, week52_high: 1310, watch_band_pct: 5, ticker: "TEST" });
assert.equal(sellNow.status, "SELL_NOW");

const acc = ctx.SWRecEngine.evaluate({ avg_buy: 1000, current_price: 920, quantity: 10, dip_threshold_pct: 8, stop_loss_pct: 15, ticker: "TEST" });
assert.equal(acc.status, "ACCUMULATE");
assert.ok(acc.suggested_buy_qty > 0);

const hold = ctx.SWRecEngine.evaluate({ avg_buy: 1000, current_price: 1080, quantity: 10, target_gain_pct: 25, previous_close: 1050, sma20: 1040, ticker: "TEST" });
assert.equal(hold.status, "HOLD");

// 5. YAML dump + parse round-trip
const sample = {
  version: 1,
  application: "stock-watcher",
  users: [{
    id: "u1", name: "Alice", email: "alice@example.com",
    portfolio: {
      cash_balance: 5000,
      holdings: [{ ticker: "RELIANCE", exchange: "NSE", quantity: 10, avg_buy_price: 1250 }],
      watchlists: [{ name: "Core", stocks: [{ ticker: "TCS" }, { ticker: "INFY" }] }],
    },
  }],
};
const yamlStr = ctx.SWYaml.dump(sample);
const parsed = ctx.SWYaml.parse(yamlStr);
assert.equal(parsed.version, 1);
assert.equal(parsed.application, "stock-watcher");
assert.equal(parsed.users.length, 1);
assert.equal(parsed.users[0].email, "alice@example.com");
assert.equal(parsed.users[0].portfolio.holdings[0].ticker, "RELIANCE");
assert.equal(parsed.users[0].portfolio.holdings[0].quantity, 10);
assert.equal(parsed.users[0].portfolio.watchlists[0].name, "Core");

console.log("ALL JS SERVICE TESTS PASSED");
