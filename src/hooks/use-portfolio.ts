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
  Watchlist,
} from "@/types";
import { useUIStore } from "@/store/ui-store";

export function usePortfolioSummary() {
  return useQuery({
    queryKey: ["portfolio-summary"],
    queryFn: () => api.get<PortfolioSummary>("/portfolio/summary"),
    refetchInterval: 60_000,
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
    },
  });
}

export function useWatchlists() {
  return useQuery({
    queryKey: ["watchlists"],
    queryFn: () => api.get<Watchlist[]>("/watchlist"),
  });
}

export function useWatchlistBucket(id: string | null) {
  return useQuery({
    queryKey: ["watchlist-bucket", id],
    queryFn: () => api.get<Watchlist>(`/watchlist/${id}`),
    enabled: !!id,
    staleTime: 60_000,
  });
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

export function useMasterStatus() {
  return useQuery({
    queryKey: ["master-status"],
    queryFn: () =>
      api.get<{
        configured: boolean;
        count: number;
        ready: boolean;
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
    mutationFn: (force = true) =>
      api.post<{
        success: number;
        failed: number;
        total: number;
        skipped?: boolean;
        source?: string;
      }>(`/import/master/sync?force=${force}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["master-status"] }),
  });
}

export function useUpdateHolding() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<Holding> }) =>
      api.patch<Holding>(`/holdings/${id}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["holdings"] }),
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
