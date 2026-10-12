"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CandlestickChart } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { AuthUser, useAuthStore } from "@/store/auth-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface TokenResponse {
  access_token: string;
  user: AuthUser;
}

export default function LoginPage() {
  const router = useRouter();
  const setSession = useAuthStore((s) => s.setSession);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api.post<TokenResponse>("/auth/login", {
        email: email.trim(),
        password: password.trim(),
      });
      setSession(res.access_token, res.user);
      toast.success(`Welcome back, ${res.user.name}`);
      router.replace("/");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4">
      <div
        className="pointer-events-none absolute inset-0 opacity-70"
        style={{
          background:
            "radial-gradient(ellipse 80% 50% at 50% -20%, rgba(16,185,129,0.22), transparent), radial-gradient(ellipse 60% 40% at 100% 100%, rgba(15,118,110,0.18), transparent)",
        }}
      />
      <div className="relative w-full max-w-md space-y-8">
        <div className="text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500/90 to-teal-700 text-white shadow-lg shadow-emerald-900/30">
            <CandlestickChart className="h-7 w-7" />
          </div>
          <h1 className="font-heading text-3xl font-semibold tracking-tight">Stock Watcher</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Sign in to your portfolio workspace
          </p>
        </div>

        <form
          onSubmit={onSubmit}
          className="space-y-4 rounded-2xl border border-border/60 bg-card/60 p-6 shadow-xl backdrop-blur-xl"
        >
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setPassword("");
              }}
              placeholder="you@example.com"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? "Signing in…" : "Sign in"}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            No account?{" "}
            <Link href="/register" className="text-primary underline-offset-4 hover:underline">
              Register
            </Link>
          </p>
        </form>
        <p className="text-center text-[11px] text-muted-foreground">
          Default admin: admin@example.com / admin123
          <br />
          Demo user: tester@example.com / test123456
        </p>
      </div>
    </div>
  );
}
