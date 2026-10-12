"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  LayoutDashboard,
  Layers,
  Lightbulb,
  Eye,
  FileBarChart2,
  Settings,
  ChevronLeft,
  ChevronRight,
  CandlestickChart,
  LogOut,
  Radar,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useUIStore } from "@/store/ui-store";
import { useAuthStore } from "@/store/auth-store";
import { Button } from "@/components/ui/button";

const NAV = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/holdings", label: "Holdings", icon: Layers },
  { href: "/recommendations", label: "Recommendations", icon: Lightbulb },
  { href: "/swing", label: "Swing Desk", icon: Zap },
  { href: "/screener", label: "Screener", icon: Radar },
  { href: "/watchlist", label: "Watchlist", icon: Eye },
  { href: "/reports", label: "Reports", icon: FileBarChart2 },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const collapsed = useUIStore((s) => s.sidebarCollapsed);
  const setCollapsed = useUIStore((s) => s.setSidebarCollapsed);
  const user = useAuthStore((s) => s.user);
  const clearSession = useAuthStore((s) => s.clearSession);

  const logout = () => {
    clearSession();
    router.replace("/login");
  };

  return (
    <aside
      className={cn(
        "relative z-20 flex h-full shrink-0 flex-col overflow-y-auto border-r border-border/50 bg-sidebar/80 backdrop-blur-2xl transition-all duration-300",
        collapsed ? "w-[72px]" : "w-60"
      )}
    >
      <div className="flex items-center gap-3 px-4 py-5">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500/90 to-teal-700 text-white shadow-lg shadow-emerald-900/30">
          <CandlestickChart className="h-5 w-5" />
        </div>
        {!collapsed && (
          <div>
            <p className="font-heading text-lg font-semibold tracking-tight">
              Stock Watcher
            </p>
            <p className="text-[11px] text-muted-foreground">Decision Support</p>
          </div>
        )}
      </div>

      <nav className="flex-1 space-y-1 px-2 py-2">
        {NAV.map((item) => {
          const active = pathname === item.href;
          const Icon = item.icon;
          return (
            <Link key={item.href} href={item.href} className="block">
              <motion.div
                whileHover={{ x: collapsed ? 0 : 2 }}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors",
                  active
                    ? "bg-primary/15 text-primary shadow-inner dark:bg-white/12 dark:text-zinc-100 dark:shadow-none"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="font-medium">{item.label}</span>}
              </motion.div>
            </Link>
          );
        })}
      </nav>

      <div className="space-y-2 border-t border-border/50 p-2">
        {user && !collapsed && (
          <div className="px-2 py-1">
            <p className="truncate text-sm font-medium">{user.name}</p>
            <p className="truncate text-[11px] text-muted-foreground">{user.email}</p>
            <p className="mt-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">
              {user.role}
            </p>
          </div>
        )}
        <Button
          variant="ghost"
          size="sm"
          className={cn("w-full", collapsed ? "justify-center" : "justify-start gap-2")}
          onClick={logout}
        >
          <LogOut className="h-4 w-4" />
          {!collapsed && <span>Log out</span>}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-center"
          onClick={() => setCollapsed(!collapsed)}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </Button>
      </div>
    </aside>
  );
}
