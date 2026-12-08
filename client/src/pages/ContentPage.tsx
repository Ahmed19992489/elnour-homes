import PublicLayout from "@/components/storefront/PublicLayout";
import { useLanguage } from "@/contexts/LanguageContext";
import { UpdateHead } from "@/components/UpdateHead";
import { trpc } from "@/lib/trpc";
import { FACEBOOK_URL, INSTAGRAM_URL } from "@/lib/seo";
import { ArrowLeft, Loader2 } from "lucide-react";
import { Link } from "wouter";

type ContentPageProps = {
  sectionKey: "about" | "story";
};

const fallbackContent = {
  about: {
    titleAr: "من نحن", titleEn: "About Us", subtitleAr: "استيل بتفاصيل تصنع الفرق", subtitleEn: "Steel crafted for meaningful spaces",
    contentAr: "النور هوم — النور للحديد المشغول — علامة عائلية منذ عام 1980، يديرها والدنا من مصنعنا في الإسكندرية (من الجديدة، خلف كومباوند مارسيليا، بجوار مركز الأوروبي لصيانة السيارات). نصمم وننفذ ديكورات وأثاث الاستيل بلمسة تجمع بين المتانة والذوق، ونهتم بالتشطيب وتناسب المقاسات والتفاصيل التي تجعل كل قطعة مناسبة لمساحتك.\n\nلا يوجد لدينا معرض — الزيارة في المصنع فقط. تصفح المنتجات أو تواصل معنا على واتساب لمناقشة أي مقاس أو تصميم خاص.",
    contentEn: "Elnour Home — Elnour for wrought iron — is a family business since 1980, run by our father from our factory in Alexandria (El-Gedida, behind Marsilia Compound, next to the European Car Maintenance Center). We design and craft steel décor and furniture that balances durability with refined style, caring about finishes, proportions, and the details that make every piece belong in your space.\n\nWe have no showroom — visits are at the factory only. Browse the catalogue or contact us on WhatsApp to discuss a custom size or design.",
  },
  story: {
    titleAr: "قصتنا", titleEn: "Our Story", subtitleAr: "خبرة تتطور مع كل مشروع", subtitleEn: "Experience refined with every project",
    contentAr: "بدأت قصتنا عام 1980، حين أسس والدنا ورشة النور للحديد المشغول في الإسكندرية. من شغف بتحويل الحديد إلى قطع عملية وجميلة في الوقت نفسه، كبرت الورشة حتى صارت مصنعًا وشركة عائلية ننفذ فيها ديكورات وأثاث الاستيل — من الطرابيزات والفواصل إلى الأبواب والبوابات والسلالم — بجودة وتفاصيل نحرص عليها منذ البداية.\n\nاليوم نواصل تنفيذ أعمال استيل وديكور منزلية مصممة لتدوم وتضيف قيمة حقيقية للمساحات.",
    contentEn: "Our story began in 1980, when our father founded Elnour wrought-iron workshop in Alexandria. From a passion for turning iron into pieces that are both functional and beautiful, the workshop grew into a factory and a family company crafting steel décor and furniture — from tables and partitions to doors, gates and staircases — with the same care for quality and detail since day one.\n\nToday, we continue crafting steelwork and home décor designed to last and add real value to every setting.",
  },
};

export default function ContentPage({ sectionKey }: ContentPageProps) {
  const { lang, isRTL } = useLanguage();

  UpdateHead({
    title: lang === "ar" ? (sectionKey === "about" ? "من نحن | Elnour Home" : "قصتنا | Elnour Home") : (sectionKey === "about" ? "About Us | Elnour Home" : "Our Story | Elnour Home"),
    description: lang === "ar" ? "تعرف على Elnour Home وقصة خبرتنا في تصميم وتنفيذ ديكورات وأثاث الاستيل المنزلي الفاخر" : "Learn about Elnour Home and our experience designing and crafting luxury steel home décor and furniture",
    path: `/${sectionKey}`,
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "AboutPage",
      "mainEntity": {
        "@type": "HomeGoodsStore",
        "name": "Elnour Home",
        "description": lang === "ar" ? "أعمال ديكور منزلية فاخرة وأثاث عصري من الاستيل" : "Luxury home décor and modern steel furniture",
        "url": "https://elnourhomes.com",
        "telephone": "+201118182424",
        "sameAs": [FACEBOOK_URL, INSTAGRAM_URL],
      },
    },
  });
  const { data: sections, isLoading } = trpc.siteContent.list.useQuery();
  const fallback = fallbackContent[sectionKey];
  const section = sections?.find((item) => item.sectionKey === sectionKey);
  const title = lang === "ar" ? section?.titleAr || fallback.titleAr : section?.titleEn || fallback.titleEn;
  const subtitle = lang === "ar" ? section?.subtitleAr || fallback.subtitleAr : section?.subtitleEn || fallback.subtitleEn;
  const body = lang === "ar" ? section?.contentAr || fallback.contentAr : section?.contentEn || fallback.contentEn;

  return <PublicLayout>
    <section className="border-b border-[#ddd6c8] bg-[#24211d] px-4 py-16 text-[#f9f7f2] md:py-24">
      <div className="container max-w-4xl">
        <p className="text-sm font-bold tracking-[0.2em] text-[#d5af58]">ELNOUR HOME</p>
        <h1 className="mt-4 text-4xl font-black md:text-6xl">{title}</h1>
        <p className="mt-5 max-w-2xl text-lg leading-8 text-[#ded8ce]">{subtitle}</p>
      </div>
    </section>
    <section className="container max-w-4xl py-14 md:py-20">
      {isLoading ? <div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-[#ad842f]" /></div> : <div className="rounded-2xl border border-[#e0dacd] bg-white p-7 shadow-sm md:p-12">
        <div className="space-y-5 text-base leading-9 text-[#514c42] md:text-lg">
          {(body || "").split(/\n+/).filter(Boolean).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
        </div>
        <div className="mt-10 border-t border-[#e8e1d5] pt-6">
          <Link href="/products" className="inline-flex items-center font-bold text-[#8c681d] hover:text-[#24211d]">{lang === "ar" ? "استكشف المنتجات" : "Explore products"}<ArrowLeft className={`h-4 w-4 ${isRTL ? "mr-2" : "ml-2 rotate-180"}`} /></Link>
        </div>
      </div>}
    </section>
  </PublicLayout>;
}

