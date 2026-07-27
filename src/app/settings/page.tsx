"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Trash2, UserPlus } from "lucide-react";
import {
  useDeletePortfolioData,
  useSettings,
  useUpdateSettings,
} from "@/hooks/use-portfolio";
import { api } from "@/lib/api";
import { AuthUser, useAuthStore } from "@/store/auth-store";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AppSettings } from "@/types";

export default function SettingsPage() {
  const { data } = useSettings();
  const update = useUpdateSettings();
  const deletePortfolio = useDeletePortfolioData();
  const authUser = useAuthStore((s) => s.user);
  const [form, setForm] = useState<Partial<AppSettings>>({});
  const [confirmText, setConfirmText] = useState("");
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [newUser, setNewUser] = useState({
    name: "",
    email: "",
    password: "",
    role: "user",
  });
  const [creating, setCreating] = useState(false);

  const isAdmin = authUser?.role === "admin";

  useEffect(() => {
    if (data) setForm(data);
  }, [data]);

  useEffect(() => {
    if (!isAdmin) return;
    api
      .get<AuthUser[]>("/auth/users")
      .then(setUsers)
      .catch(() => {
        /* ignore */
      });
  }, [isAdmin]);

  const save = async () => {
    try {
      await update.mutateAsync(form);
      toast.success("Settings saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    }
  };

  const clearPortfolio = async () => {
    if (confirmText !== "DELETE") {
      toast.error("Type DELETE to confirm");
      return;
    }
    try {
      const res = await deletePortfolio.mutateAsync();
      setConfirmText("");
      toast.success(
        `Deleted ${res.deleted_holdings} holdings` +
          (res.deleted_watchlist_items
            ? ` and ${res.deleted_watchlist_items} watchlist items`
            : "")
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delete failed");
    }
  };

  const createUser = async () => {
    setCreating(true);
    try {
      const created = await api.post<AuthUser>("/auth/users", newUser);
      setUsers((u) => [...u, created]);
      setNewUser({ name: "", email: "", password: "", role: "user" });
      toast.success(`Created ${created.email}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Create user failed");
    } finally {
      setCreating(false);
    }
  };

  const field = (key: keyof AppSettings, label: string, type: "number" | "text" = "number") => (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Input
        type={type}
        value={form[key] ?? ""}
        onChange={(e) =>
          setForm((f) => ({
            ...f,
            [key]: type === "number" ? Number(e.target.value) : e.target.value,
          }))
        }
      />
    </div>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-3xl tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Defaults for targets, cache, theme, and cash balance
        </p>
      </div>

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle className="text-foreground">Recommendation Defaults</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          {field("target_gain_pct", "Default Target %")}
          {field("stop_loss_pct", "Stop Loss %")}
          {field("dip_threshold_pct", "Dip Threshold %")}
          {field("watch_band_pct", "Watch Band %")}
          {field("cache_ttl_seconds", "Cache TTL (seconds)")}
          {field("decimal_precision", "Decimal Precision")}
          {field("cash_balance", "Cash Balance")}
          {field("default_exchange", "Default Exchange", "text")}
          {field("currency", "Currency", "text")}
          {field("theme", "Theme (dark/light)", "text")}
        </CardContent>
      </Card>

      <Button onClick={save} disabled={update.isPending}>
        {update.isPending ? "Saving…" : "Save Settings"}
      </Button>

      {isAdmin && (
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle className="text-foreground">Users (admin)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <ul className="space-y-2 text-sm">
              {users.map((u) => (
                <li
                  key={u.id}
                  className="flex items-center justify-between rounded-lg border border-border/50 px-3 py-2"
                >
                  <div>
                    <p className="font-medium">{u.name}</p>
                    <p className="text-xs text-muted-foreground">{u.email}</p>
                  </div>
                  <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    {u.role}
                  </span>
                </li>
              ))}
            </ul>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Name</Label>
                <Input
                  value={newUser.name}
                  onChange={(e) => setNewUser((n) => ({ ...n, name: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Email</Label>
                <Input
                  type="email"
                  value={newUser.email}
                  onChange={(e) => setNewUser((n) => ({ ...n, email: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Password</Label>
                <Input
                  type="password"
                  value={newUser.password}
                  onChange={(e) => setNewUser((n) => ({ ...n, password: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Role</Label>
                <select
                  className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs"
                  value={newUser.role}
                  onChange={(e) => setNewUser((n) => ({ ...n, role: e.target.value }))}
                >
                  <option value="user">user</option>
                  <option value="admin">admin</option>
                </select>
              </div>
            </div>
            <Button
              onClick={createUser}
              disabled={
                creating || !newUser.name || !newUser.email || newUser.password.length < 6
              }
            >
              <UserPlus className="h-4 w-4" />
              {creating ? "Creating…" : "Create user"}
            </Button>
          </CardContent>
        </Card>
      )}

      <Card className="max-w-2xl border-loss/40">
        <CardHeader>
          <CardTitle className="text-loss">Danger zone</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <p className="font-heading text-sm font-semibold text-foreground">
              Delete portfolio data
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Permanently removes all holdings, recommendations, and watchlists for your
              account. NSE master data is kept. This cannot be undone.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="confirm-delete">Type DELETE to confirm</Label>
            <Input
              id="confirm-delete"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="DELETE"
              autoComplete="off"
              className="max-w-xs"
            />
          </div>
          <Button
            variant="destructive"
            disabled={confirmText !== "DELETE" || deletePortfolio.isPending}
            onClick={clearPortfolio}
          >
            <Trash2 className="h-4 w-4" />
            {deletePortfolio.isPending ? "Deleting…" : "Delete portfolio data"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
