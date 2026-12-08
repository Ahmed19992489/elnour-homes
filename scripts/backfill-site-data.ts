// One-off, idempotent data backfill for the SEO fixes (audit 2026-12-08).
// Run on the server with the production DATABASE_URL:
//   npx tsx scripts/backfill-site-data.ts
//
// What it does:
//   1. Backfills a unique stored slug for every product that lacks one
//      (first in id order keeps the bare slug; later collisions get -2, -3…).
//   2. Strips the leaked literal "النص البديل للصورة:" line from product
//      descriptions (it belongs in img alt, not in the text).
//   3. Activates the "tables" category — 7 active products sit in it while
//      the category itself is inactive, so /products/tables says "غير متاحة".
//   4. Fixes the contact row: verified Facebook + Instagram links, no
//      Telegram account, official phones (01114323218 orders / 01118182424
//      after-sales); the old 01041939388 and the pasted fbclid URL go away.
//   5. Writes the verified About/Story content (founded 1980, family
//      business, Alexandria factory address, no showroom — factory only).
// Safe to re-run: every step skips rows that are already correct.
import "dotenv/config";
import * as db from "../server/db";
import {
  cleanProductDescription,
  productLatinName,
  slugifyProductName,
} from "../shared/productUtils";

const FACEBOOK_URL =
  "https://www.facebook.com/profile.php?id=1279778485472651";
const INSTAGRAM_URL = "https://www.instagram.com/elnourforsteel";

const ABOUT_AR =
  "النور هوم — النور للحديد المشغول — علامة عائلية منذ عام 1980، يديرها والدنا من مصنعنا في الإسكندرية (من الجديدة، خلف كومباوند مارسيليا، بجوار مركز الأوروبي لصيانة السيارات). نصمم وننفذ ديكورات وأثاث الاستيل بلمسة تجمع بين المتانة والذوق، ونهتم بالتشطيب وتناسب المقاسات والتفاصيل التي تجعل كل قطعة مناسبة لمساحتك.\n\nلا يوجد لدينا معرض — الزيارة في المصنع فقط. تصفح المنتجات أو تواصل معنا على واتساب لمناقشة أي مقاس أو تصميم خاص.";
const ABOUT_EN =
  "Elnour Home — Elnour for wrought iron — is a family business since 1980, run by our father from our factory in Alexandria (El-Gedida, behind Marsilia Compound, next to the European Car Maintenance Center). We design and craft steel décor and furniture that balances durability with refined style, caring about finishes, proportions, and the details that make every piece belong in your space.\n\nWe have no showroom — visits are at the factory only. Browse the catalogue or contact us on WhatsApp to discuss a custom size or design.";
const STORY_AR =
  "بدأت قصتنا عام 1980، حين أسس والدنا ورشة النور للحديد المشغول في الإسكندرية. من شغف بتحويل الحديد إلى قطع عملية وجميلة في الوقت نفسه، كبرت الورشة حتى صارت مصنعًا وشركة عائلية ننفذ فيها ديكورات وأثاث الاستيل — من الطرابيزات والفواصل إلى الأبواب والبوابات والسلالم — بجودة وتفاصيل نحرص عليها منذ البداية.\n\nاليوم نواصل تنفيذ أعمال استيل وديكور منزلية مصممة لتدوم وتضيف قيمة حقيقية للمساحات.";
const STORY_EN =
  "Our story began in 1980, when our father founded Elnour wrought-iron workshop in Alexandria. From a passion for turning iron into pieces that are both functional and beautiful, the workshop grew into a factory and a family company crafting steel décor and furniture — from tables and partitions to doors, gates and staircases — with the same care for quality and detail since day one.\n\nToday, we continue crafting steelwork and home décor designed to last and add real value to every setting.";

async function main() {
  await db.ensureProductColumns();

  // 1) Product slugs.
  const products = (await db.getAllProducts()).sort((a, b) => a.id - b.id);
  const taken = new Set(
    products.filter((p) => p.slug).map((p) => p.slug as string)
  );
  let slugsSet = 0;
  for (const p of products) {
    if (p.slug) continue;
    const base = slugifyProductName(productLatinName(p)) || `product-${p.id}`;
    let slug = base;
    let n = 2;
    while (taken.has(slug)) slug = `${base}-${n++}`;
    taken.add(slug);
    await db.updateProduct(p.id, { slug });
    slugsSet++;
    console.log(`  slug #${p.id} (${p.nameAr || p.name}) -> /products/${slug}`);
  }

  // 2) Strip the leaked alt-text line from descriptions.
  let descFixed = 0;
  for (const p of products) {
    const cleanDesc = cleanProductDescription(p.description);
    const cleanDescAr = cleanProductDescription(p.descriptionAr);
    if (
      cleanDesc !== (p.description || "") ||
      cleanDescAr !== (p.descriptionAr || "")
    ) {
      await db.updateProduct(p.id, {
        description: cleanDesc || null,
        descriptionAr: cleanDescAr || null,
      });
      descFixed++;
      console.log(`  cleaned description #${p.id}`);
    }
  }

  // 3) Activate the "tables" category (7 active products live in it).
  const tables = await db.getCategoryBySlug("tables");
  let tablesActivated = false;
  if (tables && tables.isActive !== "yes") {
    await db.updateCategory(tables.id, { isActive: "yes" });
    tablesActivated = true;
  }

  // 4) Contact row — only the fields we own; the WhatsApp message stays.
  await db.updateSiteContent("contact", {
    titleAr: FACEBOOK_URL, // facebookUrl
    titleEn: INSTAGRAM_URL, // instagramUrl
    contentAr: "", // telegramUrl — no Telegram account
    contentEn: "01114323218", // whatsappNumber (orders)
    subtitleEn: "01118182424", // phone (after-sales)
  });

  // 5) About / Story content (verified facts only).
  await db.updateSiteContent("about", { contentAr: ABOUT_AR, contentEn: ABOUT_EN });
  await db.updateSiteContent("story", { contentAr: STORY_AR, contentEn: STORY_EN });

  console.log("\nBackfill summary:");
  console.log(`  products checked: ${products.length}`);
  console.log(`  slugs backfilled: ${slugsSet}`);
  console.log(`  descriptions cleaned: ${descFixed}`);
  console.log(`  tables category activated: ${tablesActivated}`);
  console.log(`  contact row fixed: facebook=${FACEBOOK_URL}`);
  console.log(`                     instagram=${INSTAGRAM_URL}`);
  console.log(`                     whatsapp=01114323218 phone=01118182424 telegram=(removed)`);
  console.log(`  about/story content written`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
