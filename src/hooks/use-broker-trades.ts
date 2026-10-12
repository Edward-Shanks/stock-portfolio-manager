"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type {
  BrokerInstrumentDetail,
  BrokerInstrumentSummary,
  BrokerTradeCommitResult,
  BrokerTradePreview,
} from "@/types";

export function useBrokerTradeImports() {
  return useQuery({
    queryKey: ["broker-trade-imports"],
    queryFn: () =>
      api.get<
        {
          id: string;
          filename: string | null;
          imported_rows: number;
          duplicate_rows: number;
          created_at: string | null;
        }[]
      >("/broker-trades/imports"),
  });
}

export function useBrokerInstruments() {
  return useQuery({
    queryKey: ["broker-trade-instruments"],
    queryFn: () => api.get<BrokerInstrumentSummary[]>("/broker-trades/instruments"),
  });
}

export function useBrokerInstrument(
  key: string | null,
  opts?: { symbol?: string | null }
) {
  const symbol = opts?.symbol?.trim() || null;
  return useQuery({
    queryKey: ["broker-trade-instrument", key, symbol],
    queryFn: async () => {
      try {
        const q = symbol ? `?symbol=${encodeURIComponent(symbol)}` : "";
        return await api.get<BrokerInstrumentDetail>(
          `/broker-trades/instruments/${encodeURIComponent(key || "")}${q}`
        );
      } catch (e) {
        // 404 = no broker trades for this instrument yet
        if (e instanceof Error && "status" in e && (e as { status: number }).status === 404) {
          return null;
        }
        throw e;
      }
    },
    enabled: !!key,
    retry: false,
  });
}

export function usePreviewBrokerTrades() {
  return useMutation({
    mutationFn: ({
      file,
      includeNonExecuted,
    }: {
      file: File;
      includeNonExecuted: boolean;
    }) =>
      api.upload<BrokerTradePreview>("/broker-trades/preview", file, {
        include_non_executed: includeNonExecuted ? "true" : "false",
      }),
  });
}

export function useCommitBrokerTrades() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      rows: unknown[];
      filename?: string | null;
      include_non_executed?: boolean;
      broker_label?: string;
    }) => api.post<BrokerTradeCommitResult>("/broker-trades/commit", body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["broker-trade-imports"] });
      qc.invalidateQueries({ queryKey: ["broker-trade-instruments"] });
    },
  });
}

export function useMapBrokerInstrument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      instrument_key: string;
      holding_id?: string | null;
      watchlist_item_id?: string | null;
      symbol?: string | null;
      isin?: string | null;
      stock_name?: string | null;
    }) => api.post("/broker-trades/map", body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["broker-trade-instruments"] });
      qc.invalidateQueries({ queryKey: ["broker-trade-instrument"] });
    },
  });
}

export type MasterSearchHit = {
  isin: string;
  symbol: string;
  name: string;
  exchange: string;
  asset_type?: string;
  series?: string | null;
  sector?: string | null;
};

export function useMapBrokerInstrumentToMaster() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      instrument_key: string;
      master_isin?: string | null;
      master_symbol?: string | null;
    }) => api.post("/broker-trades/map-to-master", body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["broker-trade-instruments"] });
      qc.invalidateQueries({ queryKey: ["broker-trade-instrument"] });
    },
  });
}

export function searchMasterStocks(q: string, limit = 20) {
  return api.get<MasterSearchHit[]>(
    `/broker-trades/master/search?q=${encodeURIComponent(q)}&limit=${limit}`
  );
}
