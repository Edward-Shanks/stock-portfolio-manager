export type ActivityKind = "import" | "export" | "error" | "sync";
export type ActivityStatus = "success" | "partial" | "failed";

export type ActivityEvent = {
  id: string;
  at: string;
  kind: ActivityKind;
  name: string;
  records: number | null;
  status: ActivityStatus;
  detail?: string | null;
};

const KEY = "stock-watcher-reports-activity";
const EXPORT_KEY = "stock-watcher-reports-exports";
const MAX = 200;

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadActivity(): ActivityEvent[] {
  const rows = readJson<ActivityEvent[]>(KEY, []);
  return Array.isArray(rows) ? rows : [];
}

export function recordActivity(event: Omit<ActivityEvent, "id" | "at"> & { at?: string }) {
  if (typeof window === "undefined") return;
  const next: ActivityEvent = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    at: event.at || new Date().toISOString(),
    kind: event.kind,
    name: event.name,
    records: event.records,
    status: event.status,
    detail: event.detail ?? null,
  };
  const rows = [next, ...loadActivity()].slice(0, MAX);
  window.localStorage.setItem(KEY, JSON.stringify(rows));
  window.dispatchEvent(new Event("reports-activity"));
  return next;
}

export function loadExportStamps(): Record<string, string> {
  return readJson<Record<string, string>>(EXPORT_KEY, {});
}

export function stampExport(reportId: string) {
  if (typeof window === "undefined") return;
  const stamps = loadExportStamps();
  stamps[reportId] = new Date().toISOString();
  window.localStorage.setItem(EXPORT_KEY, JSON.stringify(stamps));
}
