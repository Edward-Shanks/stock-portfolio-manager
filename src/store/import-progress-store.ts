import { create } from "zustand";

export type ImportKind = "holdings" | "watchlist";
export type ImportJobStatus = "running" | "completed" | "error";

export interface ImportJob {
  id: string;
  kind: ImportKind;
  label: string;
  status: ImportJobStatus;
  total: number;
  done: number;
  failed: number;
  skipped: number;
  message?: string;
  startedAt: number;
  finishedAt?: number;
}

interface ImportProgressState {
  jobs: ImportJob[];
  startJob: (input: {
    kind: ImportKind;
    label: string;
    total: number;
  }) => string;
  patchJob: (
    id: string,
    patch: Partial<
      Pick<ImportJob, "done" | "failed" | "skipped" | "status" | "message" | "finishedAt">
    >
  ) => void;
  dismissJob: (id: string) => void;
  clearFinished: () => void;
}

export const useImportProgressStore = create<ImportProgressState>((set) => ({
  jobs: [],
  startJob: ({ kind, label, total }) => {
    const id = `${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const job: ImportJob = {
      id,
      kind,
      label,
      status: "running",
      total,
      done: 0,
      failed: 0,
      skipped: 0,
      startedAt: Date.now(),
    };
    set((s) => ({ jobs: [job, ...s.jobs].slice(0, 6) }));
    return id;
  },
  patchJob: (id, patch) =>
    set((s) => ({
      jobs: s.jobs.map((j) => (j.id === id ? { ...j, ...patch } : j)),
    })),
  dismissJob: (id) => set((s) => ({ jobs: s.jobs.filter((j) => j.id !== id) })),
  clearFinished: () =>
    set((s) => ({ jobs: s.jobs.filter((j) => j.status === "running") })),
}));

export function getImportProgressStore() {
  return useImportProgressStore.getState();
}
