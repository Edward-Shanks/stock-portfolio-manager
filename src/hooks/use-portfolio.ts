"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type {
  AppSettings,
  BuyCalcResponse,
  Holding,
  ImportPreviewResponse,
  PortfolioSummary,
  Recommendation,
  SellCalcResponse,
  ScreenerResponse,
  SwingDeskResponse,
  TradeHistory,
  Watchlist,
  WatchlistImportPreviewResponse,
} from "@/types";
import { useUIStore } from "@/store/ui-store";

export function usePortfolioSummary() {
  return useQuery({
    queryKey: ["portfolio-summary"],
    queryFn: () => api.get<PortfolioSummary>("/portfolio/summary"),
    refetchInterval: 60_000,
    refetchOnMount: "always",
  });
}

export function useHoldings(params?: {
  q?: string;
  status?: string | null;
  sector?: string | null;
}) {
  const search = new URLSearchParams();
  if (params?.q) search.set("q", params.q);
  if (params?.status) search.set("status", params.status);
  if (params?.sector) search.set("sector", params.sector);
  const qs = search.toString();
  return useQuery({
    queryKey: ["holdings", params],
    queryFn: () => api.get<Holding[]>(`/holdings${qs ? `?${qs}` : ""}`),
    refetchOnMount: "always",
  });
}

export function useTrades() {
  return useQuery({
    queryKey: ["trades", "holdings-xirr"],
    queryFn: () => api.get<TradeHistory[]>("/trades?limit=500"),
    staleTime: 60_000,
  });
}

export function useRecommendations() {
  return useQuery({
    queryKey: ["recommendations"],
    queryFn: () => api.get<Recommendation[]>("/recommendations"),
  });
}

export function useSettings() {
  return useQuery({
    queryKey: ["settings"],
    queryFn: () => api.get<AppSettings>("/settings"),
  });
}

export function useUpdateSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<AppSettings>) => api.patch<AppSettings>("/settings", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["settings"] }),
  });
}

export function useRefreshPrices() {
  const qc = useQueryClient();
  const setLast = useUIStore((s) => s.setLastRefreshed);
  return useMutation({
    mutationFn: () => api.post<{ updated: number; failed: number }>("/prices/refresh"),
    onSuccess: () => {
      setLast(new Date().toISOString());
      qc.invalidateQueries({ queryKey: ["holdings"] });
      qc.invalidateQueries({ queryKey: ["portfolio-summary"] });
      qc.invalidateQueries({ queryKey: ["recommendations"] });
      qc.invalidateQueries({ queryKey: ["watchlist-bucket"] });
      qc.invalidateQueries({ queryKey: ["watchlist-alerts-triggered"] });
    },
  });
}

export function useBulkAddWatchlist() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (items: { ticker: string; bucket: string }[]) =>
      api.post<{
        added: number;
        skipped: { ticker: string; bucket: string; reason: string }[];
      }>("/watchlist/bulk-add", { items }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["watchlists"] });
      qc.invalidateQueries({ queryKey: ["watchlist-bucket"] });
      qc.invalidateQueries({ queryKey: ["watchlist-bucket-shell"] });
    },
  });
}

export function useWatchlists() {
  return useQuery({
    queryKey: ["watchlists"],
    queryFn: () => api.get<Watchlist[]>("/watchlist"),
    staleTime: 60_000,
  });
}

export function useWatchlistBucket(id: string | null) {
  // Instant shell (tickers/alerts only) so the table paints immediately
  const shell = useQuery({
    queryKey: ["watchlist-bucket-shell", id],
    queryFn: () => api.get<Watchlist>(`/watchlist/${id}?enrich=false`),
    enabled: !!id,
    staleTime: 60_000,
  });

  // Full analytics (LTP + ranges) — parallel + SQLite-cached on the server
  const full = useQuery({
    queryKey: ["watchlist-bucket", id],
    queryFn: () => api.get<Watchlist>(`/watchlist/${id}`),
    enabled: !!id,
    staleTime: 45_000,
    refetchInterval: 90_000,
    placeholderData: (previous) => previous ?? shell.data,
  });

  return {
    ...full,
    data: full.data ?? shell.data,
    isLoading: !shell.data && !full.data && (shell.isLoading || full.isLoading),
    isFetching: full.isFetching || shell.isFetching,
  };
}

export function useScreenTickers() {
  return useMutation({
    mutationFn: (body: { tickers: string[]; exchange?: string; top?: number | null }) =>
      api.post<ScreenerResponse>("/research/screen", {
        tickers: body.tickers,
        exchange: body.exchange || "NSE",
        top: body.top ?? null,
      }),
  });
}

export function useSwingDesk() {
  return useMutation({
    mutationFn: (body: {
      tickers: string[];
      exchange?: string;
      take_profit_pcts?: number[];
      stop_pct?: number;
      max_hold_days?: number;
      bias_filter?: string | null;
    }) =>
      api.post<SwingDeskResponse>("/research/swing", {
        tickers: body.tickers,
        exchange: body.exchange || "NSE",
        take_profit_pcts: body.take_profit_pcts || [2, 3, 5],
        stop_pct: body.stop_pct ?? 2.5,
        max_hold_days: body.max_hold_days ?? 7,
        bias_filter: body.bias_filter || null,
      }),
  });
}

export function useReports() {
  return useQuery({
    queryKey: ["reports"],
    queryFn: () => api.get<Record<string, unknown>>("/reports"),
  });
}

export function useBuyCalc() {
  return useMutation({
    mutationFn: (body: Record<string, number | boolean | null>) =>
      api.post<BuyCalcResponse>("/calculate/buy", body),
  });
}

export function useSellCalc() {
  return useMutation({
    mutationFn: (body: Record<string, number | boolean | null>) =>
      api.post<SellCalcResponse>("/calculate/sell", body),
  });
}

export function usePreviewHoldings() {
  return useMutation({
    mutationFn: (file: File) =>
      api.upload<ImportPreviewResponse>("/import/holdings/preview", file),
  });
}

export function useImportHoldings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (rows: unknown[]) => {
      const form = new FormData();
      form.append("rows_json", JSON.stringify(rows));
      form.append("merge_duplicates", "true");
      return api.post<{ success: number; failed: number }>("/import/holdings", form);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["holdings"] });
      qc.invalidateQueries({ queryKey: ["portfolio-summary"] });
    },
  });
}

export function useImportMaster() {
  return useMutation({
    mutationFn: (file: File) =>
      api.upload<{ success: number; failed: number; total: number }>("/import/master", file),
  });
}

export function usePreviewWatchlist() {
  return useMutation({
    mutationFn: (file: File) =>
      api.upload<WatchlistImportPreviewResponse>("/import/watchlist/preview", file),
  });
}

export function useImportWatchlist() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (rows: unknown[]) => {
      const form = new FormData();
      form.append("rows_json", JSON.stringify(rows));
      form.append("skip_duplicates", "true");
      return api.post<{
        success: number;
        failed: number;
        skipped: number;
        watchlist_id: string;
        watchlist_name: string;
      }>("/import/watchlist", form);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["watchlists"] });
      qc.invalidateQueries({ queryKey: ["watchlist-bucket"] });
    },
  });
}

export function useMasterStatus() {
  return useQuery({
    queryKey: ["master-status"],
    queryFn: () =>
      api.get<{
        configured: boolean;
        count: number;
        ready: boolean;
        local_csv_exists?: boolean;
        local_csv_path?: string;
        last_import: {
          filename: string | null;
          success_rows: number;
          failed_rows: number;
          total_rows: number;
          created_at: string | null;
          message: string | null;
        } | null;
      }>("/import/master/status"),
  });
}

export function useSyncMasterFromAzure() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api.post<{
        success: number;
        failed: number;
        total: number;
        skipped?: boolean;
        source?: string;
      }>("/import/master/sync?force=true"),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["master-status"] }),
  });
}

export function useSyncMasterFromLocal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api.post<{
        success: number;
        failed: number;
        total: number;
        skipped?: boolean;
        source?: string;
        path?: string;
      }>("/import/master/sync-local?force=true"),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["master-status"] }),
  });
}

export function useCreateHolding() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      ticker: string;
      quantity: number;
      avg_buy_price: number;
      isin?: string | null;
      company_name?: string | null;
      exchange?: string;
      sector?: string | null;
      notes?: string | null;
    }) => api.post<Holding>("/holdings", body),
    onSuccess: (h) => {
      qc.invalidateQueries({ queryKey: ["holdings"] });
      qc.invalidateQueries({ queryKey: ["portfolio-summary"] });
      qc.invalidateQueries({ queryKey: ["recommendations"] });
      qc.invalidateQueries({ queryKey: ["trades"] });
      if (h?.ticker) {
        qc.invalidateQueries({ queryKey: ["trades", h.ticker] });
      }
    },
  });
}

export function useUpdateHolding() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<Holding> }) =>
      api.patch<Holding>(`/holdings/${id}`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["holdings"] });
      qc.invalidateQueries({ queryKey: ["trades"] });
    },
  });
}

export function useDeleteHolding() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/holdings/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["holdings"] });
      qc.invalidateQueries({ queryKey: ["portfolio-summary"] });
    },
  });
}

export type DangerDeleteScope = "holdings" | "watchlists" | "recommendations";

export function useDeletePortfolioScope() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (scope: DangerDeleteScope) =>
      api.delete<{
        ok: boolean;
        deleted_holdings?: number;
        deleted_recommendations?: number;
        deleted_watchlist_items?: number;
        deleted_watchlists?: number;
      }>(`/portfolio/data/${scope}`),
    onSuccess: (_data, scope) => {
      qc.invalidateQueries({ queryKey: ["portfolio-summary"] });
      qc.invalidateQueries({ queryKey: ["reports"] });
      if (scope === "holdings") {
        qc.invalidateQueries({ queryKey: ["holdings"] });
        qc.invalidateQueries({ queryKey: ["recommendations"] });
        qc.invalidateQueries({ queryKey: ["settings"] });
      } else if (scope === "watchlists") {
        qc.invalidateQueries({ queryKey: ["watchlists"] });
        qc.invalidateQueries({ queryKey: ["watchlist-bucket"] });
      } else {
        qc.invalidateQueries({ queryKey: ["recommendations"] });
      }
    },
  });
}

/** @deprecated Prefer useDeletePortfolioScope */
export function useDeletePortfolioData() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api.delete<{
        ok: boolean;
        deleted_holdings: number;
        deleted_recommendations: number;
        deleted_watchlist_items: number;
      }>("/portfolio/data"),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["holdings"] });
      qc.invalidateQueries({ queryKey: ["portfolio-summary"] });
      qc.invalidateQueries({ queryKey: ["recommendations"] });
      qc.invalidateQueries({ queryKey: ["watchlists"] });
      qc.invalidateQueries({ queryKey: ["reports"] });
      qc.invalidateQueries({ queryKey: ["settings"] });
    },
  });
}

export interface UsersYamlSyncResult {
  users_created: number;
  users_updated: number;
  holdings_added: number;
  holdings_updated: number;
  holdings_removed: number;
  watchlist_items_added: number;
  watchlist_items_skipped: number;
  errors: string[];
}

export function useUsersConfigStatus(enabled: boolean) {
  return useQuery({
    queryKey: ["users-config-status"],
    queryFn: () =>
      api.get<{
        path: string;
        exists: boolean;
        example_path: string;
        user_count: number;
        last_sync: {
          created_at: string | null;
          message: string | null;
          filename: string | null;
        } | null;
      }>("/auth/users/config/status"),
    enabled,
  });
}

export function useSyncUsersYamlFromFile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<UsersYamlSyncResult>("/auth/users/config/sync"),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["users-config-status"] });
      qc.invalidateQueries({ queryKey: ["holdings"] });
      qc.invalidateQueries({ queryKey: ["watchlists"] });
      qc.invalidateQueries({ queryKey: ["portfolio-summary"] });
    },
  });
}

export function useSyncUsersYamlUpload() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => api.upload<UsersYamlSyncResult>("/auth/users/config/sync/upload", file),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["users-config-status"] });
      qc.invalidateQueries({ queryKey: ["holdings"] });
      qc.invalidateQueries({ queryKey: ["watchlists"] });
      qc.invalidateQueries({ queryKey: ["portfolio-summary"] });
    },
  });
}

export function useSaveUsersYamlToServer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => api.upload<{ ok: boolean; path: string }>("/auth/users/config/save", file),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["users-config-status"] }),
  });
}
