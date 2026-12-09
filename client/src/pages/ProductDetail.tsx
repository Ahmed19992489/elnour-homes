import { useParams, Link, useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { BOOKING_PHONE, productMetaDescription, productPageJsonLd } from "@/lib/seo";
import { cleanProductDescription, productUrl } from "@shared/productUtils";
import { normalizeEgyptianPhone } from "@shared/phone";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, ArrowRight, Calculator, Check, Heart, MessageCircle, Palette, Ruler, ShoppingCart, Phone, Star, Globe, ShieldCheck, Gem, Paintbrush, Truck, BellRing, Tag, ListChecks, RotateCcw, Plus, Minus } from "lucide-react";
import React, { useState, useEffect, useMemo, useRef } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { useCart } from "@/contexts/CartContext";
import { useWishlist } from "@/contexts/WishlistContext";
import { useAuth } from "@/_core/hooks/useAuth";
import PublicLayout from "@/components/storefront/PublicLayout";
import { getPrimaryProductImage, parseProductImages } from "@/lib/productImages";
import { UpdateHead } from "@/components/UpdateHead";
import ReviewSection from "@/components/storefront/ReviewSection";
import { SQM_PRICE_EGP } from "@shared/const";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { ChevronLeft } from "lucide-react";

function getUtmParams() {
  // SSR guard: window.location is unavailable during renderToString — UTM
  // params are only needed for order submission (client-only interaction).
  if (typeof window === "undefined") {
    return {
      utmSource: undefined,
      utmMedium: undefined,
      utmCampaign: undefined,
      utmContent: undefined,
      utmTerm: undefined,
    };
  }
  const params = new URLSearchParams(window.location.search);
  return {
    utmSource: params.get("utm_source") || undefined,
    utmMedium: params.get("utm_medium") || undefined,
    utmCampaign: params.get("utm_campaign") || undefined,
    utmContent: params.get("utm_content") || undefined,
    utmTerm: params.get("utm_term") || undefined,
  };
}

function splitOptions(value?: string | null) {
  return (value || "").split(/[،,;؛]+/).map((option) => option.trim()).filter(Boolean);
}

interface SizeOption {
  labelAr: string;
  labelEn: string;
  price: string;
}

interface ColorOption {
  labelAr: string;
  labelEn: string;
  hex: string;
}

const arabicDigitMap: Record<string, string> = { "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9" };

function normalizeSizeLabel(raw: string): string {
  return raw
    .replace(/[۰-۹٠-٩]/g, (ch) => arabicDigitMap[ch] ?? ch)
    .toLowerCase()
    .replace(/سم|cm|inch|in\b/g, "")
    .replace(/×/g, "x")
    .replace(/[\s،,;؛_.-]+/g, "")
    .trim();
}

function extractNumbers(norm: string): number[] {
  const out: number[] = [];
  const re = /\d+(?:[.,]\d+)?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(norm)) !== null) out.push(parseFloat(m[0]));
  return out;
}

// مطابقة أحادية الاتجاه: أرقام نص الاختيار (مثل "60 سم" → [60]) يجب أن تظهر كلها داخل تسمية الخيار ("صغير 60×60 سم" → [60,60])
function findSizeOption(sizeOptions: SizeOption[], label: string): SizeOption | undefined {
  const needle = normalizeSizeLabel(label);
  const needleNums = extractNumbers(needle);
  if (!needleNums.length) return undefined;
  const exact = sizeOptions.find((o) => {
    const normAr = normalizeSizeLabel(o.labelAr);
    const normEn = normalizeSizeLabel(o.labelEn);
    if (normAr === needle || normEn === needle) return true;
    const needleDims = extractDimensionPairs(needle);
    if (needleDims.length > 0) {
      const matchDim = (norm: string) => extractDimensionPairs(norm).some((d) => needleDims.some((n) => n[0] === d[0] && n[1] === d[1]));
      if (matchDim(normAr) || matchDim(normEn)) return true;
    }
    const allNumsIn = (norm: string) => needleNums.every((n) => extractNumbers(norm).includes(n));
    return allNumsIn(normAr) || allNumsIn(normEn);
  });
  return exact;
}

// يستخرج أزواج الأرقام (الأبعاد) من تسمية معيارية مثل "صغير60x60" → [[60,60]]
function extractDimensionPairs(norm: string): [number, number][] {
  const out: [number, number][] = [];
  const re = /(\d+(?:[.,]\d+)?)\s*[×xX*]\s*(\d+(?:[.,]\d+)?)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(norm)) !== null) out.push([parseFloat(m[1]), parseFloat(m[2])]);
  return out;
}

function parseSizeOptions(value?: string | null): SizeOption[] {
  try {
    if (!value) return [];
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((opt) => opt && opt.labelAr).map((opt) => ({
      labelAr: String(opt.labelAr ?? ""),
      labelEn: String(opt.labelEn ?? opt.labelAr ?? ""),
      price: String(opt.price ?? "0"),
    }));
  } catch {
    return [];
  }
}

function colorSwatch(name?: string) {
  if (!name) return "#d7c6a4";
  const normalized = name.trim().toLocaleLowerCase();
  if (/(ذهبي|gold)/.test(normalized)) return "#c7a256";
  if (/(فضي|silver)/.test(normalized)) return "#b7b8b9";
  if (/(أسود|اسود|black)/.test(normalized)) return "#242424";
  if (/(أبيض|ابيض|white)/.test(normalized)) return "#f7f6f2";
  if (/(برونزي|bronze|نحاسي|copper)/.test(normalized)) return "#9a6544";
  if (/(رمادي|gray|grey)/.test(normalized)) return "#737373";
  return "#d7c6a4";
}

function parseColorOptions(value?: string | null): ColorOption[] {
  try {
    if (!value) return [];
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((opt) => {
        if (typeof opt === "string") {
          return {
            labelAr: opt,
            labelEn: opt,
            hex: colorSwatch(opt),
          };
        }
        if (typeof opt === "object" && opt !== null) {
          const labelAr = String(opt.labelAr ?? opt.name ?? opt.label ?? "").trim();
          const labelEn = String(opt.labelEn ?? labelAr).trim();
          const hex = String(opt.hex || colorSwatch(labelAr));
          if (!labelAr) return null;
          return { labelAr, labelEn, hex };
        }
        return null;
      })
      .filter((opt): opt is ColorOption => opt !== null);
  } catch {
    return splitOptions(value).map((opt) => ({
      labelAr: opt,
      labelEn: opt,
      hex: colorSwatch(opt),
    }));
  }
}

function formatPrice(price: number) {
  return price.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

// يستخرج أبعاد المقاس من التسمية العربية مثل "متوسط 120×60 سم"
function parseDimensions(labelAr: string): { w: number; h: number } | null {
  const match = labelAr.match(/(\d+(?:[.,]\d+)?)\s*[×xX*]\s*(\d+(?:[.,]\d+)?)/);
  if (!match) return null;
  return { w: parseFloat(match[1]), h: parseFloat(match[2]) };
}

// سعر المتر المربع × 3000 ج (للبراويز والطابوهات) محسوبًا من أبعاد المقاس المختار
function computedSquareMeterPrice(labelAr: string, sqmPrice: number): number | null {
  const dims = parseDimensions(labelAr);
  if (!dims) return null;
  const sqm = (dims.w * dims.h) / 10000;
  return Math.round((sqm * sqmPrice) / 100) * 100;
}

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export default function ProductDetail() {
  const { id, slug } = useParams<{ id?: string; slug?: string }>();
  const [, setLocation] = useLocation();
  const { lang, t, setLang } = useLanguage();
  const { addItem } = useCart();
  const { isWished, toggle: toggleWishlist } = useWishlist();
  const { user } = useAuth();
  const utm = getUtmParams();

  // Wall calculator state
  const [calcWidth, setCalcWidth] = useState("");
  const [calcHeight, setCalcHeight] = useState("");
  const [calcResult, setCalcResult] = useState<{ sqm: number; cost: number } | null>(null);

  // Restock alert state
  const [restockOpen, setRestockOpen] = useState(false);
  const [restockForm, setRestockForm] = useState({ email: "", phone: "" });
  const createRestockAlert = trpc.restockAlerts.create.useMutation({
    onSuccess: () => {
      toast.success(lang === "ar" ? "تم حفظ طلبك — سنخطرك فور توفر هذا المنتج" : "Saved — we will notify you when this product is back");
      setRestockOpen(false);
      setRestockForm({ email: "", phone: "" });
    },
    onError: (err) => toast.error(err.message),
  });
  const [orderOpen, setOrderOpen] = useState(false);
  const [selectedImage, setSelectedImage] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [selectedSize, setSelectedSize] = useState("");
  const [selectedColor, setSelectedColor] = useState("");
  const [sizeErrorHighlight, setSizeErrorHighlight] = useState(false);
  const [colorErrorHighlight, setColorErrorHighlight] = useState(false);
  const sizeSectionRef = useRef<HTMLDivElement>(null);
  const colorSectionRef = useRef<HTMLDivElement>(null);
  const [directPaymentMethod, setDirectPaymentMethod] = useState<"cod" | "instapay" | "wallet">("cod");
  const [directQuantity, setDirectQuantity] = useState(1);
  const [orderForm, setOrderForm] = useState({
    customerName: "",
    customerPhone: "",
    customerEmail: "",
    customerAddress: "",
    message: "",
  });
  const [emailError, setEmailError] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [referralCodeInput, setReferralCodeInput] = useState("");
  const [couponState, setCouponState] = useState<{
    valid: boolean | null;
    discount: number;
    message: string;
    checking: boolean;
  }>({ valid: null, discount: 0, message: "", checking: false });

  // Auto-fill customer info if logged in — customers only. An admin
  // (manager) browsing the store must NOT have their own name/phone
  // pre-filled into a customer order form.
  useEffect(() => {
    if (user && user.role !== "admin") {
      setOrderForm((prev) => ({
        customerName: prev.customerName || user.name || "",
        customerPhone: prev.customerPhone || user.phone || "",
        customerEmail: prev.customerEmail || user.email || "",
        customerAddress: prev.customerAddress || user.address || "",
        message: prev.message,
      }));
    }
  }, [user]);

  // Track pageview on mount

  const trackPageview = trpc.pageviews.track.useMutation();
  useEffect(() => {
    let sessionId = sessionStorage.getItem("_sessionId");
    if (!sessionId) {
      sessionId = crypto.randomUUID();
      sessionStorage.setItem("_sessionId", sessionId);
    }
    trackPageview.mutate({
      sessionId,
      path: slug ? `/products/${slug}` : `/product/${id}`,
      referrer: document.referrer || undefined,
      userAgent: navigator.userAgent,
      ...utm,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, slug]);

  // Product resolution: /products/:slug (canonical) or legacy /product/:id.
  const slugQuery = trpc.products.bySlug.useQuery(
    { slug: slug! },
    { enabled: !!slug }
  );
  const idQuery = trpc.products.byId.useQuery(
    { id: Number(id) },
    { enabled: !!id }
  );
  const product = slug ? slugQuery.data : idQuery.data;
  const isLoading = slug ? slugQuery.isLoading : idQuery.isLoading;
  const pagePath = product ? productUrl(product) : slug ? `/products/${slug}` : `/product/${id}`;

  // Legacy /product/:id visited in the browser -> replace with the slug URL.
  // (The server answers /product/:id with a 301 before rendering; this is
  // only for client-side navigations that reach the old route.)
  useEffect(() => {
    if (id && product) {
      const target = productUrl(product);
      if (target !== `/product/${id}`) setLocation(target, { replace: true });
    }
  }, [id, product, setLocation]);

  const sqmSetting = trpc.settings.get.useQuery(undefined, {
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  const sqmPrice = sqmSetting.data?.sqmPrice ?? SQM_PRICE_EGP;

  // Wish state and related products (depend on `product`)
  const wished = !!product && isWished(product.id);
  const relatedQuery = trpc.products.active.useQuery(undefined, {
    enabled: !!product?.category,
    staleTime: 300_000,
    refetchOnWindowFocus: false,
  });
  const related = (relatedQuery.data ?? []).filter((p) => p.category === product?.category && String(p.id) !== String(product?.id)).slice(0, 4);

  const reviewStatsQuery = trpc.reviews.forProduct.useQuery(
    { productId: product?.id ?? 0 },
    { enabled: !!product?.id, staleTime: 300_000, refetchOnWindowFocus: false },
  );
  const avgRating = reviewStatsQuery.data?.stats?.average;
  const reviewCount = reviewStatsQuery.data?.stats?.count;

  const createOrder = trpc.orders.create.useMutation({
    onSuccess: () => {
      toast.success(t("orderSuccess"));
      setOrderOpen(false);
      setEmailError("");
      setDirectQuantity(1);
      setDirectPaymentMethod("cod");
      setOrderForm({ customerName: "", customerPhone: "", customerEmail: "", customerAddress: "", message: "" });
    },
    onError: (err) => {
      const realMessage = err?.message || "";
      if (!realMessage || realMessage.includes("Unexpected error") || realMessage.toLowerCase().includes("internal")) {
        toast.error(t("orderFailed"));
      } else {
        toast.error(realMessage);
      }
    },
  });

  const images = parseProductImages(product?.images);
  const sizes = splitOptions(product?.sizes);
  const colors = splitOptions((product as any)?.colors);
  const sizeOptions = parseSizeOptions(product?.sizeOptions);
  const colorOptions = parseColorOptions(product?.colorOptions);
  const specs = useMemo(() => {
    try {
      if (product?.specifications) return JSON.parse(product.specifications) as Record<string, string>;
    } catch { /* ignore invalid JSON */ }
    return null;
  }, [product?.specifications]);
  const isPerMeter = product?.pricingType === "per_meter";
  const pricePerMeterValue = product?.pricePerMeter ? parseFloat(product.pricePerMeter) : 0;
  const currency = lang === "ar" ? "ج.م" : "EGP";

  const priceValue = product?.price ? parseFloat(product.price) : 0;
  const originalPriceNum = (product as any)?.originalPrice ? parseFloat((product as any).originalPrice) : 0;
  const hasDiscount = originalPriceNum > priceValue && priceValue > 0;
  const discountPercent = hasDiscount ? Math.round(((originalPriceNum - priceValue) / originalPriceNum) * 100) : 0;
  const discountSavings = hasDiscount ? Math.round(originalPriceNum - priceValue) : 0;
  const couponDiscount = couponState.valid ? couponState.discount : 0;

  // Dynamic price: size option price overrides base price when selected.
  const sizePriceValue = useMemo(() => {
    if (!sizeOptions.length || !selectedSize) return priceValue;
    const opt = findSizeOption(sizeOptions, selectedSize);
    if (!opt) return priceValue;
    return parseFloat(opt.price);
  }, [sizeOptions, selectedSize, priceValue]);

  const rawShippingCost = (product as any)?.shippingCost;
  const isFreeShipping = Boolean((product as any)?.isFreeShipping || rawShippingCost === "0" || !rawShippingCost);
  const shippingAmount = (product as any)?.isFreeShipping ? 0 : (parseFloat(String(rawShippingCost || "0")) || 0);

  const activeTotal = isPerMeter ? pricePerMeterValue : sizePriceValue;
  const finalTotal = useMemo(() => Math.max(0, activeTotal - couponDiscount), [activeTotal, couponDiscount]);
  const directOrderTotal = useMemo(() => Math.max(0, (finalTotal * directQuantity) + shippingAmount), [finalTotal, directQuantity, shippingAmount]);

  // Arabic category name for the badge + the breadcrumb (from the same
  // categories query the header uses — cached, no extra request).
  const { data: categories } = trpc.categories.active.useQuery();
  const category = categories?.find((c) => c.slug === product?.category);
  const productJsonLd = product
    ? productPageJsonLd(product, {
        categoryName: category?.nameAr,
        categorySlug: category?.slug,
        reviewStats: reviewStatsQuery.data?.stats,
      })
    : null;

  UpdateHead({
    title: product ? `${product.nameAr} | النور هوم` : (lang === "ar" ? "تفاصيل المنتج | النور هوم" : "Product | Elnour Home"),
    description: product ? productMetaDescription(product) : "",
    path: pagePath,
    jsonLd: productJsonLd,
  });

  const couponReason = lang === "ar"
    ? { invalid: "كوبون غير صالح",
        invalidCode: "رمز الكوبون غير صحيح",
        inactive: "هذا الكوبون متوقف عن العمل",
        notStarted: "هذا الكوبون لم يبدأ بعد",
        expired: "انتهت صلاحية هذا الكوبون",
        exhausted: "تم استنفاد استخدامات هذا الكوبون" }
    : { invalid: "Invalid coupon",
        invalidCode: "Coupon code not recognized",
        inactive: "This coupon is disabled",
        notStarted: "This coupon has not started yet",
        expired: "This coupon has expired",
        exhausted: "This coupon's uses have been exhausted" };

  const validateCoupon = trpc.coupons.validate.useMutation({
    onSuccess: (data) => {
      const reason = data.valid ? (lang === "ar" ? "الكوبون صحيح" : "Coupon applied") : (couponReason[data.reason as keyof typeof couponReason] || couponReason.invalid);
      setCouponState({ valid: data.valid, discount: data.discount, message: reason, checking: false });
      if (!data.valid) toast.error(reason);
      else toast.success(lang === "ar" ? `${reason} — خصم ${data.discount} ${currency}` : `${reason} — ${data.discount} ${currency} off`);
    },
    onError: (err) => {
      setCouponState({ valid: false, discount: 0, message: err.message, checking: false });
      toast.error(err.message);
    },
  });

  useEffect(() => {
    setSelectedImage(0);
    setSizeErrorHighlight(false);
    setColorErrorHighlight(false);
    if (product) {
      const opts = parseSizeOptions(product.sizeOptions);
      const sz = splitOptions(product.sizes);
      // Auto-select only if there's strictly 1 option; otherwise require user choice
      if (opts.length === 1) {
        setSelectedSize(opts[0].labelAr);
      } else if (opts.length === 0 && sz.length === 1) {
        setSelectedSize(sz[0]);
      } else {
        setSelectedSize("");
      }

      const copts = parseColorOptions(product.colorOptions);
      const clr = splitOptions((product as any)?.colors);
      if (copts.length === 1) {
        setSelectedColor(copts[0].labelAr);
      } else if (copts.length === 0 && clr.length === 1) {
        setSelectedColor(clr[0]);
      } else {
        setSelectedColor("");
      }
    } else {
      setSelectedSize("");
      setSelectedColor("");
    }
  }, [id, product]);

  const validateVariantSelection = (): boolean => {
    const hasSizes = sizeOptions.length > 0 || sizes.length > 0;
    const hasColors = colorOptions.length > 0 || colors.length > 0;

    if (hasSizes && !selectedSize) {
      setSizeErrorHighlight(true);
      sizeSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      toast.error(lang === "ar" ? "يرجى اختيار المقاس المطلوب أولاً لمتابعة الطلب" : "Please select a size first to proceed");
      return false;
    }
    if (hasColors && !selectedColor) {
      setColorErrorHighlight(true);
      colorSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      toast.error(lang === "ar" ? "يرجى اختيار لون الاستيل المطلوب أولاً لمتابعة الطلب" : "Please select a steel colour first to proceed");
      return false;
    }
    return true;
  };

  const handleOrder = (e: React.FormEvent) => {
    e.preventDefault();
    const customerEmail = orderForm.customerEmail.trim();
    if (!isValidEmail(customerEmail)) {
      setEmailError(lang === "ar" ? "يرجى إدخال بريد إلكتروني صحيح لتلقي تحديثات الطلب." : "Please enter a valid email address for order updates.");
      return;
    }
    setEmailError("");

    const normalizedPhone = normalizeEgyptianPhone(orderForm.customerPhone);
    if (!normalizedPhone) {
      toast.error(lang === "ar" ? "يرجى إدخال رقم هاتف مصري صحيح يبدأ بـ 01" : "Please enter a valid Egyptian phone number starting with 01");
      return;
    }

    if (!orderForm.customerAddress.trim()) {
      toast.error(lang === "ar" ? "يرجى إدخال عنوان التوصيل" : "Please enter the delivery address");
      return;
    }

    if (!validateVariantSelection()) {
      return;
    }

    const paymentLabel = directPaymentMethod === "instapay"
      ? (lang === "ar" ? "إنستاباي (01121748885)" : "InstaPay (01121748885)")
      : directPaymentMethod === "wallet"
      ? (lang === "ar" ? "محفظة إلكترونية (01121748885)" : "E-Wallet (01121748885)")
      : (lang === "ar" ? "كاش عند الاستلام" : "Cash on Delivery");

    const orderQty = Math.max(1, directQuantity);
    const qtyNote = orderQty > 1 ? (lang === "ar" ? `الكمية: ${orderQty}` : `Quantity: ${orderQty}`) : "";
    const calcOrderTotal = isPerMeter ? undefined : directOrderTotal;

    createOrder.mutate({
      customerName: orderForm.customerName.trim(),
      customerPhone: normalizedPhone,
      customerEmail,
      customerAddress: orderForm.customerAddress.trim(),
      shippingCost: shippingAmount,
      message: [
        orderForm.message.trim(),
        `${lang === "ar" ? "طريقة الدفع" : "Payment Method"}: ${paymentLabel}`,
        qtyNote,
        shippingAmount > 0
          ? `${lang === "ar" ? "الشحن" : "Shipping"}: ${formatPrice(shippingAmount)} ${currency}`
          : (lang === "ar" ? "الشحن: مجاني" : "Shipping: Free"),
        isPerMeter ? `تسعير بالمتر: ${formatPrice(pricePerMeterValue)} ${currency}/م` : "",
      ].filter(Boolean).join(" | ").trim() || undefined,
      productId: product?.id,
      productName: product?.nameAr,
      productPrice: isPerMeter ? undefined : (sizePriceValue || undefined),
      selectedSize: selectedSize || undefined,
      selectedColor: selectedColor || undefined,
      couponCode: couponState.valid ? couponCode.trim().toUpperCase() : undefined,
      referralCode: referralCodeInput.trim().toUpperCase() || undefined,
      orderValue: calcOrderTotal,
      orderSource: "web",
      ...utm,
      referrer: document.referrer || undefined,
      userAgent: navigator.userAgent,
    });
  };

  const handleWhatsApp = () => {
    if (!validateVariantSelection()) return;
    const phone = `20${BOOKING_PHONE.slice(1)}`;
    const shippingText = isFreeShipping
      ? (lang === "ar" ? "الشحن: مجاني 🚚" : "Shipping: Free 🚚")
      : (lang === "ar" ? `قيمة الشحن: ${formatPrice(shippingAmount)} ج.م` : `Shipping: ${formatPrice(shippingAmount)} EGP`);
    const totalPriceText = isPerMeter
      ? (lang === "ar" ? `السعر: ${formatPrice(pricePerMeterValue)} ج.م للمتر` : `Price: ${formatPrice(pricePerMeterValue)} EGP per meter`)
      : (lang === "ar" ? `الإجمالي شامل الشحن: ${formatPrice(sizePriceValue + shippingAmount)} ج.م` : `Total including shipping: ${formatPrice(sizePriceValue + shippingAmount)} EGP`);

    const text = lang === "ar"
      ? `مرحباً، أرغب في حجز / طلب المنتج التالي عبر واتساب:\n${product?.nameAr}\n${selectedSize ? `المقاس: ${selectedSize}\n` : ""}${selectedColor ? `اللون: ${selectedColor}\n` : ""}${shippingText}\n${totalPriceText}`
      : `Hello, I would like to book / order this product via WhatsApp:\n${product?.name}\n${selectedSize ? `Size: ${selectedSize}\n` : ""}${selectedColor ? `Colour: ${selectedColor}\n` : ""}${shippingText}\n${totalPriceText}`;
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, "_blank");
  };

  if (isLoading) {
    return (
      <PublicLayout><div className="flex min-h-[55vh] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div></PublicLayout>
    );
  }

  if (!product) {
    return (
      <PublicLayout><div className="flex min-h-[55vh] flex-col items-center justify-center gap-4"><p className="text-xl text-muted-foreground">{lang === "ar" ? "المنتج غير موجود" : "Product not found"}</p><Link href="/products"><Button variant="outline">{t("backHome")}</Button></Link></div></PublicLayout>
    );
  }

  const displayName = lang === "ar" ? product.nameAr : product.name;

  const benefits = [
    { icon: ShieldCheck, ar: "استيل مطلي بدهان إلكتروستاتيك", en: "Electrostatic-coated steel", noteAr: "ضمان ضد الصدأ والتآكل", noteEn: "Rust & wear protection" },
    { icon: Gem, ar: "جودة تنفيذ يدوية فاخرة", en: "Handcrafted luxury quality", noteAr: "تشطيب دقيق على مستوى A-Class", noteEn: "A-class refined finishing" },
    { icon: Paintbrush, ar: "مقاسات وألوان متعددة", en: "Multiple sizes & colours", noteAr: "اختيار يناسب مساحتك وذوقك", noteEn: "Fits your space & taste" },
    { icon: Truck, ar: "شحن وتوصيل آمن", en: "Safe delivery & tracking", noteAr: "متابعة حالة الطلب لحظة بلحظة", noteEn: "Real-time order tracking" },
  ];

  const needsSelection = (sizeOptions.length && !selectedSize) || (colorOptions.length && !selectedColor);
  const primaryCtaDisabled = Boolean(isPerMeter || needsSelection);

  return (
    <PublicLayout>
      <div className="container py-8">
        <Breadcrumb className="mb-5">
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink href="/">{lang === "ar" ? "الرئيسية" : "Home"}</BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator>{lang === "ar" ? <ChevronLeft className="rotate-180" /> : <ChevronLeft />}</BreadcrumbSeparator>
            <BreadcrumbItem>
              <BreadcrumbLink href="/products">{lang === "ar" ? "المنتجات" : "Products"}</BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator>{lang === "ar" ? <ChevronLeft className="rotate-180" /> : <ChevronLeft />}</BreadcrumbSeparator>
            <BreadcrumbItem>
              <BreadcrumbPage>{displayName}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Images */}
          <div className="space-y-4">
            {/* Main Image with Zoom */}
            <div
              className="aspect-square rounded-2xl overflow-hidden bg-muted relative cursor-zoom-in group"
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const x = ((e.clientX - rect.left) / rect.width) * 100;
                const y = ((e.clientY - rect.top) / rect.height) * 100;
                const img = e.currentTarget.querySelector("img");
                if (img) {
                  img.style.transformOrigin = `${x}% ${y}%`;
                  img.style.transform = "scale(2.5)";
                }
              }}
              onMouseLeave={(e) => {
                const img = e.currentTarget.querySelector("img");
                if (img) {
                  img.style.transform = "scale(1)";
                }
              }}
              onClick={() => images.length > 0 && setLightboxOpen(true)}
            >
              {images.length > 0 ? (
                <>
                  <img
                    src={images[selectedImage]}
                    alt={product.nameAr}
                    className="w-full h-full object-cover transition-transform duration-200 ease-out"
                    draggable={false}
                  />
                  {/* Zoom hint */}
                  <div className="absolute top-3 left-3 bg-black/50 backdrop-blur-sm text-white text-xs px-2.5 py-1.5 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none flex items-center gap-1.5">
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/><path d="M11 8v6"/><path d="M8 11h6"/></svg>
                    {lang === "ar" ? "حرّك الماوس للتكبير" : "Hover to zoom"}
                  </div>
                </>
              ) : (
                <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                  <Star className="h-16 w-16 opacity-30" />
                </div>
              )}
            </div>

            {/* Lightbox (fullscreen image viewer) */}
            {lightboxOpen && images.length > 0 && (
              <div
                className="fixed inset-0 z-[9999] bg-black/95 flex items-center justify-center"
                onClick={() => setLightboxOpen(false)}
              >
                <button
                  className="absolute top-4 right-4 z-10 p-2 bg-white/10 hover:bg-white/20 rounded-full text-white transition-colors"
                  onClick={() => setLightboxOpen(false)}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
                </button>
                {/* Prev/Next arrows */}
                {images.length > 1 && (
                  <>
                    <button
                      className="absolute left-4 top-1/2 -translate-y-1/2 p-3 bg-white/10 hover:bg-white/20 rounded-full text-white transition-colors"
                      onClick={(e) => { e.stopPropagation(); setSelectedImage((selectedImage - 1 + images.length) % images.length); }}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m15 18-6-6 6-6"/></svg>
                    </button>
                    <button
                      className="absolute right-4 top-1/2 -translate-y-1/2 p-3 bg-white/10 hover:bg-white/20 rounded-full text-white transition-colors"
                      onClick={(e) => { e.stopPropagation(); setSelectedImage((selectedImage + 1) % images.length); }}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m9 18 6-6-6-6"/></svg>
                    </button>
                  </>
                )}
                <img
                  src={images[selectedImage]}
                  alt={product.nameAr}
                  className="max-w-[90vw] max-h-[90vh] object-contain select-none"
                  onClick={(e) => e.stopPropagation()}
                  draggable={false}
                  style={{ touchAction: "pinch-zoom" }}
                />
                {/* Image counter */}
                <div className="absolute bottom-6 left-1/2 -translate-x-1/2 bg-black/50 backdrop-blur-sm text-white text-sm px-4 py-2 rounded-full">
                  {selectedImage + 1} / {images.length}
                </div>
              </div>
            )}

            {images.length > 1 && (
              <div>
                <p className="mb-2 text-sm font-semibold text-muted-foreground">{lang === "ar" ? "صور وزوايا المنتج" : "Product views & details"}</p>
                <div className="flex gap-2 overflow-x-auto pb-2">
                {images.map((img, i) => (
                  <button
                    key={i}
                    onClick={() => setSelectedImage(i)}
                    className={`flex-shrink-0 w-20 h-20 rounded-lg overflow-hidden border-2 transition-all ${
                      i === selectedImage ? "border-amber-500 ring-2 ring-amber-200" : "border-transparent opacity-60 hover:opacity-100"
                    }`}
                  >
                    <img src={img} alt={`${product.nameAr} — ${lang === "ar" ? `صورة ${i + 1}` : `view ${i + 1}`}`} className="w-full h-full object-cover" />
                  </button>
                ))}
                </div>
              </div>
            )}
          </div>

          {/* Details */}
          <div className="space-y-5">
            <div>
              <div className="flex items-center gap-2 mb-2 flex-wrap">
                <Badge variant="secondary" className="bg-amber-50 text-[#8b6821] border border-amber-200">{category?.nameAr || product.category}</Badge>
                {product.featured ? <Badge className="bg-[#24211d] text-[#e3c97d]">مميز</Badge> : null}
                {hasDiscount && !isPerMeter ? (
                  <Badge className="bg-red-600 text-white font-bold hover:bg-red-700">
                    {lang === "ar" ? `خصم ${discountPercent}%` : `${discountPercent}% OFF`}
                  </Badge>
                ) : null}
              </div>
              <h1 className="text-2xl sm:text-3xl font-black text-[#24211d] leading-tight mb-2">{displayName}</h1>
              {lang === "en" && product.nameAr && (
                <p className="text-sm text-muted-foreground">{product.nameAr}</p>
              )}
            </div>

            {/* Price Box */}
            <div className="p-3.5 rounded-2xl bg-gradient-to-r from-[#faf8f5] to-[#f4efe4] border border-[#e3dbc9]">
              <div className="flex items-baseline justify-between flex-wrap gap-2">
                <div>
                  {hasDiscount && !isPerMeter ? (
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-sm sm:text-base text-[#8a806f] line-through font-semibold">
                        {formatPrice(originalPriceNum)} {currency}
                      </span>
                      <span className="text-xs font-black bg-red-600 text-white px-2.5 py-0.5 rounded-full shadow-sm">
                        {lang === "ar" ? `وفر ${formatPrice(discountSavings)} ${currency} (${discountPercent}%-)` : `Save ${formatPrice(discountSavings)} ${currency} (-${discountPercent}%)`}
                      </span>
                    </div>
                  ) : null}
                  <div className="text-2xl sm:text-3xl font-black text-[#96702a]">
                    <span>{isPerMeter ? (
                      <>{formatPrice(pricePerMeterValue)} <span className="text-base text-muted-foreground">{lang === "ar" ? "ج.م / متر" : "EGP / meter"}</span>{priceValue ? <span className="ms-2 text-sm font-medium text-muted-foreground">({lang === "ar" ? "يبدأ من" : "from"} {formatPrice(priceValue)} {currency})</span> : null}</>
                    ) : sizeOptions.length && selectedSize ? (
                      <>{formatPrice(sizePriceValue)} <span className="text-base font-bold text-[#514c42]">{currency}</span></>
                    ) : (
                      <>{product.price} <span className="text-base font-bold text-[#514c42]">{currency}</span></>
                    )}</span>
                  </div>
                </div>
                {isFreeShipping ? (
                  <span className="text-xs font-black text-emerald-800 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-300 inline-flex items-center gap-1.5 shadow-sm">
                    <Truck className="h-3.5 w-3.5 text-emerald-600" />
                    {lang === "ar" ? "🚚 شحن مجاني" : "🚚 Free Shipping"}
                  </span>
                ) : (
                  <span className="text-xs font-bold text-amber-900 bg-amber-50 px-3 py-1 rounded-full border border-amber-300 inline-flex items-center gap-1.5 shadow-sm">
                    <Truck className="h-3.5 w-3.5 text-[#ad842f]" />
                    {lang === "ar" ? `مصاريف الشحن: ${formatPrice(shippingAmount)} ${currency}` : `Shipping: ${formatPrice(shippingAmount)} ${currency}`}
                  </span>
                )}
              </div>
              {(() => {
                const sqm = selectedSize ? computedSquareMeterPrice(selectedSize, sqmPrice) : null;
                if (sqm === null) return null;
                return (
                  <p className="mt-1.5 text-xs font-medium text-[#8a806f]" dir="auto">
                    {lang === "ar"
                      ? `≈ ${(sqm / sqmPrice).toFixed(2)} م² × ${formatPrice(sqmPrice)} ج/م² = ${formatPrice(sqm)} ${currency}`
                      : `≈ ${(sqm / sqmPrice).toFixed(2)} m² × ${formatPrice(sqmPrice)} EGP/m² = ${formatPrice(sqm)} ${currency}`}
                  </p>
                );
              })()}
            </div>

            {product.description && (
              <p className="text-sm text-muted-foreground leading-relaxed">{cleanProductDescription(product.description)}</p>
            )}

            {/* 1. Size Options (3 Sizes) */}
            {sizeOptions.length > 0 ? (
              <div
                ref={sizeSectionRef}
                className={`space-y-2.5 rounded-2xl border p-3.5 transition-all duration-300 ${
                  sizeErrorHighlight
                    ? "border-amber-500 bg-amber-50/60 ring-2 ring-amber-400/80 shadow-md animate-pulse"
                    : "border-[#e3dbc9] bg-[#fcfbf7]"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Ruler className="h-4 w-4 text-[#ad842f]" />
                    <h3 className="font-bold text-sm text-[#24211d]">{lang === "ar" ? "اختر المقاس المطلوب *" : "Choose Size *"}</h3>
                  </div>
                  <span className="text-[11px] font-bold text-[#8a806f] bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                    {lang === "ar" ? `${sizeOptions.length} مقاسات` : `${sizeOptions.length} sizes`}
                  </span>
                </div>
                {sizeErrorHighlight && (
                  <p className="text-xs font-bold text-amber-800 bg-amber-100/80 p-2 rounded-lg border border-amber-300 flex items-center gap-1.5">
                    ⚠️ {lang === "ar" ? "يرجى تحديد المقاس المناسب أولاً لمتابعة الطلب" : "Please select a size first"}
                  </p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {sizeOptions.map((opt) => {
                    const label = lang === "ar" ? opt.labelAr : opt.labelEn;
                    const isSelected = selectedSize === opt.labelAr;
                    const optPrice = parseFloat(opt.price) || priceValue;
                    return (
                      <button
                        type="button"
                        key={opt.labelAr}
                        onClick={() => {
                          setSelectedSize(opt.labelAr);
                          setSizeErrorHighlight(false);
                        }}
                        aria-pressed={isSelected}
                        className={`flex flex-col items-center justify-center p-2.5 rounded-xl border text-center transition-all ${
                          isSelected
                            ? "border-[#ad842f] bg-[#24211d] text-white shadow-sm ring-1 ring-[#ad842f]"
                            : "border-[#d9d1c0] bg-white text-[#3d382f] hover:border-[#ad842f] hover:bg-[#faf8f5]"
                        }`}
                      >
                        <span className="text-xs font-bold leading-snug flex items-center gap-1">
                          {isSelected ? <Check className="h-3 w-3 text-[#e3c97d] shrink-0" /> : null}
                          {label}
                        </span>
                        <span className={`text-xs font-black mt-1 ${isSelected ? "text-[#e3c97d]" : "text-[#ad842f]"}`}>
                          {formatPrice(optPrice)} {currency}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : sizes.length > 0 ? (
              <div
                ref={sizeSectionRef}
                className={`space-y-2.5 rounded-2xl border p-3.5 transition-all duration-300 ${
                  sizeErrorHighlight
                    ? "border-amber-500 bg-amber-50/60 ring-2 ring-amber-400/80 shadow-md animate-pulse"
                    : "border-[#e3dbc9] bg-[#fcfbf7]"
                }`}
              >
                <div className="flex items-center gap-2">
                  <Ruler className="h-4 w-4 text-[#ad842f]" />
                  <h3 className="font-bold text-sm text-[#24211d]">{lang === "ar" ? "اختر المقاس *" : "Choose Size *"}</h3>
                </div>
                {sizeErrorHighlight && (
                  <p className="text-xs font-bold text-amber-800 bg-amber-100/80 p-2 rounded-lg border border-amber-300 flex items-center gap-1.5">
                    ⚠️ {lang === "ar" ? "يرجى تحديد المقاس المناسب أولاً لمتابعة الطلب" : "Please select a size first"}
                  </p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {sizes.map((size) => (
                    <button
                      type="button"
                      key={size}
                      onClick={() => {
                        setSelectedSize(size);
                        setSizeErrorHighlight(false);
                      }}
                      aria-pressed={selectedSize === size}
                      className={`flex min-h-11 flex-col items-center justify-center p-2 rounded-xl border text-center transition ${
                        selectedSize === size
                          ? "border-[#ad842f] bg-[#24211d] text-white shadow-sm"
                          : "border-[#d9d1c0] bg-white text-[#3d382f] hover:border-[#ad842f]"
                      }`}
                    >
                      <span className="text-xs font-bold">{size}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {/* 2. Color Options (3 Colors including Silver) */}
            {(colorOptions.length > 0 || colors.length > 0) && (
              <div
                ref={colorSectionRef}
                className={`space-y-2.5 rounded-2xl border p-3.5 transition-all duration-300 ${
                  colorErrorHighlight
                    ? "border-amber-500 bg-amber-50/60 ring-2 ring-amber-400/80 shadow-md animate-pulse"
                    : "border-[#e3dbc9] bg-[#fcfbf7]"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Palette className="h-4 w-4 text-[#ad842f]" />
                    <h3 className="font-bold text-sm text-[#24211d]">{lang === "ar" ? "اختر لون الاستيل *" : "Choose Steel Colour *"}</h3>
                  </div>
                  {selectedColor && (
                    <span className="text-[11px] font-bold text-[#ad842f]">
                      {lang === "ar" ? `المحدد: ${selectedColor}` : `Selected: ${selectedColor}`}
                    </span>
                  )}
                </div>
                {colorErrorHighlight && (
                  <p className="text-xs font-bold text-amber-800 bg-amber-100/80 p-2 rounded-lg border border-amber-300 flex items-center gap-1.5">
                    ⚠️ {lang === "ar" ? "يرجى تحديد لون الاستيل أولاً لمتابعة الطلب" : "Please select a steel colour first"}
                  </p>
                )}
                <div className="grid grid-cols-3 gap-2">
                  {colorOptions.length > 0 ? (
                    colorOptions.map((opt) => {
                      const label = lang === "ar" ? opt.labelAr : opt.labelEn;
                      const isSelected = selectedColor === opt.labelAr;
                      return (
                        <button
                          type="button"
                          key={opt.labelAr}
                          onClick={() => {
                            setSelectedColor(opt.labelAr);
                            setColorErrorHighlight(false);
                          }}
                          aria-pressed={isSelected}
                          className={`flex items-center justify-center gap-1.5 p-2 rounded-xl border text-xs font-bold transition-all ${
                            isSelected
                              ? "border-[#ad842f] bg-[#24211d] text-white shadow-sm ring-1 ring-[#ad842f]"
                              : "border-[#d9d1c0] bg-white text-[#3d382f] hover:border-[#ad842f] hover:bg-[#faf8f5]"
                          }`}
                        >
                          <span
                            className="h-3.5 w-3.5 rounded-full border border-black/20 shrink-0 shadow-inner"
                            style={{ backgroundColor: opt.hex }}
                          />
                          <span className="truncate">{label}</span>
                          {isSelected ? <Check className="h-3 w-3 text-[#e3c97d] shrink-0" /> : null}
                        </button>
                      );
                    })
                  ) : (
                    colors.map((color) => {
                      const isSelected = selectedColor === color;
                      return (
                        <button
                          type="button"
                          key={color}
                          onClick={() => {
                            setSelectedColor(color);
                            setColorErrorHighlight(false);
                          }}
                          aria-pressed={isSelected}
                          className={`flex items-center justify-center gap-1.5 p-2 rounded-xl border text-xs font-bold transition ${
                            isSelected
                              ? "border-[#ad842f] bg-[#24211d] text-white shadow-sm"
                              : "border-[#d9d1c0] bg-white text-[#3d382f] hover:border-[#ad842f]"
                          }`}
                        >
                          <span
                            className="h-3.5 w-3.5 rounded-full border border-black/20 shrink-0"
                            style={{ backgroundColor: colorSwatch(color) }}
                          />
                          <span>{color}</span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* 3. Primary CTAs & Action Buttons */}
            <div className="space-y-2 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <Button
                  size="lg"
                  variant="outline"
                  className="h-12 border-2 border-[#ad842f] text-[#8b6821] hover:bg-[#fdf9ee] font-bold text-xs sm:text-sm"
                  disabled={isPerMeter}
                  onClick={() => {
                    if (!validateVariantSelection()) {
                      return;
                    }
                    addItem({
                      productId: product.id,
                      selectedSize: selectedSize || undefined,
                      selectedColor: selectedColor || undefined,
                      quantity: 1,
                      unitPrice: sizePriceValue,
                    });
                    toast.success(lang === "ar" ? `تمت إضافة «${displayName}» إلى السلة` : `“${displayName}” added to your cart`);
                  }}
                >
                  <ShoppingCart className="ms-0 me-1.5 h-4 w-4" />
                  {lang === "ar" ? "أضف إلى السلة" : "Add to Cart"}
                </Button>
                <Button
                  size="lg"
                  className="h-12 bg-[#25d366] hover:bg-[#20bd5a] text-white font-bold text-xs sm:text-sm shadow-md"
                  onClick={handleWhatsApp}
                >
                  <MessageCircle className="ms-0 me-1.5 h-4 w-4" />
                  {lang === "ar" ? "حجز واتساب" : "WhatsApp"}
                </Button>
                <Dialog open={orderOpen} onOpenChange={setOrderOpen}>
                  <Button
                    size="lg"
                    className="h-12 font-black text-xs sm:text-sm bg-gradient-to-r from-[#ad842f] to-[#c9a24a] hover:from-[#96702a] hover:to-[#b5913f] text-white shadow-md"
                    onClick={() => {
                      if (validateVariantSelection()) {
                        setOrderOpen(true);
                      }
                    }}
                  >
                    <ArrowRight className="ms-0 me-1.5 h-4 w-4" />
                    {lang === "ar" ? "اطلب الآن" : "Order Now"}
                  </Button>
                  <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto overscroll-contain sm:max-h-[85vh]">
                    <DialogHeader className="border-b pb-3 text-start">
                      <DialogTitle className="text-lg font-bold flex items-center gap-2">
                        <span>🛒</span> {lang === "ar" ? "طلب مباشر وسريع" : "Quick Direct Order"}
                      </DialogTitle>
                      <p className="text-xs text-muted-foreground mt-1">
                        {lang === "ar"
                          ? "أدخل بياناتك وسيتم تأكيد الطلب معك قبل الشحن والتسليم — معاينة وفحص قبل الدفع."
                          : "Fill your details; our team will confirm before shipping — inspect before paying."}
                      </p>
                    </DialogHeader>
                    <form onSubmit={handleOrder} className="space-y-4 pt-1">
                      {/* Product Summary Card with Variant & Quantity */}
                      <div className="bg-[#faf8f5] border border-[#e8dfcf] rounded-xl p-3 space-y-2.5">
                        <div className="flex items-center gap-3">
                          {images[0] && (
                            <img
                              src={images[0]}
                              alt={displayName}
                              className="w-14 h-14 rounded-lg object-cover border border-[#e3dbc9] shrink-0 bg-white"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold text-[#24211d] truncate">{displayName}</p>
                            <div className="flex flex-wrap items-center gap-2 mt-1">
                              {selectedSize && (
                                <span className="inline-flex items-center gap-1 text-xs bg-white border border-[#e3dbc9] px-2 py-0.5 rounded-md text-[#514c42]">
                                  <Ruler className="w-3 h-3 text-[#ad842f]" /> {selectedSize}
                                </span>
                              )}
                              {selectedColor && (
                                <span className="inline-flex items-center gap-1 text-xs bg-white border border-[#e3dbc9] px-2 py-0.5 rounded-md text-[#514c42]">
                                  <span className="w-2.5 h-2.5 rounded-full border shrink-0" style={{ backgroundColor: colorSwatch(selectedColor) }} />
                                  {selectedColor}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Quantity and Breakdown */}
                        <div className="space-y-2 pt-2 border-t border-[#e8dfcf]/70">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-muted-foreground font-medium">{lang === "ar" ? "الكمية:" : "Qty:"}</span>
                              <div className="inline-flex items-center border border-[#d5af58]/40 rounded-lg bg-white shadow-sm">
                                <button
                                  type="button"
                                  onClick={() => setDirectQuantity((q) => Math.max(1, q - 1))}
                                  className="px-2.5 py-1 text-[#514c42] hover:text-black transition disabled:opacity-30"
                                  disabled={directQuantity <= 1}
                                  aria-label="Decrease quantity"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <span className="px-2.5 py-0.5 text-xs font-bold text-[#24211d] min-w-[24px] text-center">
                                  {directQuantity}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setDirectQuantity((q) => q + 1)}
                                  className="px-2.5 py-1 text-[#514c42] hover:text-black transition"
                                  aria-label="Increase quantity"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                            </div>

                            <div className="text-end">
                              {isPerMeter ? (
                                <span className="text-xs text-amber-600 font-bold">
                                  {formatPrice(pricePerMeterValue)} {currency} / م
                                </span>
                              ) : (
                                <span className="text-xs text-[#514c42] font-semibold">
                                  {formatPrice(finalTotal)} {currency} {directQuantity > 1 ? `× ${directQuantity}` : ""}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Shipping and Final Total line items */}
                          {!isPerMeter && (
                            <div className="pt-2 border-t border-dashed border-[#e8dfcf] space-y-1 text-xs">
                              {couponState.valid && couponDiscount > 0 && (
                                <div className="flex items-center justify-between text-emerald-600 font-semibold">
                                  <span>{lang === "ar" ? "خصم الكوبون:" : "Coupon Discount:"}</span>
                                  <span>-{formatPrice(couponDiscount * directQuantity)} {currency}</span>
                                </div>
                              )}
                              <div className="flex items-center justify-between text-[#514c42]">
                                <span className="flex items-center gap-1">
                                  <Truck className="w-3 h-3 text-[#ad842f]" />
                                  {lang === "ar" ? "مصاريف الشحن والتوصيل:" : "Shipping & Delivery:"}
                                </span>
                                {isFreeShipping || shippingAmount === 0 ? (
                                  <span className="font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                                    {lang === "ar" ? "🚚 شحن مجاني" : "🚚 Free Shipping"}
                                  </span>
                                ) : (
                                  <span className="font-bold text-[#24211d]">
                                    {formatPrice(shippingAmount)} {currency}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center justify-between pt-1.5 border-t border-[#e8dfcf] font-black text-sm text-[#24211d]">
                                <span>{lang === "ar" ? "الإجمالي المستحق عند الاستلام:" : "Total upon delivery:"}</span>
                                <span className="text-base text-[#ad842f]">
                                  {formatPrice(directOrderTotal)} {currency}
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Coupon code — the state, the validate mutation and the
                          discount line all existed, but the input field and the
                          validate call were missing, so a coupon could never be
                          applied from a product page. */}
                      <div className="rounded-xl border border-border/70 bg-card p-3">
                        <div className="flex items-center justify-between">
                          <Label htmlFor="pd-coupon" className="text-xs font-semibold">
                            <Tag className="me-1 inline h-3.5 w-3.5" />
                            {lang === "ar" ? "كوبون الخصم" : "Coupon code"}
                          </Label>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={!couponCode.trim() || validateCoupon.isPending}
                            onClick={() => {
                              setCouponState((s) => ({ ...s, checking: true }));
                              validateCoupon.mutate({ code: couponCode.trim().toUpperCase(), orderValue: directOrderTotal });
                            }}
                          >
                            {validateCoupon.isPending && <Loader2 className="me-1 h-3.5 w-3.5 animate-spin" />}
                            {lang === "ar" ? "تطبيق" : "Apply"}
                          </Button>
                        </div>
                        <Input
                          id="pd-coupon"
                          className="mt-2"
                          dir="ltr"
                          placeholder={lang === "ar" ? "أدخل كود الكوبون" : "Enter coupon code"}
                          value={couponCode}
                          onChange={(e) => {
                            setCouponCode(e.target.value);
                            if (couponState.valid !== null) setCouponState({ valid: null, discount: 0, message: "", checking: false });
                          }}
                        />
                        {couponState.message && (
                          <p className={`mt-2 text-xs ${couponState.valid ? "text-green-600" : "text-destructive"}`}>
                            {couponState.message}
                          </p>
                        )}
                      </div>

                      {/* Customer Contact Details */}
                      <div className="space-y-3">
                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold">{t("customerName")} *</Label>
                          <Input
                            value={orderForm.customerName}
                            onChange={(e) => setOrderForm({ ...orderForm, customerName: e.target.value })}
                            required
                            placeholder={lang === "ar" ? "اكتب اسمك ثلاثي" : "Enter your full name"}
                          />
                        </div>

                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold">{t("customerPhone")} (مصر) *</Label>
                          <Input
                            value={orderForm.customerPhone}
                            onChange={(e) => setOrderForm({ ...orderForm, customerPhone: e.target.value })}
                            required
                            placeholder="01xxxxxxxxx"
                            type="tel"
                          />
                          <p className="text-[11px] text-muted-foreground">
                            {lang === "ar" ? "يرجى كتابة رقم هاتف مصري متاح عليه واتساب لتأكيد الشحن." : "Egyptian mobile number reachable via WhatsApp for confirmation."}
                          </p>
                        </div>

                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold">{lang === "ar" ? "البريد الإلكتروني لتحديثات الطلب" : "Email for order updates"} *</Label>
                          <Input
                            value={orderForm.customerEmail}
                            onChange={(e) => {
                              setOrderForm({ ...orderForm, customerEmail: e.target.value });
                              if (emailError) setEmailError("");
                            }}
                            onInvalid={(event) => {
                              event.preventDefault();
                              setEmailError(lang === "ar" ? "يرجى إدخال بريد إلكتروني صحيح لتلقي تحديثات الطلب." : "Please enter a valid email address for order updates.");
                            }}
                            required
                            type="email"
                            autoComplete="email"
                            placeholder="name@example.com"
                            aria-invalid={Boolean(emailError)}
                            aria-describedby="customer-email-help"
                            className={emailError ? "border-destructive focus-visible:ring-destructive" : undefined}
                          />
                          <p id="customer-email-help" role={emailError ? "alert" : undefined} className={`text-[11px] ${emailError ? "font-medium text-destructive" : "text-muted-foreground"}`}>
                            {emailError || (lang === "ar" ? "سنرسل إشعار تأكيد وتتبع الشحنة إلى هذا البريد." : "We'll send order tracking & invoice to this email.")}
                          </p>
                        </div>

                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold">{t("customerAddress")} *</Label>
                          <Input
                            value={orderForm.customerAddress}
                            onChange={(e) => setOrderForm({ ...orderForm, customerAddress: e.target.value })}
                            required
                            placeholder={lang === "ar" ? "المحافظة - المدينة - الشارع - رقم العقار" : "Governorate - City - Street - Building No."}
                          />
                        </div>

                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold">{t("orderMessage")} ({lang === "ar" ? "اختياري" : "optional"})</Label>
                          <Textarea
                            value={orderForm.message}
                            onChange={(e) => setOrderForm({ ...orderForm, message: e.target.value })}
                            placeholder={lang === "ar" ? "أي ملاحظات خاصة بالتوصيل أو التوقيت المناسب" : "Any extra delivery notes or preferred time"}
                            rows={2}
                          />
                        </div>
                      </div>

                      {/* Payment Methods */}
                      <div className="space-y-2 pt-1 border-t">
                        <Label className="text-xs font-bold text-[#24211d]">{lang === "ar" ? "طريقة الدفع المفضلة" : "Preferred Payment Method"}</Label>
                        <div className="grid gap-2">
                          <label className={`flex items-center gap-3 p-2.5 rounded-xl border-2 cursor-pointer transition-all text-xs sm:text-sm ${directPaymentMethod === "cod" ? "border-[#d5af58] bg-[#faf8f5]" : "border-border/50 hover:border-border"}`}>
                            <input type="radio" name="directPayment" value="cod" checked={directPaymentMethod === "cod"} onChange={() => setDirectPaymentMethod("cod")} className="accent-[#d5af58]" />
                            <span className="text-lg">💵</span>
                            <div className="flex-1 min-w-0">
                              <p className="font-semibold text-[#24211d]">{lang === "ar" ? "كاش عند الاستلام" : "Cash on Delivery"}</p>
                              <p className="text-[11px] text-muted-foreground">{lang === "ar" ? "ادفع نقدًا للمندوب عند استلام المنتج ومعاينته" : "Pay cash upon delivery after inspection"}</p>
                            </div>
                          </label>

                          <label className={`flex items-center gap-3 p-2.5 rounded-xl border-2 cursor-pointer transition-all text-xs sm:text-sm ${directPaymentMethod === "instapay" ? "border-[#d5af58] bg-[#faf8f5]" : "border-border/50 hover:border-border"}`}>
                            <input type="radio" name="directPayment" value="instapay" checked={directPaymentMethod === "instapay"} onChange={() => setDirectPaymentMethod("instapay")} className="accent-[#d5af58]" />
                            <span className="text-lg">🏦</span>
                            <div className="flex-1 min-w-0">
                              <p className="font-semibold text-[#24211d]">{lang === "ar" ? "إنستاباي (InstaPay)" : "InstaPay"}</p>
                              <p className="text-[11px] text-muted-foreground">{lang === "ar" ? "تحويل لحظي على رقم: 01121748885" : "Instant transfer to: 01121748885"}</p>
                            </div>
                          </label>

                          <label className={`flex items-center gap-3 p-2.5 rounded-xl border-2 cursor-pointer transition-all text-xs sm:text-sm ${directPaymentMethod === "wallet" ? "border-[#d5af58] bg-[#faf8f5]" : "border-border/50 hover:border-border"}`}>
                            <input type="radio" name="directPayment" value="wallet" checked={directPaymentMethod === "wallet"} onChange={() => setDirectPaymentMethod("wallet")} className="accent-[#d5af58]" />
                            <span className="text-lg">📱</span>
                            <div className="flex-1 min-w-0">
                              <p className="font-semibold text-[#24211d]">{lang === "ar" ? "محفظة إلكترونية (فودافون كاش / أورانج / اتصالات / وي كاش)" : "E-Wallet (Vodafone/Orange/Etisalat/We)"}</p>
                              <p className="text-[11px] text-muted-foreground">{lang === "ar" ? "تحويل محفظة على رقم: 01121748885" : "Wallet transfer to: 01121748885"}</p>
                            </div>
                          </label>
                        </div>

                        {(directPaymentMethod === "instapay" || directPaymentMethod === "wallet") && (
                          <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-200/80 text-xs space-y-1">
                            <p className="font-bold text-[#8b6821] flex items-center gap-1.5">
                              <span>📌</span> {lang === "ar" ? "تعليمات التحويل والتأكيد:" : "Transfer Instructions:"}
                            </p>
                            <p className="text-[#6b5a2e] leading-relaxed">
                              {lang === "ar"
                                ? `1. حوّل المبلغ الإجمالي (${formatPrice(directOrderTotal)} ${currency}) على رقم 01121748885\n2. أرسل صورة إيصال التحويل على واتساب نفس الرقم\n3. سيتم تأكيد طلبك والبدء في التجهيز فور التحقق.`
                                : `1. Transfer total amount (${formatPrice(directOrderTotal)} ${currency}) to 01121748885\n2. Send receipt screenshot via WhatsApp to the same number\n3. Order confirmed immediately after verification.`}
                            </p>
                          </div>
                        )}
                      </div>

                      {/* Guarantees & Peace of Mind */}
                      <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-[#faf8f5] border border-[#e8dfcf] text-center text-[11px]">
                        <div className="flex flex-col items-center gap-1">
                          <RotateCcw className="w-4 h-4 text-[#ad842f]" />
                          <span className="font-bold text-[#24211d]">{lang === "ar" ? "إرجاع 14 يوم" : "14-Day Returns"}</span>
                          <span className="text-[10px] text-muted-foreground">{lang === "ar" ? "استبدال واسترجاع" : "Easy exchange"}</span>
                        </div>
                        <div className="flex flex-col items-center gap-1 border-x border-[#e8dfcf]">
                          <Truck className="w-4 h-4 text-[#ad842f]" />
                          <span className="font-bold text-[#24211d]">{lang === "ar" ? "معاينة قبل الدفع" : "Inspect First"}</span>
                          <span className="text-[10px] text-muted-foreground">{lang === "ar" ? "افحص قبل الاستلام" : "Check before paying"}</span>
                        </div>
                        <div className="flex flex-col items-center gap-1">
                          <ShieldCheck className="w-4 h-4 text-[#ad842f]" />
                          <span className="font-bold text-[#24211d]">{lang === "ar" ? "استيل 304 أصلي" : "304 Steel"}</span>
                          <span className="text-[10px] text-muted-foreground">{lang === "ar" ? "ضمان مقاومة الصدأ" : "Rust-resistant"}</span>
                        </div>
                      </div>

                      {/* Action buttons */}
                      <div className="space-y-2 pt-1">
                        <Button
                          type="submit"
                          className="w-full h-12 text-sm font-black bg-gradient-to-r from-[#ad842f] to-[#c9a24a] hover:from-[#96702a] hover:to-[#b5913f] text-white shadow-md transition"
                          disabled={createOrder.isPending}
                        >
                          {createOrder.isPending ? (
                            <>
                              <Loader2 className="ms-0 me-2 h-4 w-4 animate-spin" />
                              {lang === "ar" ? "جاري تسجيل الطلب..." : "Placing Order..."}
                            </>
                          ) : (
                            lang === "ar"
                              ? `تأكيد الطلب الآن (${formatPrice(directOrderTotal)} ${currency})`
                              : `Confirm Order Now (${formatPrice(directOrderTotal)} ${currency})`
                          )}
                        </Button>

                        <p className="text-center text-[11px] text-muted-foreground leading-tight">
                          {lang === "ar"
                            ? "بتأكيد الطلب أنت توافق على تواصل فريقنا معك لتأكيد التفاصيل وموعد التوصيل. لا يتم دفع أي مبالغ إجبارية حتى تأكيد الطلب."
                            : "By placing this order, you agree our team will contact you to confirm details and delivery schedule. No mandatory payment upfront."}
                        </p>

                        <button
                          type="button"
                          onClick={() => {
                            setOrderOpen(false);
                            handleWhatsApp();
                          }}
                          className="w-full flex items-center justify-center gap-2 py-2.5 text-xs font-bold text-[#25d366] hover:bg-emerald-50 rounded-xl border border-emerald-200 transition"
                        >
                          <MessageCircle className="w-4 h-4" />
                          {lang === "ar" ? "أو اطلب عبر واتساب مباشرة بنقرة واحدة" : "Or order directly via WhatsApp"}
                        </button>
                      </div>
                    </form>
                  </DialogContent>
                </Dialog>
              </div>

              {/* Wishlist toggle */}
              <button
                type="button"
                onClick={() => {
                  toggleWishlist(product.id);
                  toast.success(!wished ? (lang === "ar" ? `تمت إضافة «${displayName}» إلى المفضلة` : `“${displayName}” added to your wishlist`) : (lang === "ar" ? "تمت إزالته من المفضلة" : "Removed from wishlist"));
                }}
                aria-pressed={wished}
                className={`inline-flex w-full items-center justify-center gap-2 rounded-xl border py-2 text-xs font-bold transition hover:scale-[1.005] ${wished ? "border-red-200 bg-red-50 text-red-600" : "border-[#e3dbc9] bg-white text-[#8a806f] hover:border-red-300 hover:text-red-500"}`}
              >
                <Heart className={`h-3.5 w-3.5 ${wished ? "fill-current" : ""}`} />
                {wished ? (lang === "ar" ? "في المفضلة — اضغط للإزالة" : "In wishlist — click to remove") : (lang === "ar" ? "أضف إلى المفضلة" : "Add to wishlist")}
              </button>
            </div>

            {/* 4. Specifications */}
            {specs && Object.entries(specs).filter(([, value]) => String(value).trim()).length > 0 && (
              <div className="rounded-2xl border border-[#e3dbc9] bg-[#fcfbf7] p-3.5">
                <h3 className="font-bold text-xs text-[#24211d] mb-2 flex items-center gap-2">
                  <ListChecks className="h-3.5 w-3.5 text-[#ad842f]" />
                  {lang === "ar" ? "المواصفات التفصيلية" : "Detailed Specifications"}
                </h3>
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  {Object.entries(specs).map(([key, value]) => {
                    if (!String(value).trim()) return null;
                    const label = key === "material" ? (lang === "ar" ? "المادة" : "Material")
                      : key === "dimensions" ? (lang === "ar" ? "الأبعاد" : "Dimensions")
                      : key === "finish" ? (lang === "ar" ? "التشطيب" : "Finish")
                      : (lang === "ar" ? "العناية" : "Care");
                    return (
                      <div key={key} className="p-2 rounded-lg bg-white border border-[#eae4d5]">
                        <dt className="text-[10px] text-muted-foreground font-semibold">{label}</dt>
                        <dd className="font-bold text-[#24211d] truncate mt-0.5">{String(value)}</dd>
                      </div>
                    );
                  })}
                </dl>
              </div>
            )}

            {/* 6. Why Elnour — trust strip */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              {benefits.map((b) => {
                const Icon = b.icon;
                return (
                  <div key={b.en} className="flex items-start gap-2 rounded-xl border border-[#e3dbc9] bg-[#fdfcfa] p-2.5">
                    <Icon className="h-4 w-4 flex-shrink-0 text-[#ad842f] mt-0.5" />
                    <div>
                      <p className="text-xs font-bold text-[#24211d] leading-snug">{lang === "ar" ? b.ar : b.en}</p>
                      <p className="text-[10px] text-[#8a806f] leading-snug mt-0.5">{lang === "ar" ? b.noteAr : b.noteEn}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* 7. Restock alert dialog trigger */}
            <Dialog open={restockOpen} onOpenChange={setRestockOpen}>
              <DialogTrigger asChild>
                <button
                  type="button"
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#e3dbc9] bg-white py-2 text-xs font-bold text-[#8a806f] transition hover:border-[#ad842f] hover:text-[#8b6821]"
                >
                  <BellRing className="h-3.5 w-3.5" />
                  {lang === "ar" ? "نبهني عند توفر مقاسات أو ألوان أخرى" : "Notify me when other sizes or colours are in stock"}
                </button>
              </DialogTrigger>
              <DialogContent className="max-w-md">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2 text-base">
                    <BellRing className="h-4 w-4 text-[#ad842f]" />
                    {lang === "ar" ? "إشعار التوفر" : "Restock Notification"}
                  </DialogTitle>
                </DialogHeader>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!product) return;
                    if (!restockForm.email.trim() && !restockForm.phone.trim()) {
                      toast.error(lang === "ar" ? "يرجى إدخال البريد الإلكتروني أو رقم الهاتف" : "Please enter your email or phone number");
                      return;
                    }
                    createRestockAlert.mutate({
                      productId: product.id,
                      size: selectedSize || (lang === "ar" ? "غير محدد" : "Not specified"),
                      email: restockForm.email.trim() || undefined,
                      phone: restockForm.phone.trim() || undefined,
                    });
                  }}
                  className="space-y-3"
                >
                  <p className="text-xs text-muted-foreground">{lang === "ar" ? `سيُخطرك فريقنا فور توفر مقاسات أو كميات جديدة من «${displayName}».` : `Our team will alert you as soon as “${displayName}” has new stock.`}</p>
                  <div className="space-y-1">
                    <Label className="text-xs">{lang === "ar" ? "رقم الهاتف (واتساب)" : "Phone (WhatsApp)"}</Label>
                    <Input
                      type="tel"
                      value={restockForm.phone}
                      onChange={(e) => setRestockForm({ ...restockForm, phone: e.target.value })}
                      placeholder="01xxxxxxxxx"
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">{lang === "ar" ? "البريد الإلكتروني (اختياري)" : "Email (Optional)"}</Label>
                    <Input
                      type="email"
                      value={restockForm.email}
                      onChange={(e) => setRestockForm({ ...restockForm, email: e.target.value })}
                      placeholder="name@example.com"
                      className="h-9 text-xs"
                    />
                  </div>
                  <Button type="submit" className="w-full h-10 bg-[#24211d] text-white hover:bg-[#ad842f] text-xs font-bold" disabled={createRestockAlert.isPending}>
                    {createRestockAlert.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BellRing className="h-3.5 w-3.5" />}
                    <span className="ms-1">{lang === "ar" ? "سجّلني في قائمة الانتظار" : "Join Waitlist"}</span>
                  </Button>
                </form>
              </DialogContent>
            </Dialog>

            {/* Support & Contact */}
            <div className="border-t pt-4 space-y-2 text-xs">
              <a href="tel:01118182424" className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
                <Phone className="h-4 w-4 text-[#ad842f]" />
                <span>{lang === "ar" ? "خدمة ما بعد البيع والدعم: 01118182424" : "After-Sales & Support: 01118182424"}</span>
              </a>
              <a href={`https://wa.me/20${BOOKING_PHONE.slice(1)}`} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-emerald-600 hover:text-emerald-700 font-bold transition-colors">
                <MessageCircle className="h-4 w-4 text-[#25d366]" />
                <span>{lang === "ar" ? "واتساب الحجز والطلبات: 01114323218" : "Booking WhatsApp: 01114323218"}</span>
              </a>
            </div>
          </div>
        </div>

        <div id="reviews" className="scroll-mt-24"><ReviewSection productId={product?.id ?? 0} title={lang === "ar" ? product.nameAr : product.name} /></div>

        {/* Product Recommendations */}
        {related.length > 0 && (
          <div className="mt-12">
            <div className="flex items-center gap-3 mb-6">
              <div className="h-8 w-1 rounded-full bg-gradient-to-b from-[#d5af58] to-[#96702a]" />
              <h2 className="text-2xl font-black text-[#24211d]">
                {lang === "ar" ? "منتجات قد تعجبك" : "You might also like"}
              </h2>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {related.map((p) => {
                const img = getPrimaryProductImage(p.images);
                const pName = lang === "ar" ? p.nameAr : p.name;
                const pPrice = Number(p.price) || 0;
                return (
                  <Link
                    key={p.id}
                    href={productUrl(p)}
                    className="group block rounded-2xl overflow-hidden border border-[#e5e0d4] bg-white hover:shadow-lg transition-all duration-300"
                  >
                    <div className="aspect-square overflow-hidden bg-muted">
                      {img ? (
                        <img
                          src={img}
                          alt={pName}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          loading="lazy"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                          <Star className="h-10 w-10 opacity-20" />
                        </div>
                      )}
                    </div>
                    <div className="p-3">
                      <p className="text-sm font-bold text-[#24211d] line-clamp-2 mb-1">{pName}</p>
                      <p className="text-sm font-black text-[#96702a]">
                        {formatPrice(pPrice)} <span className="text-xs font-medium text-muted-foreground">{lang === "ar" ? "ج.م" : "EGP"}</span>
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Mobile sticky order bar: single action for ad conversions */}
      <div className="fixed bottom-0 inset-x-0 z-40 bg-[#fcfbf7]/95 backdrop-blur border-t border-[#e3dbc9] px-4 py-3 lg:hidden">
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-[#24211d] truncate">
            {formatPrice(finalTotal)} <span className="text-[10px] text-muted-foreground font-medium">{currency}</span>
            {selectedSize ? <span className="block text-[10px] text-[#8a806f] truncate">{selectedSize}{selectedColor ? ` · ${selectedColor}` : ""}</span> : null}
          </span>
          {/* Same orderOpen state as the inline dialog above — the dialog markup lives only in the inline copy to avoid duplicate Radix dialogs */}
          <Button size="lg" disabled={primaryCtaDisabled} className="ms-auto h-11 px-6 font-bold bg-gradient-to-r from-[#ad842f] to-[#c9a24a] hover:from-[#96702a] hover:to-[#b5913f] text-white" onClick={() => setOrderOpen(true)}>
            {lang === "ar" ? "اطلب الآن" : "Order Now"}
          </Button>
        </div>
      </div>

      {/* Bottom spacer so the sticky bar doesn't cover footer content */}
      <div className="h-20 lg:hidden" />
    </PublicLayout>
  );
}
