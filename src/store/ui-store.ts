import { create } from "zustand";
import { persist } from "zustand/middleware";

type HoldingsView = "cards" | "table";

interface UIState {
  sidebarCollapsed: boolean;
  holdingsView: HoldingsView;
  searchQuery: string;
  statusFilter: string | null;
  sectorFilter: string | null;
  lastRefreshed: string | null;
  setSidebarCollapsed: (v: boolean) => void;
  setHoldingsView: (v: HoldingsView) => void;
  setSearchQuery: (q: string) => void;
  setStatusFilter: (s: string | null) => void;
  setSectorFilter: (s: string | null) => void;
  setLastRefreshed: (t: string | null) => void;
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      holdingsView: "cards",
      searchQuery: "",
      statusFilter: null,
      sectorFilter: null,
      lastRefreshed: null,
      setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
      setHoldingsView: (holdingsView) => set({ holdingsView }),
      setSearchQuery: (searchQuery) => set({ searchQuery }),
      setStatusFilter: (statusFilter) => set({ statusFilter }),
      setSectorFilter: (sectorFilter) => set({ sectorFilter }),
      setLastRefreshed: (lastRefreshed) => set({ lastRefreshed }),
    }),
    { name: "stock-watcher-ui" }
  )
);
