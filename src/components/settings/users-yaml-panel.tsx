"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Download, FileUp, RefreshCw, Upload } from "lucide-react";
import {
  useSaveUsersYamlToServer,
  useSyncUsersYamlFromFile,
  useSyncUsersYamlUpload,
  useUsersConfigStatus,
} from "@/hooks/use-portfolio";
import { downloadUsersYamlExport } from "@/lib/users-config";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function UsersYamlPanel({ className }: { className?: string }) {
  const { data: status, refetch } = useUsersConfigStatus(true);
  const syncFile = useSyncUsersYamlFromFile();
  const syncUpload = useSyncUsersYamlUpload();
  const saveServer = useSaveUsersYamlToServer();
  const [exporting, setExporting] = useState(false);

  const onExport = async () => {
    setExporting(true);
    try {
      await downloadUsersYamlExport();
      toast.success("Downloaded users.yaml");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Export failed");
    } finally {
      setExporting(false);
    }
  };

  const onSyncServerFile = async () => {
    try {
      const res = await syncFile.mutateAsync();
      toast.success(
        `Synced: ${res.users_created} new users, ${res.holdings_added} holdings, ` +
          `${res.watchlist_items_added} watchlist items`
      );
      if (res.errors.length) toast.warning(res.errors.slice(0, 3).join("; "));
      refetch();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Sync failed");
    }
  };

  const onUploadApply = async (file: File) => {
    try {
      const res = await syncUpload.mutateAsync(file);
      toast.success(`Applied ${file.name} to database`);
      if (res.errors.length) toast.warning(res.errors.slice(0, 3).join("; "));
      refetch();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload sync failed");
    }
  };

  const onSaveServer = async (file: File) => {
    try {
      const res = await saveServer.mutateAsync(file);
      toast.success(`Saved to ${res.path}`);
      refetch();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    }
  };

  return (
    <Card className={cn("flex h-full flex-col", className)}>
      <CardHeader>
        <CardTitle className="text-foreground">Users config (YAML)</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col space-y-4 text-sm">
        <p className="text-muted-foreground">
          Maintain admin and user accounts, holdings, and watchlists in{" "}
          <code className="text-xs">config/users.yaml</code>. Copy from{" "}
          <a href="/samples/users.example.yaml" className="text-primary underline-offset-4 hover:underline">
            users.example.yaml
          </a>{" "}
          (or download export below).
        </p>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            className={cn(
              "rounded-md px-2 py-0.5 uppercase tracking-wider",
              status?.exists ? "bg-gain/15 text-gain" : "bg-amber-500/15 text-amber-400"
            )}
          >
            {status?.exists ? "File on server" : "No users.yaml on server"}
          </span>
          <span className="text-muted-foreground">{status?.user_count ?? "—"} DB users</span>
        </div>
        {status?.path && (
          <p className="break-all text-[11px] text-muted-foreground">Path: {status.path}</p>
        )}
        {status?.last_sync?.message && (
          <p className="text-[11px] text-muted-foreground">Last sync: {status.last_sync.message}</p>
        )}

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={exporting} onClick={onExport}>
            <Download className="h-4 w-4" />
            Export DB → YAML
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={syncFile.isPending || !status?.exists}
            onClick={onSyncServerFile}
          >
            <RefreshCw className={cn("h-4 w-4", syncFile.isPending && "animate-spin")} />
            Apply server file
          </Button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-border p-4 hover:bg-accent/40">
            <Upload className="h-5 w-5 text-primary" />
            <span className="text-xs font-medium">Upload YAML & apply to DB</span>
            <input
              type="file"
              accept=".yaml,.yml"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUploadApply(f);
                e.target.value = "";
              }}
            />
          </label>
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-border p-4 hover:bg-accent/40">
            <FileUp className="h-5 w-5 text-primary" />
            <span className="text-xs font-medium">Save YAML to server path</span>
            <input
              type="file"
              accept=".yaml,.yml"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onSaveServer(f);
                e.target.value = "";
              }}
            />
          </label>
        </div>
      </CardContent>
    </Card>
  );
}
