import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider, hydrate } from "@tanstack/react-query";
import { httpBatchLink } from "@trpc/client";
import superjson from "superjson";
import { COOKIE_NAME } from "@shared/const";
import { trpc } from "./lib/trpc";
import App from "./App";
import "./index.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
      staleTime: 1000 * 30,
    },
  },
});

const trpcClient = trpc.createClient({
  links: [
    httpBatchLink({
      url: "/api/trpc",
      transformer: superjson,
      headers() {
        try {
          const raw = sessionStorage.getItem("manus-cookie");
          if (raw) {
            const prefix = `${COOKIE_NAME}=`;
            const pair = raw.split(";").find(s => s.trim().startsWith(prefix));
            const token = pair?.trim().slice(prefix.length);
            if (token) {
              return { Authorization: `Bearer ${token}` };
            }
          }
        } catch {
          // sessionStorage unavailable
        }
        return {};
      },
      fetch(input, init) {
        return globalThis.fetch(input, {
          ...(init ?? {}),
          credentials: "include",
        });
      },
    }),
  ],
});

// State prefetched on the server (see entry-server.tsx) is embedded by the
// template as window.__RQ_STATE__ (superjson, so Dates survive). Hydrate
// the cache from it so the first paint reuses the server data instead of
// refetching.
declare global {
  interface Window {
    __RQ_STATE__?: string;
  }
}
if (typeof window !== "undefined" && window.__RQ_STATE__) {
  try {
    hydrate(queryClient, superjson.parse(window.__RQ_STATE__));
  } catch {
    // Corrupt / stale state: fall back to fresh client-side fetching.
  }
  delete window.__RQ_STATE__;
}

// hydrateRoot: the server already rendered this page (SSR), so React
// attaches to the existing HTML instead of rendering from scratch.
ReactDOM.hydrateRoot(
  document.getElementById("root")!,
  <React.StrictMode>
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </trpc.Provider>
  </React.StrictMode>
);
