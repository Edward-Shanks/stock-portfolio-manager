"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";

function ScreenerRedirect() {
  const router = useRouter();
  const params = useSearchParams();

  useEffect(() => {
    const next = new URLSearchParams(params.toString());
    if (!next.has("stage")) next.set("stage", "discover");
    router.replace(`/trade-lab?${next.toString()}`);
  }, [params, router]);

  return <p className="text-sm text-muted-foreground">Opening Trade Lab…</p>;
}

export default function ScreenerPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Opening Trade Lab…</p>}>
      <ScreenerRedirect />
    </Suspense>
  );
}
