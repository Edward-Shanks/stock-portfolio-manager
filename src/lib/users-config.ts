import { getApiBase } from "@/lib/api";
import { getAuthToken } from "@/store/auth-store";

export async function downloadUsersYamlExport(): Promise<void> {
  const token = getAuthToken();
  const res = await fetch(`${getApiBase()}/auth/users/config/export`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || "Export failed");
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "users.yaml";
  a.click();
  URL.revokeObjectURL(url);
}
