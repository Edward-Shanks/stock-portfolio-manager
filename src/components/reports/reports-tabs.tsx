"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TABS = [
  {
    href: "/reports",
    label: "Overview",
    active: "border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  },
  {
    href: "/reports/import",
    label: "Import",
    active: "border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300",
  },
  {
    href: "/reports/export",
    label: "Export",
    active: "border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300",
  },
  {
    href: "/reports/history",
    label: "History",
    active: "border-violet-500 bg-violet-500/15 text-violet-700 dark:text-violet-300",
  },
] as const;

export function ReportsTabs() {
  const pathname = usePathname();

  return (
    <nav aria-label="Reports sections" className="border-b border-border/60">
      <ul className="flex gap-1 overflow-x-auto">
        {TABS.map((tab) => {
          const active =
            tab.href === "/reports"
              ? pathname === "/reports"
              : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex h-10 items-center rounded-t-lg border-b-2 px-3 text-sm font-medium outline-none transition-colors",
                  "focus-visible:ring-3 focus-visible:ring-ring/40",
                  active
                    ? tab.active
                    : "border-transparent text-muted-foreground hover:text-foreground"
                )}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
