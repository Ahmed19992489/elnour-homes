// SSR prefetch contract + per-page head builder.
//
// The server (server/_core/ssrCaller.ts) implements `SsrPrefetch` with the
// tRPC caller and passes it to `render()` in entry-server.tsx. `buildHead`
// is pure: it turns the prefetched data for a pathname into the <head>
// metadata the server template injects. The same titles/descriptions are
// mirrored on the client by UpdateHead, so crawlers and browsers agree.

import {
  BOOKING_PHONE,
  AFTERSALES_PHONE,
  SITE_URL,
  breadcrumbJsonLd,
  furnitureStoreJsonLd,
  pageJsonLdGraph,
  productJsonLd,
  productMetaDescription,
  productImagesAbsolute,
  productPageJsonLd,
  type CategoryLike,
  type ProductLike,
  type ReviewStatsLike,
} from "../lib/seo";
import { productSlug } from "@shared/productUtils";

export type SiteContentLike = {
  sectionKey: string;
  titleAr?: string | null;
  titleEn?: string | null;
  subtitleAr?: string | null;
  subtitleEn?: string | null;
  contentAr?: string | null;
  contentEn?: string | null;
  isActive?: string | null;
};

export type ContactLike = {
  facebookUrl?: string | null;
  instagramUrl?: string | null;
  telegramUrl?: string | null;
  whatsappNumber?: string | null;
  whatsAppMessage?: string | null;
  phone?: string | null;
};

export type SettingsLike = { sqmPrice?: number | null };

export type CouponLike = {
  code: string;
  discountType?: string | null;
  discountValue?: string | number | null;
  expiresAt?: number | null;
  minOrderValue?: string | number | null;
};

export type OffersLike = CouponLike[];

/** Allowlist of public procedures reachable from SSR prefetch (see ssrCaller.ts). */
export interface SsrPrefetch {
  siteContentList: () => Promise<SiteContentLike[]>;
  categoriesActive: () => Promise<CategoryLike[]>;
  productsActive: (category?: string) => Promise<ProductLike[]>;
  productsById: (id: number) => Promise<ProductLike | undefined>;
  productsBySlug: (slug: string) => Promise<ProductLike | undefined>;
  couponsOffers: () => Promise<OffersLike>;
  contactInfoGet: () => Promise<ContactLike>;
  settingsGet: () => Promise<SettingsLike>;
  reviewsForProduct: (productId: number) => Promise<{ stats: ReviewStatsLike; reviews: unknown[] }>;
  galleryList: () => Promise<unknown[]>;
}

export type HeadMeta = {
  title?: string;
  description?: string;
  /** Canonical path ("/products/<slug>") — vite.ts prefixes CANONICAL_ORIGIN. */
  canonicalPath?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogType?: string;
  ogImage?: string;
  ogImageWidth?: number;
  ogImageHeight?: number;
  ogImageAlt?: string;
  locale?: string;
  publishedTime?: string;
  modifiedTime?: string;
  jsonLd?: unknown;
  redirect?: string;
  status?: number;
  noindex?: boolean;
  notFound?: boolean;
};

export type PrefetchedData = {
  categories: CategoryLike[];
  products: ProductLike[];
  siteContent: SiteContentLike[];
  contact?: ContactLike | null;
  offers?: OffersLike | null;
  product?: ProductLike | null;
  category?: CategoryLike | null;
  reviewStats?: ReviewStatsLike | null;
};

const LEGAL_META: Record<string, { titleAr: string; titleEn: string }> = {
  privacy: { titleAr: "سياسة الخصوصية", titleEn: "Privacy Policy" },
  terms: { titleAr: "الشروط والأحكام", titleEn: "Terms and Conditions" },
  returns: { titleAr: "سياسة الإرجاع والاستبدال", titleEn: "Returns and Refund Policy" },
};

function storeGraph(): Record<string, unknown> {
  return pageJsonLdGraph([furnitureStoreJsonLd()]);
}

export function buildHead(pathname: string, data: PrefetchedData): HeadMeta {
  const path = pathname.split("?")[0].replace(/\/+$/, "") || "/";

  if (path === "/") {
    return {
      title: "النور هوم (Elnour Home) - أثاث وديكورات استيل فاخرة | طرابيزات وفواصل",
      description:
        "أعمال أثاث وديكور منزلي فاخر من الاستيل: طرابيزات، كونسول، فواصل، ومرايات مضيئة. اطلب أونلاين مع توصيل لكافة المحافظات.",
      canonicalPath: "/",
      ogType: "website",
      ogImage: "/logo.png",
      jsonLd: storeGraph(),
    };
  }

  if (path === "/products" || path === "/catalog") {
    return {
      title: "كتالوج المنتجات | Elnour Home - أثاث وديكورات استيل",
      description:
        "تصفح كتالوج منتجات Elnour Home: طرابيزات، كونسول، فواصل، مسابح إضاءة وديكور حوائط من الاستيل الفاخر.",
      canonicalPath: "/products",
      ogType: "website",
      ogImage: "/logo.png",
      jsonLd: storeGraph(),
    };
  }

  if (path === "/work" || path === "/our-work") {
    return {
      title: "أعمالنا ومعرض الصور | Elnour Home - النور هوم",
      description:
        "نماذج من أعمال Elnour Home المنفذة: ديكورات استيل، طرابيزات، فواصل ومرايات بأعلى جودة تشطيب.",
      canonicalPath: "/work",
      ogType: "website",
      ogImage: "/logo.png",
      jsonLd: storeGraph(),
    };
  }

  if (path === "/offers") {
    return {
      title: "العروض والخصومات | Elnour Home - النور هوم",
      description:
        "اكشف أكواد الخصم النشطة من Elnour Home — أثاث وديكورات استيل فاخرة.",
      canonicalPath: "/offers",
      ogType: "website",
      ogImage: "/logo.png",
      jsonLd: storeGraph(),
    };
  }

  if (path === "/about" || path === "/story") {
    const isAbout = path === "/about";
    return {
      title: isAbout ? "من نحن | Elnour Home" : "قصتنا | Elnour Home",
      description:
        "تعرف على Elnour Home وقصة خبرتنا في تصميم وتنفيذ ديكورات وأثاث الاستيل المنزلي الفاخر",
      canonicalPath: path,
      ogType: "website",
      ogImage: "/logo.png",
      jsonLd: pageJsonLdGraph([
        furnitureStoreJsonLd(),
        {
          "@type": "AboutPage",
          name: isAbout ? "من نحن | Elnour Home - النور هوم" : "قصتنا | Elnour Home - النور هوم",
          description: "تاريخ Elnour Home وخبرتنا في تصميم وتنفيذ ديكورات وأثاث الاستيل المنزلي الفاخر",
          mainEntity: furnitureStoreJsonLd(),
        },
      ]),
    };
  }

  if (path === "/contact") {
    return {
      title: "اتصل بنا | Elnour Home - النور هوم",
      description: `تواصل مع Elnour Home (النور هوم) عبر واتساب الحجز ${BOOKING_PHONE}، أو خدمة ما بعد البيع ${AFTERSALES_PHONE}، أو عبر نموذج الرسائل.`,
      canonicalPath: "/contact",
      ogType: "website",
      ogImage: "/logo.png",
      jsonLd: storeGraph(),
    };
  }

  const legalKey = path.slice(1);
  if (LEGAL_META[legalKey]) {
    const legal = LEGAL_META[legalKey];
    return {
      title: `${legal.titleAr} | Elnour Home - النور هوم`,
      description: `${legal.titleAr} لموقع Elnour Home — أعمال ديكور منزلية وأثاث من الاستيل المطلى بدهانات الكتروستاتيك`,
      canonicalPath: path,
      ogType: "website",
      ogImage: "/logo.png",
      jsonLd: storeGraph(),
    };
  }

  if (path.startsWith("/products/")) {
    const slug = decodeURIComponent(path.slice("/products/".length));
    if (data.product) {
      const p = data.product;
      const images = productImagesAbsolute(p);
      return {
        title: `${p.nameAr || p.name} | النور هوم`,
        description: productMetaDescription(p),
        canonicalPath: `/products/${productSlug(p)}`,
        ogType: "product",
        ogImage: images[0] || "/logo.png",
        jsonLd: productPageJsonLd(p, {
          categoryName: data.category?.nameAr,
          categorySlug: data.category?.slug,
          reviewStats: data.reviewStats,
        }),
      };
    }
    if (data.category) {
      const c = data.category;
      const firstImage =
        data.products.find((p) => p.category === c.slug) || data.products[0];
      const images = firstImage ? productImagesAbsolute(firstImage) : [];
      return {
        title: `${c.nameAr} | Elnour Home - النور هوم`,
        description:
          c.descriptionAr ||
          `تصفح منتجات ${c.nameAr} من ديكورات وفواصل وطرابيزات وأثاث استيل`,
        canonicalPath: `/products/${c.slug}`,
        ogType: "website",
        ogImage: images[0] || "/logo.png",
        jsonLd: pageJsonLdGraph([
          furnitureStoreJsonLd(),
          breadcrumbJsonLd([
            { name: "الرئيسية", url: `${SITE_URL}/` },
            { name: "المنتجات", url: `${SITE_URL}/products` },
            { name: c.nameAr, url: `${SITE_URL}/products/${c.slug}` },
          ]),
        ]),
      };
    }
    // Unknown product/category slug: render the 404 page with noindex.
    return {
      title: "الصفحة غير موجودة | Elnour Home",
      description: "الصفحة التي تبحث عنها غير موجودة.",
      canonicalPath: path,
      ogType: "website",
      noindex: true,
      notFound: true,
      status: 404,
      jsonLd: storeGraph(),
    };
  }

  return {
    title: "الصفحة غير موجودة | Elnour Home",
    description: "الصفحة التي تبحث عنها غير موجودة.",
    canonicalPath: path,
    ogType: "website",
    noindex: true,
    notFound: true,
    status: 404,
    jsonLd: storeGraph(),
  };
}

// Re-exported so entry-server / ProductDetail share the same builders.
export { productJsonLd, productMetaDescription, productImagesAbsolute };
