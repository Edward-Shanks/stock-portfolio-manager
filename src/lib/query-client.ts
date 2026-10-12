import { QueryClient } from "@tanstack/react-query";

/** Shared client so background import jobs can invalidate caches after commit. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});
