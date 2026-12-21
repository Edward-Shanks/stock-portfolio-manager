import type { ScreenerResult, SwingCard } from "@/types";

export type TradeLabStage = "discover" | "plan" | "track";
export type TrackColumn = "watching" | "triggered" | "in_position" | "closed";
export type TrackView = "board" | "table";
export type ScreenPresetId = "momentum" | "oversold" | "near-low" | string;

export type SavedPreset = {
  id: string;
  name: string;
  tickers: string;
  top: number;
  filter: ScreenPresetId | "";
};

export type TradePlan = {
  id: string;
  ticker: string;
  company: string;
  entry: number;
  stop: number;
  target: number;
  quantity: number;
  riskRupees: number;
  stage: TrackColumn;
  createdAt: string;
  triggeredAt?: string | null;
  ltp?: number | null;
};

export type TradeLabState = {
  universe: string;
  top: number;
  stage: TradeLabStage;
  view: TrackView;
  bucketName: string;
  preset: string;
  customPresets: SavedPreset[];
  results: ScreenerResult[];
  swing: SwingCard[];
  plans: TradePlan[];
  disclaimer: string;
};

export const EXAMPLE_TICKERS = "RELIANCE, TCS, INFY, HDFCBANK, ITC";
export const BUILTIN_BUCKETS = ["Default", "penny", "Core Stocks", "Multi-begger"];
export const TRACK_COLUMNS: { id: TrackColumn; label: string }[] = [
  { id: "watching", label: "Watching" },
  { id: "triggered", label: "Triggered" },
  { id: "in_position", label: "In Position" },
  { id: "closed", label: "Closed" },
];

const KEY = "stock-watcher-trade-lab";

export const DEFAULT_LAB_STATE: TradeLabState = {
  universe: EXAMPLE_TICKERS,
  top: 15,
  stage: "discover",
  view: "board",
  bucketName: "",
  preset: "",
  customPresets: [],
  results: [],
  swing: [],
  plans: [],
  disclaimer: "",
};

let cache: TradeLabState | null = null;
const listeners = new Set<() => void>();

function readState(): TradeLabState {
  if (typeof window === "undefined") return DEFAULT_LAB_STATE;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return DEFAULT_LAB_STATE;
    const parsed = JSON.parse(raw) as Partial<TradeLabState>;
    return {
      ...DEFAULT_LAB_STATE,
      ...parsed,
      customPresets: Array.isArray(parsed.customPresets) ? parsed.customPresets : [],
      results: Array.isArray(parsed.results) ? parsed.results : [],
      swing: Array.isArray(parsed.swing) ? parsed.swing : [],
      plans: Array.isArray(parsed.plans) ? parsed.plans : [],
    };
  } catch {
    return DEFAULT_LAB_STATE;
  }
}

export function subscribeLab(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getLabSnapshot(): TradeLabState {
  if (!cache) cache = readState();
  return cache;
}

export function getLabServerSnapshot(): TradeLabState {
  return DEFAULT_LAB_STATE;
}

export function updateLab(patch: Partial<TradeLabState>) {
  const next = { ...getLabSnapshot(), ...patch };
  cache = next;
  if (typeof window !== "undefined") {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  }
  listeners.forEach((listener) => listener());
}

export function parseTickers(raw: string): string[] {
  return [
    ...new Set(
      raw
        .split(/[\s,;]+/)
        .map((ticker) => ticker.trim().toUpperCase().replace(/\.NS$|\.BO$/i, ""))
        .filter(Boolean)
    ),
  ];
}

export function matchesPreset(row: ScreenerResult, preset: string): boolean {
  if (!preset || preset === "all") return true;
  if (preset === "momentum") {
    return row.trend === "Uptrend" && (row.return_1m_pct ?? 0) > 0 && (row.rsi_14 ?? 0) >= 40 && (row.rsi_14 ?? 100) <= 70;
  }
  if (preset === "oversold") return row.rsi_14 != null && row.rsi_14 <= 35;
  if (preset === "near-low") {
    if (row.close == null || row.week52_low == null || row.week52_low <= 0) return false;
    return row.close <= row.week52_low * 1.05;
  }
  return true;
}

export function planLevels(row: ScreenerResult, swing?: SwingCard | null) {
  const target = swing?.targets?.find((item) => item.pct === 3)?.price ?? swing?.targets?.[1]?.price ?? row.suggested_target ?? null;
  return {
    entry: swing?.planned_entry ?? row.suggested_entry_near ?? row.close ?? null,
    stop: swing?.stop_loss ?? row.suggested_stop_loss ?? null,
    target,
  };
}

export function riskMath(entry: number, stop: number, target: number, quantity: number) {
  const perShare = entry - stop;
  const reward = target - entry;
  const rupeeRisk = quantity * perShare;
  const rr = perShare > 0 ? reward / perShare : null;
  return { perShare, reward, rupeeRisk, rr };
}

export function isToday(iso?: string | null) {
  if (!iso) return false;
  const date = new Date(iso);
  const now = new Date();
  return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
}

export function progressToTarget(ltp: number | null | undefined, stop: number, target: number) {
  if (ltp == null || target === stop) return 0;
  return Math.min(100, Math.max(0, ((ltp - stop) / (target - stop)) * 100));
}
