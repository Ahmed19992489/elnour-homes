// SSR entry — renders a public page to an HTML string for crawlers and
// first paint. Only public routes are rendered here (see serveStatic in
// server/_core/vite.ts): /admin, /account, /cart, /checkout and /wishlist
// stay SPA-only and are never passed to this module.
//
// Flow per request:
//   1. Resolve the route (product slug / category slug / static page).
//   2. Prefetch the data the page needs through the tRPC caller and seed
//      the React Query cache with the exact query keys the client uses.
//   3. Preload the lazy page modules so the Suspense boundaries resolve.
//   4. renderToPipeableStream (renderToString cannot render Suspense
//      boundaries — the pages are React.lazy — so it aborts and returns
//      only the fallback) with a static location hook, then return the
//      HTML plus the dehydrated cache and the <head> metadata.

import React from "react";
import { renderToPipeableStream } from "react-dom/server";
import { Writable } from "node:stream";
import { QueryClient, QueryClientProvider, dehydrate } from "@tanstack/react-query";
import { createTRPCClient, httpBatchLink } from "@trpc/client";
import { getQueryKey } from "@trpc/react-query";
import superjson from "superjson";
import type { BaseLocationHook, BaseSearchHook } from "wouter";
import App from "./App";
import { trpc } from "./lib/trpc";
import type { AppRouter } from "../../server/routers";
import {
  buildHead,
  type HeadMeta,
  type PrefetchedData,
  type SsrPrefetch,
} from "./ssr/prefetch";
import { productSlug } from "@shared/productUtils";

const PAGE_MODULES = [
  () => import("./pages/Home"),
  () => import("./pages/CatalogPage"),
  () => import("./pages/CategoryPage"),
  () => import("./pages/ProductDetail"),
  () => import("./pages/ContentPage"),
  () => import("./pages/WorkPage"),
  () => import("./pages/OffersPage"),
  () => import("./pages/ContactPage"),
  () => import("./pages/LegalPages"),
  () => import("./pages/NotFound"),
];

function splitUrl(url: string): { pathname: string; search: string } {
  const [pathname, search = ""] = url.split("?");
  // The search string is returned without the "?" — matching what
  // wouter's memory location hook used to provide.
  return { pathname, search };
}

export async function render(url: string, prefetch: SsrPrefetch) {
  const { pathname, search } = splitUrl(url);

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false },
    },
  });
  const trpcClient = createTRPCClient<AppRouter>({
    links: [httpBatchLink({ url: "/api/trpc", transformer: superjson })],
  });

  // /product/:id (legacy) -> 301 to the canonical slug URL.
  const legacyMatch = pathname.match(/^\/product\/(\d+)$/);
  if (legacyMatch) {
    const product = await prefetch.productsById(Number(legacyMatch[1])).catch(() => undefined);
    if (product) {
      const head: HeadMeta = { redirect: `/products/${productSlug(product)}`, status: 301 };
      return { html: "", dehydratedState: dehydrate(queryClient), head };
    }
    const head: HeadMeta = { redirect: "/products", status: 301 };
    return { html: "", dehydratedState: dehydrate(queryClient), head };
  }

  const data: PrefetchedData = { categories: [], products: [], siteContent: [] };
  const set = (key: unknown, value: unknown) => {
    (queryClient.setQueryData as (k: unknown, v: unknown) => void)(key, value);
  };

  // Data every public page needs (header/footer + catalog).
  const [categories, products, siteContent, contact, settings] = await Promise.all([
    prefetch.categoriesActive().catch(() => []),
    prefetch.productsActive().catch(() => []),
    prefetch.siteContentList().catch(() => []),
    prefetch.contactInfoGet().catch(() => null),
    prefetch.settingsGet().catch(() => null),
  ]);
  data.categories = categories;
  data.products = products;
  data.siteContent = siteContent;
  data.contact = contact;
  // getQueryKey defaults to type "any" (a fuzzy key without the type),
  // but useQuery looks data up under type "query" — seeding without the
  // type writes under a different hash and the components stay in their
  // loading state during SSR (and refetch after hydration).
  set(getQueryKey(trpc.categories.active, undefined, "query"), categories);
  set(getQueryKey(trpc.products.active, undefined, "query"), products);
  set(getQueryKey(trpc.siteContent.list, undefined, "query"), siteContent);
  if (contact) set(getQueryKey(trpc.contactInfo.get, undefined, "query"), contact);
  if (settings) set(getQueryKey(trpc.settings.get, undefined, "query"), settings);

  // Review stats for the product cards (rating badges).
  const prefetchCardReviews = async (list: { id?: number }[]) => {
    await Promise.all(
      list.map(async (p) => {
        if (p.id == null) return;
        const rev = await prefetch.reviewsForProduct(p.id).catch(() => null);
        if (rev) set(getQueryKey(trpc.reviews.forProduct, { productId: p.id }, "query"), rev);
      })
    );
  };

  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/" || path === "/products" || path === "/catalog") {
    await prefetchCardReviews(products);
  } else if (path.startsWith("/products/")) {
    const slug = decodeURIComponent(path.slice("/products/".length));
    const category = categories.find((c) => c.slug === slug);
    if (category) {
      data.category = category;
      const catProducts = await prefetch.productsActive(category.slug).catch(() => []);
      data.products = catProducts;
      set(getQueryKey(trpc.products.active, { category: category.slug }, "query"), catProducts);
      await prefetchCardReviews(catProducts);
    } else if (/^\d+$/.test(slug)) {
      // Legacy /products/:id -> 301 to the slug URL.
      const product = await prefetch.productsById(Number(slug)).catch(() => undefined);
      const head: HeadMeta = product
        ? { redirect: `/products/${productSlug(product)}`, status: 301 }
        : { redirect: "/products", status: 301 };
      return { html: "", dehydratedState: dehydrate(queryClient), head };
    } else {
      const product = await prefetch.productsBySlug(slug).catch(() => undefined);
      if (product) {
        data.product = product;
        set(getQueryKey(trpc.products.bySlug, { slug }, "query"), product);
        const cat = categories.find((c) => c.slug === product.category);
        if (cat) data.category = cat;
        const rev = await prefetch.reviewsForProduct(product.id).catch(() => null);
        if (rev) {
          data.reviewStats = rev.stats;
          set(getQueryKey(trpc.reviews.forProduct, { productId: product.id }, "query"), rev);
        }
      }
    }
  } else if (path === "/offers") {
    const offers = await prefetch.couponsOffers().catch(() => null);
    if (offers) {
      data.offers = offers;
      set(getQueryKey(trpc.coupons.getOffers, undefined, "query"), offers);
    }
  } else if (path === "/work" || path === "/our-work") {
    const gallery = await prefetch.galleryList().catch(() => []);
    set(getQueryKey(trpc.gallery.list, undefined, "query"), gallery);
  }

  const head = buildHead(path, data);

  // Preload every lazy page module so the Suspense boundaries resolve
  // instead of rendering the fallback ("جاري تحميل الصفحة…").
  await Promise.all(PAGE_MODULES.map((load) => load().catch(() => undefined)));

  // wouter's memoryLocation hook calls useSyncExternalStore without a
  // getServerSnapshot, which throws during renderToString ("Missing
  // getServerSnapshot, which is required for server-rendered content")
  // and makes every SSR page fall back to the SPA shell. SSR only ever
  // renders one fixed URL per request, so a plain static hook is all
  // the Router needs here — no subscription, no navigation.
  const locationHook: BaseLocationHook = () => [pathname, () => {}];
  const searchHook: BaseSearchHook = () => search;

  // renderToString cannot render Suspense boundaries (the pages are
  // React.lazy), so it aborts and returns only the fallback content.
  // renderToPipeableStream with onAllReady waits for the lazy modules,
  // then streams the complete HTML.
  const html = await new Promise<string>((resolve, reject) => {
    const { pipe } = renderToPipeableStream(
      <QueryClientProvider client={queryClient}>
        <trpc.Provider client={trpcClient} queryClient={queryClient}>
          <App locationHook={locationHook} searchHook={searchHook} />
        </trpc.Provider>
      </QueryClientProvider>,
      {
        onAllReady() {
          let out = "";
          const writable = new Writable({
            write(chunk, _encoding, callback) {
              out += chunk.toString();
              callback();
            },
          });
          writable.on("finish", () => resolve(out));
          writable.on("error", reject);
          pipe(writable);
        },
        onShellError: reject,
        onError(error) {
          console.error("[SSR] render error (continuing with fallback content):", error);
        },
      },
    );
  });

  return { html, dehydratedState: dehydrate(queryClient), head };
}
