"use client";

import { usePathname } from "next/navigation";
import { ReportsPageHeader } from "@/components/reports/reports-page-header";
import { ReportsTabs } from "@/components/reports/reports-tabs";

export default function ReportsLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname.startsWith("/reports/trading")) {
    return <>{children}</>;
  }

  return (
    <div className="space-y-6">
      <ReportsPageHeader />
      <ReportsTabs />
      {children}
    </div>
  );
}
