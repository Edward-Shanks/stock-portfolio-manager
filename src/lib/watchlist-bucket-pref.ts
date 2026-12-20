const KEY = "stock-watcher-watchlist-bucket-pref";

export function loadBucketPrefs(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function saveBucketPref(ticker: string, bucket: string) {
  if (typeof window === "undefined") return;
  const next = { ...loadBucketPrefs(), [ticker.toUpperCase()]: bucket };
  window.localStorage.setItem(KEY, JSON.stringify(next));
}

/** Penny when last price, or average buy if LTP is missing, is below ₹20. */
export function isPennyHolding(price: number | null | undefined, avg: number | null | undefined) {
  const value = price ?? avg;
  return value != null && value > 0 && value < 20;
}

export function suggestedBucket(
  ticker: string,
  penny: boolean,
  bucketNames: string[],
  prefs: Record<string, string>
): string {
  const saved = prefs[ticker.toUpperCase()];
  if (saved && bucketNames.includes(saved)) return saved;
  const wanted = penny ? "penny" : "Core Stocks";
  const match = bucketNames.find((name) => name.toLowerCase() === wanted.toLowerCase());
  if (match) return match;
  return bucketNames[0] || "";
}
