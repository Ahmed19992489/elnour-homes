// SSR entry — renders a public page to an HTML string for crawlers and
// first paint. Only public routes are rendered here (see serveStatic in
// server/_core/vite.ts): /admin, /account, /cart, /checkout and /wishlist
// stay SPA-only and are never passed to this module.
//
// Flow per request:
//   1. Resolve the route (product slug / category slug / static page).
//   2. Prefetch the data the page needs through the tRPC caller and seed
//      the React Query cache with the exact query keys the client uses.
//   3. Preload the lazy page module so renderToString renders the real
//      page instead of the Suspense fallback.
//   4. renderToString with a memory location, then return the HTML plus
//      the dehydrated cache and the <head> metadata for the template.

import React from "react";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider, dehydrate } from "@tanstack/react-query";
import { createTRPCClient, httpBatchLink } from "@trpc/client";
import { getQueryKey } from "@trpc/react-query";
import superjson from "superjson";
import { memoryLocation } from "wouter/memory-location";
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
  // memoryLocation adds the "?" itself, so the search string is returned
  // without it.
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
  set(getQueryKey(trpc.categories.active), categories);
  set(getQueryKey(trpc.products.active), products);
  set(getQueryKey(trpc.siteContent.list), siteContent);
  if (contact) set(getQueryKey(trpc.contactInfo.get), contact);
  if (settings) set(getQueryKey(trpc.settings.get), settings);

  // Review stats for the product cards (rating badges).
  const prefetchCardReviews = async (list: { id?: number }[]) => {
    await Promise.all(
      list.map(async (p) => {
        if (p.id == null) return;
        const rev = await prefetch.reviewsForProduct(p.id).catch(() => null);
        if (rev) set(getQueryKey(trpc.reviews.forProduct, { productId: p.id }), rev);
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
      set(getQueryKey(trpc.products.active, { category: category.slug }), catProducts);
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
        set(getQueryKey(trpc.products.bySlug, { slug }), product);
        const cat = categories.find((c) => c.slug === product.category);
        if (cat) data.category = cat;
        const rev = await prefetch.reviewsForProduct(product.id).catch(() => null);
        if (rev) {
          data.reviewStats = rev.stats;
          set(getQueryKey(trpc.reviews.forProduct, { productId: product.id }), rev);
        }
      }
    }
  } else if (path === "/offers") {
    const offers = await prefetch.couponsOffers().catch(() => null);
    if (offers) {
      data.offers = offers;
      set(getQueryKey(trpc.coupons.getOffers), offers);
    }
  } else if (path === "/work" || path === "/our-work") {
    const gallery = await prefetch.galleryList().catch(() => []);
    set(getQueryKey(trpc.gallery.list), gallery);
  }

  const head = buildHead(path, data);

  // Preload every lazy page module so renderToString renders the real page
  // instead of the Suspense fallback ("جاري تحميل الصفحة…").
  await Promise.all(PAGE_MODULES.map((load) => load().catch(() => undefined)));

  const { hook, searchHook } = memoryLocation({
    path: pathname,
    searchPath: search,
    static: true,
  });

  const html = renderToString(
    <QueryClientProvider client={queryClient}>
      <trpc.Provider client={trpcClient} queryClient={queryClient}>
        <App locationHook={hook} searchHook={searchHook} />
      </trpc.Provider>
    </QueryClientProvider>
  );

  return { html, dehydratedState: dehydrate(queryClient), head };
}
