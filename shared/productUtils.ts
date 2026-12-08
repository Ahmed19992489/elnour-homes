// Shared product helpers — used by the server (routers, sitemap, SSR head)
// and the client (product links, meta). No DOM / Node-only imports here.

const LATIN_RE = /[a-z0-9]/i;

/**
 * Pick the Latin (English) name of a product. `name` and `nameAr` are
 * sometimes swapped in the data, so prefer whichever field actually
 * contains Latin characters.
 */
export function productLatinName(product: {
  name?: string | null;
  nameAr?: string | null;
}): string {
  const name = (product.name || "").trim();
  if (LATIN_RE.test(name)) return name;
  const nameAr = (product.nameAr || "").trim();
  if (LATIN_RE.test(nameAr)) return nameAr;
  return "";
}

/** "Tree of Life" -> "tree-of-life"; "2. Floral Door" -> "2-floral-door". */
export function slugifyProductName(latinName: string): string {
  return latinName
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

/**
 * Canonical slug for a product: the stored slug wins; otherwise it is
 * derived from the English name; last resort is `product-<id>` (never empty).
 */
export function productSlug(product: {
  id?: number;
  slug?: string | null;
  name?: string | null;
  nameAr?: string | null;
}): string {
  const stored = (product.slug || "").trim();
  if (stored) return stored;
  const derived = slugifyProductName(productLatinName(product));
  if (derived) return derived;
  return product.id != null ? `product-${product.id}` : "product";
}

/** Canonical product URL: /products/<slug>. */
export function productUrl(product: {
  id?: number;
  slug?: string | null;
  name?: string | null;
  nameAr?: string | null;
}): string {
  return `/products/${productSlug(product)}`;
}

const ALT_TEXT_LINE_RE = /^[ \t]*النص البديل للصورة:[ \t]*$/gim;

/**
 * Strip the literal "النص البديل للصورة:" line that leaked into some product
 * descriptions (it belongs in the img `alt` attribute, not in the text
 * visitors — and search engines — read).
 */
export function cleanProductDescription(text?: string | null): string {
  if (!text) return "";
  return text.replace(ALT_TEXT_LINE_RE, "").replace(/\n{3,}/g, "\n\n").trim();
}
