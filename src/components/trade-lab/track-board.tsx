"use client";

import { useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { TRACK_COLUMNS, progressToTarget, type TrackColumn, type TrackView, type TradePlan } from "@/lib/trade-lab";
import { formatINR, formatPct } from "@/lib/utils";

export function TrackBoard({
  plans,
  view,
  onView,
  onMove,
}: {
  plans: TradePlan[];
  view: TrackView;
  onView: (view: TrackView) => void;
  onMove: (id: string, stage: TrackColumn) => void;
}) {
  const [dragging, setDragging] = useState<string | null>(null);

  return (
    <div className="space-y-3">
      <div className="flex justify-end gap-1" role="group" aria-label="Track view">
        <Button type="button" size="sm" variant={view === "board" ? "default" : "outline"} aria-pressed={view === "board"} onClick={() => onView("board")}>
          Board
        </Button>
        <Button type="button" size="sm" variant={view === "table" ? "default" : "outline"} aria-pressed={view === "table"} onClick={() => onView("table")}>
          Table
        </Button>
      </div>

      {plans.length === 0 ? (
        <div className="rounded-2xl bg-card/70 px-6 py-10 text-center shadow-sm shadow-black/5">
          <p className="font-heading text-base font-semibold">Nothing on the track yet</p>
          <p className="mt-1 text-sm text-muted-foreground">Plan a setup and save it here to watch entry, stop, and target.</p>
        </div>
      ) : view === "table" ? (
        <div className="overflow-x-auto rounded-2xl bg-card/70 shadow-sm shadow-black/5">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-border/50 text-[11px] uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Ticker</th>
                <th className="px-3 py-2">Stage</th>
                <th className="px-3 py-2">Entry</th>
                <th className="px-3 py-2">LTP</th>
                <th className="px-3 py-2">To entry</th>
                <th className="px-3 py-2">Stop</th>
                <th className="px-3 py-2">Target</th>
              </tr>
            </thead>
            <tbody>
              {plans.map((plan) => (
                <tr key={plan.id} className="border-b border-border/40">
                  <td className="px-3 py-2 font-medium">{plan.ticker}</td>
                  <td className="px-3 py-2">
                    <select
                      className="h-8 rounded-lg border border-border/70 bg-background px-2 text-xs"
                      aria-label={`Stage for ${plan.ticker}`}
                      value={plan.stage}
                      onChange={(event) => onMove(plan.id, event.target.value as TrackColumn)}
                    >
                      {TRACK_COLUMNS.map((column) => (
                        <option key={column.id} value={column.id}>
                          {column.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-2 tabular-nums">{formatINR(plan.entry)}</td>
                  <td className="px-3 py-2 tabular-nums">{formatINR(plan.ltp)}</td>
                  <td className="px-3 py-2 tabular-nums">{distanceLabel(plan)}</td>
                  <td className="px-3 py-2 tabular-nums">{formatINR(plan.stop)}</td>
                  <td className="px-3 py-2 tabular-nums">{formatINR(plan.target)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {TRACK_COLUMNS.map((column) => (
            <section
              key={column.id}
              aria-label={column.label}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => {
                if (dragging) onMove(dragging, column.id);
                setDragging(null);
              }}
              className="min-h-40 rounded-2xl bg-muted/20 p-2"
            >
              <h3 className="px-1 pb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {column.label} <span className="tabular-nums">{plans.filter((plan) => plan.stage === column.id).length}</span>
              </h3>
              <div className="space-y-2">
                {plans
                  .filter((plan) => plan.stage === column.id)
                  .map((plan) => (
                    <TrackCard key={plan.id} plan={plan} onMove={onMove} onDragStart={() => setDragging(plan.id)} />
                  ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function TrackCard({
  plan,
  onMove,
  onDragStart,
}: {
  plan: TradePlan;
  onMove: (id: string, stage: TrackColumn) => void;
  onDragStart: () => void;
}) {
  const index = TRACK_COLUMNS.findIndex((column) => column.id === plan.stage);
  const progress = progressToTarget(plan.ltp, plan.stop, plan.target);

  const onKey = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "ArrowRight" && index < TRACK_COLUMNS.length - 1) {
      event.preventDefault();
      onMove(plan.id, TRACK_COLUMNS[index + 1].id);
    }
    if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      onMove(plan.id, TRACK_COLUMNS[index - 1].id);
    }
  };

  return (
    <article
      tabIndex={0}
      draggable
      aria-label={`${plan.ticker} ${plan.stage}. Use arrow keys to change stage.`}
      onDragStart={onDragStart}
      onKeyDown={onKey}
      className="rounded-xl bg-card/80 p-3 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="font-medium">{plan.ticker}</p>
        <p className="text-xs tabular-nums">{formatINR(plan.ltp)}</p>
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] tabular-nums text-muted-foreground">
        <div>
          <dt>Entry</dt>
          <dd className="text-foreground">{formatINR(plan.entry)}</dd>
        </div>
        <div>
          <dt>To entry</dt>
          <dd className="text-foreground">{distanceLabel(plan).replace(" to entry", "")}</dd>
        </div>
        <div>
          <dt>Stop</dt>
          <dd className="text-foreground">{formatINR(plan.stop)}</dd>
        </div>
        <div>
          <dt>Target</dt>
          <dd className="text-foreground">{formatINR(plan.target)}</dd>
        </div>
      </dl>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" aria-label="Progress from stop to target">
        <div className="h-full rounded-full bg-primary" style={{ width: `${progress}%` }} />
      </div>
      <div className="mt-2 flex gap-1">
        <Button type="button" size="sm" variant="outline" disabled={index <= 0} onClick={() => onMove(plan.id, TRACK_COLUMNS[index - 1].id)}>
          Back
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={index >= TRACK_COLUMNS.length - 1}
          onClick={() => onMove(plan.id, TRACK_COLUMNS[index + 1].id)}
        >
          Next
        </Button>
      </div>
    </article>
  );
}

function distanceLabel(plan: TradePlan) {
  if (plan.ltp == null || !plan.entry) return "To entry —";
  const pct = ((plan.ltp - plan.entry) / plan.entry) * 100;
  return `${formatPct(pct)} to entry`;
}
