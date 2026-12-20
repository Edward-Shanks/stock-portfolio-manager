"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Briefcase, Eye, ArrowDownToLine } from "lucide-react";
import { ImportCard } from "@/components/reports/import-card";
import { ImportWizardDrawer, type ImportKind } from "@/components/reports/import-wizard-drawer";
import { SystemDataPanel } from "@/components/reports/system-data-panel";

const PROGRESS = ["Upload", "Validate", "Match ISIN", "Preview", "Import"];

function ImportContent() {
  const searchParams = useSearchParams();
  const focus = searchParams.get("kind");
  const [wizard, setWizard] = useState<{ kind: ImportKind; file: File } | null>(null);

  return (
    <div className="space-y-6">
      <SystemDataPanel />

      {wizard && (
        <ol className="flex flex-wrap items-center gap-2 rounded-xl border border-border/60 bg-muted/30 px-3 py-2 text-xs">
          {PROGRESS.map((step, i) => (
            <li key={step} className="flex items-center gap-2 text-muted-foreground">
              {i > 0 && <span aria-hidden>→</span>}
              <span className={i === 0 ? "font-medium text-foreground" : ""}>{step}</span>
            </li>
          ))}
        </ol>
      )}

      <div className="grid grid-cols-1 gap-6 md:grid-cols-1 xl:grid-cols-3">
        <div id="holdings" className={focus === "holdings" ? "ring-2 ring-sky-500/40 rounded-2xl" : ""}>
          <ImportCard
            icon={<Briefcase className="h-4 w-4" />}
            title="Broker Holdings"
            description="Required: ISIN, Quantity, Average Buy Price."
            templateHref="/samples/holdings-sample.csv"
            accept=".csv,.xlsx,.xls,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            acceptLabel="CSV or Excel"
            requiredHint="ISIN, Quantity, Average Buy Price"
            primaryLabel="Upload file"
            onFile={(file) => setWizard({ kind: "holdings", file })}
            details={
              <p>
                Required: ISIN, Quantity, Average Buy Price. Optional: Exchange, Notes, Sector.
                Company names from the broker file are ignored; identity comes from the NSE master.
              </p>
            }
          />
        </div>
        <div id="watchlist">
          <ImportCard
            icon={<Eye className="h-4 w-4" />}
            title="Watchlist Stocks"
            description="Required: Symbol, Trade Company. Preferred: isin_number."
            templateHref="/samples/watchlist-sample.csv"
            accept=".csv,.xlsx,.xls,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            acceptLabel="CSV or Excel"
            requiredHint="Symbol, Trade Company"
            primaryLabel="Upload file"
            onFile={(file) => setWizard({ kind: "watchlist", file })}
            details={
              <p>
                Required: Symbol, Trade Company. Preferred: isin_number. Optional: Finance Instrument
                ID (BSE code — not every stock has one) and Exchange. LTP uses Symbol/ISIN first; BSE
                code only if those fail.
              </p>
            }
          />
        </div>
        <div id="trades">
          <ImportCard
            icon={<ArrowDownToLine className="h-4 w-4" />}
            title="Trade history"
            description="Groww-style order report with Symbol, Type, and Quantity."
            accept=".csv,.xlsx,.xls,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            acceptLabel="CSV or Excel"
            requiredHint="Symbol, Type, Quantity"
            primaryLabel="Import trade history"
            onFile={(file) => setWizard({ kind: "trades", file })}
            details={
              <p>
                Columns: Stock name, Symbol, ISIN, Type, Quantity, Value, Exchange, Exchange Order Id,
                Execution date and time, Order status. Dates: DD-MM-YYYY hh:mm AM/PM. Unmatched rows
                map to the NSE master (ISIN / symbol).
              </p>
            }
          />
        </div>
      </div>

      {wizard && (
        <ImportWizardDrawer
          kind={wizard.kind}
          file={wizard.file}
          onClose={() => setWizard(null)}
        />
      )}
    </div>
  );
}

export default function ReportsImportPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <ImportContent />
    </Suspense>
  );
}
