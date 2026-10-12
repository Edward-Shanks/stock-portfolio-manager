"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Pencil, Trash2, UserPlus, X } from "lucide-react";
import {
  type DangerDeleteScope,
  useDeletePortfolioScope,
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
import { UsersYamlPanel } from "@/components/settings/users-yaml-panel";

export default function SettingsPage() {
  const { data } = useSettings();
  const update = useUpdateSettings();
  const deleteScope = useDeletePortfolioScope();
  const authUser = useAuthStore((s) => s.user);
  const [form, setForm] = useState<Partial<AppSettings>>({});
  const [confirmHoldings, setConfirmHoldings] = useState("");
  const [confirmWatchlists, setConfirmWatchlists] = useState("");
  const [confirmRecs, setConfirmRecs] = useState("");
  const [users, setUsers] = useState<AuthUser[]>([]);
  const emptyUserForm = { name: "", email: "", password: "", confirmPassword: "", role: "user" };
  const [userForm, setUserForm] = useState(emptyUserForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [savingUser, setSavingUser] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [passwordTouched, setPasswordTouched] = useState(false);

  const isAdmin = authUser?.role === "admin";
  const isEditing = editingId !== null;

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

  const runDangerDelete = async (scope: DangerDeleteScope, confirm: string) => {
    if (confirm !== "DELETE") {
      toast.error("Type DELETE to confirm");
      return;
    }
    try {
      const res = await deleteScope.mutateAsync(scope);
      if (scope === "holdings") {
        setConfirmHoldings("");
        toast.success(
          `Deleted ${res.deleted_holdings ?? 0} holdings` +
            (res.deleted_recommendations
              ? ` (${res.deleted_recommendations} linked recommendations)`
              : "")
        );
      } else if (scope === "watchlists") {
        setConfirmWatchlists("");
        toast.success(
          `Deleted ${res.deleted_watchlist_items ?? 0} watchlist items` +
            (res.deleted_watchlists ? ` across ${res.deleted_watchlists} buckets` : "")
        );
      } else {
        setConfirmRecs("");
        toast.success(`Deleted ${res.deleted_recommendations ?? 0} recommendations`);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delete failed");
    }
  };

  const startEdit = (u: AuthUser) => {
    setEditingId(u.id);
    setPasswordTouched(false);
    setUserForm({
      name: u.name,
      email: u.email,
      password: "",
      confirmPassword: "",
      role: u.role === "admin" ? "admin" : "user",
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setPasswordTouched(false);
    setUserForm(emptyUserForm);
  };

  const saveUser = async () => {
    const password = userForm.password.trim();
    const confirm = userForm.confirmPassword.trim();
    const changingPassword = passwordTouched && password.length > 0;

    if (!isEditing && password.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }
    if (changingPassword || !isEditing) {
      if (password !== confirm) {
        toast.error("Passwords do not match");
        return;
      }
      if (password.length < 6) {
        toast.error("Password must be at least 6 characters");
        return;
      }
    }

    setSavingUser(true);
    try {
      if (isEditing && editingId) {
        const body: Record<string, string> = {
          name: userForm.name.trim(),
          email: userForm.email.trim(),
          role: userForm.role,
        };
        // Only update password when the admin explicitly typed one (avoids browser autofill)
        if (changingPassword) body.password = password;
        const updated = await api.patch<AuthUser>(`/auth/users/${editingId}`, body);
        setUsers((list) => list.map((u) => (u.id === updated.id ? updated : u)));
        if (authUser?.id === updated.id) {
          const token = useAuthStore.getState().token;
          if (token) useAuthStore.getState().setSession(token, updated);
        }
        toast.success(
          changingPassword
            ? `Updated ${updated.email} (password changed)`
            : `Updated ${updated.email}`
        );
        cancelEdit();
      } else {
        const created = await api.post<AuthUser>("/auth/users", {
          name: userForm.name.trim(),
          email: userForm.email.trim(),
          password,
          role: userForm.role,
        });
        setUsers((u) => [...u, created]);
        setPasswordTouched(false);
        setUserForm(emptyUserForm);
        toast.success(`Created ${created.email}`);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : isEditing ? "Update failed" : "Create user failed");
    } finally {
      setSavingUser(false);
    }
  };

  const deleteUser = async (u: AuthUser) => {
    if (u.id === authUser?.id) {
      toast.error("Cannot delete your own account");
      return;
    }
    if (!window.confirm(`Delete user ${u.email}? Their portfolio data will be removed.`)) {
      return;
    }
    setDeletingId(u.id);
    try {
      await api.delete(`/auth/users/${u.id}`);
      setUsers((list) => list.filter((x) => x.id !== u.id));
      if (editingId === u.id) cancelEdit();
      toast.success(`Deleted ${u.email}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delete failed");
    } finally {
      setDeletingId(null);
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

      <div className={`grid gap-6 ${isAdmin ? "lg:grid-cols-2" : "max-w-2xl"}`}>
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-foreground">Recommendation Defaults</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              {field("target_gain_pct", "Default Target %")}
              {field("stop_loss_pct", "Stop Loss %")}
              {field("dip_threshold_pct", "Dip Threshold %")}
              {field("watch_band_pct", "Watch Band %")}
              {field("cache_ttl_seconds", "LTP Cache TTL (seconds, max 120)")}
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
        </div>

        {isAdmin && (
          <Card>
            <CardHeader>
              <CardTitle className="text-foreground">Users management</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <ul className="space-y-2 text-sm">
                {users.map((u) => (
                  <li
                    key={u.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border/50 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{u.name}</p>
                      <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <span className="mr-1 text-[10px] uppercase tracking-wider text-muted-foreground">
                        {u.role}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8 w-8 p-0"
                        title="Edit user"
                        onClick={() => startEdit(u)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8 w-8 p-0 text-loss hover:text-loss"
                        title="Delete user"
                        disabled={u.id === authUser?.id || deletingId === u.id}
                        onClick={() => deleteUser(u)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Name</Label>
                  <Input
                    value={userForm.name}
                    onChange={(e) => setUserForm((n) => ({ ...n, name: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Email</Label>
                  <Input
                    type="email"
                    value={userForm.email}
                    onChange={(e) => setUserForm((n) => ({ ...n, email: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>{isEditing ? "New password (optional)" : "Password"}</Label>
                  <Input
                    type="password"
                    autoComplete="new-password"
                    value={userForm.password}
                    placeholder={isEditing ? "Leave blank to keep current" : undefined}
                    onChange={(e) => {
                      setPasswordTouched(true);
                      setUserForm((n) => ({ ...n, password: e.target.value }));
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Confirm password</Label>
                  <Input
                    type="password"
                    autoComplete="new-password"
                    value={userForm.confirmPassword}
                    placeholder={isEditing ? "Only if changing password" : undefined}
                    onChange={(e) => {
                      setPasswordTouched(true);
                      setUserForm((n) => ({ ...n, confirmPassword: e.target.value }));
                    }}
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Role</Label>
                  <select
                    className="flex h-9 w-full max-w-xs rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs"
                    value={userForm.role}
                    onChange={(e) => setUserForm((n) => ({ ...n, role: e.target.value }))}
                  >
                    <option value="user">user</option>
                    <option value="admin">admin</option>
                  </select>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  onClick={saveUser}
                  disabled={
                    savingUser ||
                    !userForm.name ||
                    !userForm.email ||
                    (!isEditing && userForm.password.trim().length < 6)
                  }
                >
                  <UserPlus className="h-4 w-4" />
                  {savingUser
                    ? "Saving…"
                    : isEditing
                      ? "Update user"
                      : "Create user"}
                </Button>
                {isEditing && (
                  <Button type="button" variant="outline" onClick={cancelEdit}>
                    <X className="h-4 w-4" />
                    Cancel
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        <Card className="flex h-full flex-col border-loss/40">
          <CardHeader>
            <CardTitle className="text-loss">Danger zone</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col gap-6">
            <p className="text-sm text-muted-foreground">
              Permanent deletes for this account only. NSE master data is kept. Type{" "}
              <span className="font-medium text-foreground">DELETE</span> for each action.
            </p>

            <div className="space-y-3 border-b border-border/40 pb-5">
              <div>
                <p className="font-heading text-sm font-semibold text-foreground">
                  Delete holdings / portfolio
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Removes all holdings and linked recommendations. Resets cash balance.
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="confirm-holdings">Type DELETE to confirm</Label>
                <Input
                  id="confirm-holdings"
                  value={confirmHoldings}
                  onChange={(e) => setConfirmHoldings(e.target.value)}
                  placeholder="DELETE"
                  autoComplete="off"
                  className="max-w-xs"
                />
              </div>
              <Button
                variant="destructive"
                className="w-fit"
                disabled={confirmHoldings !== "DELETE" || deleteScope.isPending}
                onClick={() => runDangerDelete("holdings", confirmHoldings)}
              >
                <Trash2 className="h-4 w-4" />
                {deleteScope.isPending ? "Deleting…" : "Delete holdings"}
              </Button>
            </div>

            <div className="space-y-3 border-b border-border/40 pb-5">
              <div>
                <p className="font-heading text-sm font-semibold text-foreground">
                  Delete watchlists
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Removes all watchlist buckets and stocks. An empty Default bucket is recreated.
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="confirm-watchlists">Type DELETE to confirm</Label>
                <Input
                  id="confirm-watchlists"
                  value={confirmWatchlists}
                  onChange={(e) => setConfirmWatchlists(e.target.value)}
                  placeholder="DELETE"
                  autoComplete="off"
                  className="max-w-xs"
                />
              </div>
              <Button
                variant="destructive"
                className="w-fit"
                disabled={confirmWatchlists !== "DELETE" || deleteScope.isPending}
                onClick={() => runDangerDelete("watchlists", confirmWatchlists)}
              >
                <Trash2 className="h-4 w-4" />
                {deleteScope.isPending ? "Deleting…" : "Delete watchlists"}
              </Button>
            </div>

            <div className="space-y-3">
              <div>
                <p className="font-heading text-sm font-semibold text-foreground">
                  Delete recommendations
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Clears recommendation statuses only. Holdings and watchlists stay intact.
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="confirm-recs">Type DELETE to confirm</Label>
                <Input
                  id="confirm-recs"
                  value={confirmRecs}
                  onChange={(e) => setConfirmRecs(e.target.value)}
                  placeholder="DELETE"
                  autoComplete="off"
                  className="max-w-xs"
                />
              </div>
              <Button
                variant="destructive"
                className="w-fit"
                disabled={confirmRecs !== "DELETE" || deleteScope.isPending}
                onClick={() => runDangerDelete("recommendations", confirmRecs)}
              >
                <Trash2 className="h-4 w-4" />
                {deleteScope.isPending ? "Deleting…" : "Delete recommendations"}
              </Button>
            </div>
          </CardContent>
        </Card>

        {isAdmin && <UsersYamlPanel className="h-full" />}
      </div>
    </div>
  );
}
