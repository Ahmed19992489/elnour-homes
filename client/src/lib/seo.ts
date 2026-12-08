// SEO helpers shared by the SSR head builder (server-rendered pages) and the
// client-side UpdateHead calls, so both emit the same titles, descriptions
// and structured data. No DOM access here.

import { cleanProductDescription, productUrl } from "@shared/productUtils";

export const SITE_URL = "https://elnourhomes.com";
export const FACEBOOK_URL = "https://www.facebook.com/profile.php?id=1279778485472651";
export const INSTAGRAM_URL = "https://www.instagram.com/elnourforsteel";
export const BOOKING_PHONE = "01114323218";
export const AFTERSALES_PHONE = "01118182424";

export type ProductLike = {
  id?: number;
  name?: string | null;
  nameAr?: string | null;
  slug?: string | null;
  description?: string | null;
  descriptionAr?: string | null;
  price?: string | null;
  originalPrice?: string | null;
  pricingType?: string | null;
  pricePerMeter?: string | null;
  category?: string | null;
  specifications?: string | null;
  images?: string | null;
  updatedAt?: string | Date | null;
};

export type CategoryLike = {
  slug: string;
  nameAr: string;
  nameEn: string;
  descriptionAr?: string | null;
  descriptionEn?: string | null;
  updatedAt?: string | Date | null;
};

export type ReviewStatsLike = { average?: number | null; count?: number | null };

export function productDisplayName(p: ProductLike): string {
  return p.nameAr || p.name || "";
}

export function productMetaDescription(p: ProductLike): string {
  return cleanProductDescription(p.description || p.descriptionAr || "").slice(0, 155);
}

export function productImagesAbsolute(p: ProductLike): string[] {
  const raw = (p.images || "").trim();
  if (!raw) return [];
  let list: string[] = [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) list = parsed.filter((x): x is string => typeof x === "string");
  } catch {
    list = raw.split(",").map((s) => s.trim()).filter(Boolean);
  }
  return list.map((img) => (img.startsWith("http") ? img : `${SITE_URL}${img.startsWith("/") ? img : `/${img}`}`));
}

/** Price shown for the product (per-meter products show the per-metre price). */
export function productOfferPrice(p: ProductLike): number {
  if (p.pricingType === "per_meter" && p.pricePerMeter) return parseFloat(p.pricePerMeter) || 0;
  return parseFloat(p.price || "0") || 0;
}

const SPEC_LABELS: Record<string, string> = {
  material: "المادة",
  dimensions: "الأبعاد",
  finish: "التشطيب",
  care: "العناية",
};

function parseSpecs(p: ProductLike): { name: string; value: string }[] {
  try {
    if (!p.specifications) return [];
    const obj = JSON.parse(p.specifications) as Record<string, string>;
    return Object.entries(obj)
      .filter(([, v]) => String(v ?? "").trim())
      .map(([k, v]) => ({ name: SPEC_LABELS[k] || k, value: String(v) }));
  } catch {
    return [];
  }
}

export function furnitureStoreJsonLd(): Record<string, unknown> {
  return {
    "@type": "FurnitureStore",
    name: "Elnour Home - النور هوم",
    alternateName: "النور هوم",
    url: SITE_URL,
    logo: `${SITE_URL}/logo.png`,
    image: `${SITE_URL}/logo.png`,
    description:
      "علامة مصرية متخصصة في تصميم وتصنيع الأثاث الفاخر والديكورات الجدارية والحلول المعدنية العصرية",
    telephone: [`+20${AFTERSALES_PHONE.slice(1)}`, `+20${BOOKING_PHONE.slice(1)}`],
    contactPoint: [
      {
        "@type": "ContactPoint",
        telephone: `+20${BOOKING_PHONE.slice(1)}`,
        contactType: "sales",
        areaServed: "EG",
        availableLanguage: ["ar", "en"],
      },
      {
        "@type": "ContactPoint",
        telephone: `+20${AFTERSALES_PHONE.slice(1)}`,
        contactType: "customer service",
        areaServed: "EG",
        availableLanguage: ["ar", "en"],
      },
    ],
    address: {
      "@type": "PostalAddress",
      streetAddress: "من الجديدة، خلف كومباوند مارسيليا، بجوار مركز الأوروبي لصيانة السيارات",
      addressLocality: "الإسكندرية",
      addressRegion: "الإسكندرية",
      addressCountry: "EG",
    },
    geo: { "@type": "GeoCoordinates", latitude: 31.2001, longitude: 29.9187 },
    priceRange: "$$",
    currenciesAccepted: "EGP",
    paymentAccepted: "Cash, InstaPay, E-Wallet",
    openingHours: "Mo-Sa 09:00-22:00",
    sameAs: [FACEBOOK_URL, INSTAGRAM_URL],
    areaServed: { "@type": "Country", name: "Egypt" },
    foundingDate: "1980",
  };
}

export function breadcrumbJsonLd(
  items: { name: string; url?: string }[]
): Record<string, unknown> {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      ...(item.url ? { item: item.url } : {}),
    })),
  };
}

export function productJsonLd(
  p: ProductLike,
  opts: { categoryName?: string; reviewStats?: ReviewStatsLike | null } = {}
): Record<string, unknown> {
  const images = productImagesAbsolute(p);
  const specs = parseSpecs(p);
  const avg = Number(opts.reviewStats?.average || 0);
  const count = Number(opts.reviewStats?.count || 0);
  return {
    "@type": "Product",
    name: productDisplayName(p),
    alternateName: p.name || undefined,
    description: productMetaDescription(p) || undefined,
    sku: `ELN-${p.id}`,
    category: opts.categoryName || p.category || undefined,
    image: images,
    brand: { "@type": "Brand", name: "Elnour Home" },
    ...(specs.length
      ? {
          additionalProperty: specs.map((s) => ({
            "@type": "PropertyValue",
            name: s.name,
            value: s.value,
          })),
        }
      : {}),
    offers: {
      "@type": "Offer",
      price: productOfferPrice(p),
      priceCurrency: "EGP",
      availability: "https://schema.org/InStock",
      url: `${SITE_URL}${productUrl(p)}`,
      seller: { "@type": "Organization", name: "Elnour Home" },
    },
    ...(avg > 0 && count > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: avg,
            ratingCount: count,
            reviewCount: count,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
  };
}

/** One @graph holding the store entity plus the page entities. */
export function pageJsonLdGraph(entities: Record<string, unknown>[]): Record<string, unknown> {
  return { "@context": "https://schema.org", "@graph": entities };
}

export function productPageJsonLd(
  p: ProductLike,
  opts: { categoryName?: string; categorySlug?: string; reviewStats?: ReviewStatsLike | null } = {}
): Record<string, unknown> {
  const crumbs: { name: string; url?: string }[] = [
    { name: "الرئيسية", url: `${SITE_URL}/` },
    { name: "المنتجات", url: `${SITE_URL}/products` },
  ];
  if (opts.categoryName) {
    crumbs.push({
      name: opts.categoryName,
      url: opts.categorySlug ? `${SITE_URL}/products/${opts.categorySlug}` : undefined,
    });
  }
  crumbs.push({ name: productDisplayName(p), url: `${SITE_URL}${productUrl(p)}` });
  return pageJsonLdGraph([
    furnitureStoreJsonLd(),
    productJsonLd(p, opts),
    breadcrumbJsonLd(crumbs),
  ]);
}
