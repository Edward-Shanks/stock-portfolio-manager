"use client";

import { Suspense, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { useScreenTickers, useSwingDesk, useWatchlists } from "@/hooks/use-portfolio";
import { api } from "@/lib/api";
import { DiscoverPanel } from "@/components/trade-lab/discover-panel";
import { PlanDrawer, type PlanDraft } from "@/components/trade-lab/plan-drawer";
import { PlanPanel } from "@/components/trade-lab/plan-panel";
import { ResultsTable } from "@/components/trade-lab/results-table";
import { ShortlistRail } from "@/components/trade-lab/shortlist-rail";
import { TrackBoard } from "@/components/trade-lab/track-board";
import {
  EXAMPLE_TICKERS,
  getLabServerSnapshot,
  getLabSnapshot,
  isToday,
  matchesPreset,
  parseTickers,
  planLevels,
  subscribeLab,
  updateLab,
  type TradeLabStage,
  type TrackColumn,
} from "@/lib/trade-lab";
import { cn } from "@/lib/utils";
import type { ScreenerResult, Watchlist } from "@/types";

const STAGES: { id: TradeLabStage; label: string }[] = [
  { id: "discover", label: "Discover" },
  { id: "plan", label: "Plan" },
  { id: "track", label: "Track" },
];

type MarketStatus = { state?: string; message?: string };

function TradeLabPage() {
  const lab = useSyncExternalStore(subscribeLab, getLabSnapshot, getLabServerSnapshot);
  const params = useSearchParams();
  const router = useRouter();
  const { data: buckets } = useWatchlists();
  const screen = useScreenTickers();
  const swing = useSwingDesk();
  const market = useQuery({
    queryKey: ["market-status"],
    queryFn: () => api.get<MarketStatus>("/market/status"),
    staleTime: 30_000,
  });

  const stageParam = params.get("stage");
  const stage: TradeLabStage =
    stageParam === "plan" || stageParam === "track" || stageParam === "discover" ? stageParam : lab.stage;

  const [draft, setDraft] = useState<PlanDraft | null>(null);
  const [stopPct, setStopPct] = useState(2.5);
  const [maxHold, setMaxHold] = useState(7);
  const [bias, setBias] = useState("");

  const visibleResults = useMemo(() => {
    const custom = lab.customPresets.find((item) => item.id === lab.preset);
    const filter = custom ? custom.filter : lab.preset;
    return lab.results.filter((row) => matchesPreset(row, filter)).slice(0, lab.top);
  }, [lab.customPresets, lab.preset, lab.results, lab.top]);

  const swingByTicker = useMemo(
    () => Object.fromEntries(lab.swing.map((card) => [card.ticker, card])),
    [lab.swing]
  );

  const setStage = (next: TradeLabStage) => {
    updateLab({ stage: next });
    const query = new URLSearchParams(params.toString());
    query.set("stage", next);
    router.replace(`/trade-lab?${query.toString()}`);
  };

  const loadBucket = async (name: string) => {
    const bucket = (buckets || []).find((item) => item.name.toLowerCase() === name.toLowerCase());
    if (!bucket) {
      toast.message(`${name} watchlist is not available`);
      return;
    }
    try {
      const full = await api.get<Watchlist>(`/watchlist/${bucket.id}`);
      const tickers = (full.items || []).map((item) => item.ticker).filter(Boolean);
      if (!tickers.length) {
        toast.message(`${bucket.name} has no tickers yet`);
        return;
      }
      updateLab({ bucketName: bucket.name, universe: tickers.join(", ") });
      toast.success(`Loaded ${tickers.length} tickers from ${bucket.name}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to load bucket");
    }
  };

  const runScreen = async () => {
    const custom = lab.customPresets.find((item) => item.id === lab.preset);
    const universe = custom?.tickers || lab.universe;
    const tickers = parseTickers(universe);
    if (!tickers.length) {
      toast.error("Enter at least one ticker");
      return;
    }
    if (tickers.length > 50) {
      toast.error("Limit is 50 tickers per run");
      return;
    }
    try {
      const res = await screen.mutateAsync({ tickers, exchange: "NSE", top: null });
      updateLab({ results: res.results, disclaimer: res.disclaimer, universe });
      toast.success(`Screened ${res.count} symbols`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Screen failed");
    }
  };

  const savePreset = () => {
    const name = window.prompt("Preset name");
    if (!name?.trim()) return;
    const custom = lab.customPresets.find((item) => item.id === lab.preset);
    const preset = {
      id: `custom-${Date.now()}`,
      name: name.trim(),
      tickers: lab.universe,
      top: lab.top,
      filter: custom ? custom.filter : lab.preset,
    };
    updateLab({ customPresets: [...lab.customPresets, preset], preset: preset.id });
    toast.success(`Saved ${preset.name}`);
  };

  const applyPreset = (id: string) => {
    const custom = lab.customPresets.find((item) => item.id === id);
    if (custom) {
      updateLab({ preset: id, universe: custom.tickers, top: custom.top });
      return;
    }
    updateLab({ preset: id });
  };

  const openPlan = (row: ScreenerResult) => {
    const levels = planLevels(row, swingByTicker[row.ticker]);
    if (levels.entry == null || levels.stop == null || levels.target == null) {
      toast.error("This candidate has no entry, stop, and target yet");
      return;
    }
    setDraft({
      ticker: row.ticker,
      company: row.company || "",
      entry: levels.entry,
      stop: levels.stop,
      target: levels.target,
    });
  };

  const openPlanTicker = (ticker: string) => {
    const row = lab.results.find((item) => item.ticker === ticker);
    if (row) {
      openPlan(row);
      return;
    }
    const card = swingByTicker[ticker];
    const target = card?.targets?.find((item) => item.pct === 3)?.price ?? card?.targets?.[0]?.price;
    if (!card || card.planned_entry == null || card.stop_loss == null || target == null) {
      toast.error("Build a swing plan before saving this setup");
      return;
    }
    setDraft({
      ticker,
      company: card.company || "",
      entry: card.planned_entry,
      stop: card.stop_loss,
      target,
    });
  };

  const buildSwing = async () => {
    const tickers = visibleResults.map((row) => row.ticker).filter(Boolean);
    if (!tickers.length) {
      toast.error("Screen candidates before building swing plans");
      return;
    }
    if (tickers.length > 40) {
      toast.message("Swing plans use the first 40 shortlisted tickers");
    }
    try {
      const res = await swing.mutateAsync({
        tickers: tickers.slice(0, 40),
        stop_pct: stopPct,
        max_hold_days: maxHold,
        take_profit_pcts: [2, 3, 5],
        bias_filter: bias || null,
      });
      updateLab({ swing: res.results, disclaimer: res.disclaimer });
      toast.success(`Swing plans ready — ${res.count} cards`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Swing desk failed");
    }
  };

  const savePlan = (values: { quantity: number; riskRupees: number; entry: number; stop: number; target: number }) => {
    if (!draft) return;
    if (![values.entry, values.stop, values.target, values.quantity].every((value) => Number.isFinite(value) && value > 0)) {
      toast.error("Enter a valid entry, stop, target, and quantity");
      return;
    }
    if (values.stop >= values.entry || values.target <= values.entry) {
      toast.error("Stop must be below entry and target above entry");
      return;
    }
    updateLab({
      plans: [
        {
          id: `${draft.ticker}-${Date.now()}`,
          ticker: draft.ticker,
          company: draft.company,
          entry: values.entry,
          stop: values.stop,
          target: values.target,
          quantity: values.quantity,
          riskRupees: values.riskRupees,
          stage: "watching",
          createdAt: new Date().toISOString(),
          ltp: lab.results.find((row) => row.ticker === draft.ticker)?.close ?? null,
        },
        ...lab.plans,
      ],
    });
    setDraft(null);
    setStage("track");
    toast.success(`${draft.ticker} saved to Track`);
  };

  const movePlan = (id: string, column: TrackColumn) => {
    updateLab({
      plans: lab.plans.map((plan) =>
        plan.id === id
          ? {
              ...plan,
              stage: column,
              triggeredAt: column === "triggered" ? plan.triggeredAt || new Date().toISOString() : plan.triggeredAt,
            }
          : plan
      ),
    });
  };

  useEffect(() => {
    if (stage !== "track" || lab.plans.length === 0) return;
    let cancelled = false;
    (async () => {
      const current = getLabSnapshot().plans;
      const prices = await Promise.all(
        current.map(async (plan) => {
          try {
            const quote = await api.get<{ ltp?: number }>(`/prices/${encodeURIComponent(plan.ticker)}?exchange=NSE`);
            return [plan.id, quote.ltp || plan.ltp || null] as const;
          } catch {
            return [plan.id, plan.ltp ?? null] as const;
          }
        })
      );
      if (!cancelled) {
        const priceById = Object.fromEntries(prices);
        updateLab({
          plans: getLabSnapshot().plans.map((plan) => ({
            ...plan,
            ltp: priceById[plan.id] ?? plan.ltp ?? null,
          })),
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [stage, lab.plans.length]);

  const marketState = (market.data?.state || "UNKNOWN").toUpperCase();
  const planned = lab.plans.filter((plan) => plan.stage === "watching").length;
  const active = lab.plans.filter((plan) => plan.stage === "in_position").length;
  const triggeredToday = lab.plans.filter((plan) => plan.stage === "triggered" && isToday(plan.triggeredAt)).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {marketState === "OPEN" ? "NSE Open" : marketState === "CLOSED" ? "NSE Closed" : "NSE"}
          </p>
          <h1 className="font-heading text-3xl tracking-tight">Trade Lab</h1>
          <p className="mt-1 text-sm text-muted-foreground">Discover candidates, plan the setup, then track the trade.</p>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <Tile label="Candidates" value={String(visibleResults.length)} hint="Current shortlist" />
        <Tile label="Planned" value={String(planned)} hint="Watching" />
        <Tile label="Active" value={String(active)} hint="In position" />
        <Tile label="Triggered Today" value={String(triggeredToday)} hint="Moved to triggered today" />
      </div>

      <div className="inline-flex rounded-2xl bg-muted/40 p-1" role="tablist" aria-label="Trade Lab stage">
        {STAGES.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={stage === item.id}
            onClick={() => setStage(item.id)}
            className={cn(
              "rounded-xl px-3 py-1.5 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              stage === item.id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_260px]">
        <div key={stage} className="trade-lab-fade space-y-4">
          {stage === "discover" && (
            <>
              <DiscoverPanel
                buckets={buckets || []}
                bucketName={lab.bucketName}
                onBucket={loadBucket}
                universe={lab.universe}
                onUniverse={(universe) => updateLab({ universe })}
                top={lab.top}
                onTop={(top) => updateLab({ top })}
                preset={lab.preset}
                onPreset={applyPreset}
                customPresets={lab.customPresets}
                screening={screen.isPending}
                onRun={runScreen}
                onSavePreset={savePreset}
              />
              {lab.disclaimer && <p className="text-xs text-muted-foreground">{lab.disclaimer}</p>}
              <ResultsTable
                rows={visibleResults}
                swingByTicker={swingByTicker}
                loading={screen.isPending}
                onPlan={openPlan}
                onUseExamples={() => updateLab({ universe: EXAMPLE_TICKERS })}
              />
            </>
          )}
          {stage === "plan" && (
            <PlanPanel
              shortlist={visibleResults}
              swing={lab.swing}
              stopPct={stopPct}
              maxHold={maxHold}
              bias={bias}
              building={swing.isPending}
              onStopPct={setStopPct}
              onMaxHold={setMaxHold}
              onBias={setBias}
              onBuild={buildSwing}
              onPlan={openPlanTicker}
            />
          )}
          {stage === "track" && (
            <TrackBoard plans={lab.plans} view={lab.view} onView={(view) => updateLab({ view })} onMove={movePlan} />
          )}
        </div>
        <ShortlistRail rows={visibleResults} onPlan={openPlan} />
      </div>

      {draft && <PlanDrawer key={draft.ticker} draft={draft} onClose={() => setDraft(null)} onSave={savePlan} />}
    </div>
  );
}

function Tile({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-2xl bg-card/70 px-4 py-3 shadow-sm shadow-black/5">
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="font-heading text-2xl tabular-nums">{value}</p>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

export default function TradeLabRoute() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading Trade Lab…</p>}>
      <TradeLabPage />
    </Suspense>
  );
}
