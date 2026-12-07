"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Box,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CupSoda,
  LogIn,
  MessageCircle,
  Minus,
  Package,
  Plus,
  RotateCcw,
  ScrollText,
  Search,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Trash2,
  Utensils,
  X,
  ZoomIn,
} from "lucide-react";
import { createB2BOrderAction } from "@/app/business/actions";
import { BusinessDeliveryDateSelector } from "@/components/business/BusinessDeliveryDateSelector";
import { getCaracasTodayIso } from "@/lib/b2bFollowups";
import { stripGpsFromAddress } from "@/lib/geo";
import {
  BusinessWhatsappChannelButtons,
  type B2BWhatsappChannel,
} from "@/components/business/BusinessWhatsappChannels";
import {
  ProductImageLightbox,
  type ProductPreviewItem,
} from "@/components/business/ProductImageLightbox";
import { Badge } from "@/components/ui/Badge";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  B2B_BUSINESS_TYPE_SHORT_LABELS,
  B2B_PAYMENT_MODALITY_LABELS,
  isProductVisibleForBusinessType,
  normalizeB2BBusinessType,
  type B2BBusinessType,
  type B2BPaymentModality,
  type B2BPublicProduct,
} from "@/types/business";

const CART_STORAGE_KEY = "suscrito_b2b_cart_v1";

const CATEGORY_ORDER = [
  "Envases y contenedores",
  "Tinas, vasos y copas",
  "Bolsas",
  "Cubiertos, pitillos y complementos",
  "Servilletas, toallas y papel",
  "Empaque, envoltura y protección",
  "Cajas y presentación",
  "Limpieza",
] as const;

type CategoryIconComponent = React.ComponentType<{ className?: string }>;

const CATEGORY_ICON_MAP: Record<string, CategoryIconComponent> = {
  "Envases y contenedores": Box,
  "Tinas, vasos y copas": CupSoda,
  Bolsas: ShoppingBag,
  "Cubiertos, pitillos y complementos": Utensils,
  "Servilletas, toallas y papel": ScrollText,
  "Empaque, envoltura y protección": Shield,
  "Cajas y presentación": Package,
  Limpieza: Sparkles,
};

const MODALITY_DESCRIPTIONS: Record<B2BPaymentModality, string> = {
  CONTRA_ENTREGA: "Pagas al recibir tu mercancía.",
  CREDITO: "Despacho hoy y pagas por abonos o al plazo acordado.",
  INMEDIATO: "Pagas por adelantado al confirmar el pedido.",
};

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function QtyInput({
  value,
  ariaLabel,
  onCommit,
  compact = false,
}: {
  value: number;
  ariaLabel: string;
  onCommit: (nextQty: number) => void;
  compact?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  function commitValue(raw: string) {
    const trimmed = raw.trim();
    if (!trimmed) {
      setDraft(null);
      return;
    }
    const parsed = Number.parseInt(trimmed, 10);
    setDraft(null);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    onCommit(parsed === 0 ? 0 : Math.min(500, parsed));
  }

  return (
    <input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      aria-label={ariaLabel}
      value={draft ?? String(value)}
      onFocus={(e) => {
        setDraft(String(value));
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const digits = e.target.value.replace(/[^0-9]/g, "").slice(0, 3);
        setDraft(digits);
      }}
      onBlur={(e) => commitValue(e.currentTarget.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        } else if (e.key === "Escape") {
          setDraft(null);
          e.currentTarget.blur();
        }
      }}
      className={`price bg-transparent text-center text-xs font-extrabold text-ocean focus:outline-none focus:ring-1 focus:ring-mint dark:text-slate-100 ${
        compact ? "h-6 w-9 rounded" : "h-7 w-10 rounded-md"
      }`}
    />
  );
}

export interface InitialB2BClientData {
  businessName: string;
  contactName: string;
  phone: string;
  rif: string;
  address: string;
  defaultRequiresIva: boolean;
}

export interface B2BLastOrderSummary {
  id: string;
  orderNumber: number;
  createdAt: string;
  includesIva: boolean;
  paymentModality: B2BPaymentModality;
  items: Array<{
    productId: string;
    productName: string;
    presentation: string;
    qty: number;
  }>;
}

export interface B2BAutoRepeatOrder {
  id: string;
  orderNumber: number;
  includesIva: boolean;
  paymentModality: B2BPaymentModality;
  scheduledDeliveryDate?: string | null;
  deliveryAddress?: string | null;
  notes?: string | null;
  items: Array<{ productId: string; qty: number }>;
}

interface BusinessCatalogViewProps {
  supplierId: string;
  products: B2BPublicProduct[];
  ivaPct: number;
  whatsappChannels: B2BWhatsappChannel[];
  supplierName: string;
  isAuthenticated: boolean;
  clientBusinessType?: B2BBusinessType;
  pendingQuotesCount?: number;
  initialClientData?: InitialB2BClientData | null;
  lastOrder?: B2BLastOrderSummary | null;
  autoRepeatOrder?: B2BAutoRepeatOrder | null;
  editQuoteOrder?: B2BAutoRepeatOrder | null;
  catalogPricesById?: Record<string, number> | null;
  catalogRate?: { rateBs: number; shortLabel: string } | null;
}

interface SubmittedOrderConfirmation {
  orderId: string;
  orderNumber: number;
  includesIva: boolean;
  paymentModality: B2BPaymentModality;
  summaryLines: string[];
}

export function BusinessCatalogView({
  supplierId,
  products,
  ivaPct,
  whatsappChannels,
  supplierName,
  isAuthenticated,
  clientBusinessType = "general",
  pendingQuotesCount = 0,
  initialClientData,
  lastOrder,
  autoRepeatOrder,
  editQuoteOrder,
  catalogPricesById,
  catalogRate,
}: BusinessCatalogViewProps) {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("TODOS");
  const [showFullCatalog, setShowFullCatalog] = useState(false);
  const [includesIva, setIncludesIva] = useState<boolean>(
    Boolean(initialClientData?.defaultRequiresIva)
  );
  const [paymentModality, setPaymentModality] =
    useState<B2BPaymentModality>("CONTRA_ENTREGA");

  const [cart, setCart] = useState<Record<string, number>>({});
  const [cartHydrated, setCartHydrated] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [previewProduct, setPreviewProduct] =
    useState<ProductPreviewItem | null>(null);
  const [consultTarget, setConsultTarget] = useState<{
    productName: string;
    message: string;
  } | null>(null);

  const [businessName, setBusinessName] = useState(
    initialClientData?.businessName ?? ""
  );
  const [contactName, setContactName] = useState(
    initialClientData?.contactName ?? ""
  );
  const [phone, setPhone] = useState(initialClientData?.phone ?? "");
  const [rif, setRif] = useState(initialClientData?.rif ?? "");
  const [deliveryAddress, setDeliveryAddress] = useState(
    initialClientData?.address ?? ""
  );
  const [scheduledDeliveryDate, setScheduledDeliveryDate] = useState(() =>
    getCaracasTodayIso()
  );
  const [notes, setNotes] = useState("");
  const savedBusinessName = initialClientData?.businessName?.trim() ?? "";
  const savedPhone = initialClientData?.phone?.trim() ?? "";
  const savedAddress = initialClientData?.address?.trim() ?? "";
  const hasAnySavedClientInfo = Boolean(
    savedBusinessName ||
      savedPhone ||
      savedAddress ||
      initialClientData?.contactName?.trim() ||
      initialClientData?.rif?.trim()
  );

  const [editingClientDetails, setEditingClientDetails] = useState<boolean>(
    () => !hasAnySavedClientInfo
  );
  const hasCompleteClientProfile = Boolean(
    businessName.trim() && phone.trim() && deliveryAddress.trim()
  );

  useEffect(() => {
    if (!initialClientData || editingClientDetails) return;
    if (initialClientData.businessName) {
      setBusinessName(initialClientData.businessName);
    }
    if (initialClientData.contactName) {
      setContactName((prev) => prev || initialClientData.contactName);
    }
    if (initialClientData.phone) {
      setPhone((prev) => prev || initialClientData.phone);
    }
    if (initialClientData.rif) {
      setRif((prev) => prev || initialClientData.rif);
    }
    if (initialClientData.address) {
      setDeliveryAddress((prev) => prev || initialClientData.address);
    }
  }, [initialClientData, editingClientDetails]);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedOrder, setSubmittedOrder] =
    useState<SubmittedOrderConfirmation | null>(null);

  const productsById = useMemo(() => {
    const map = new Map<string, B2BPublicProduct>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const hydratedSourceRef = useRef<string | null>(null);

  useEffect(() => {
    const prefillOrder = editQuoteOrder ?? autoRepeatOrder;
    const hydrationKey = prefillOrder
      ? `${editQuoteOrder ? "edit" : "repeat"}:${prefillOrder.id}`
      : "local";

    if (hydratedSourceRef.current === hydrationKey) {
      return;
    }
    hydratedSourceRef.current = hydrationKey;

    if (prefillOrder && prefillOrder.items.length > 0) {
      const nextCart: Record<string, number> = {};
      for (const item of prefillOrder.items) {
        if (productsById.has(item.productId) && item.qty > 0) {
          nextCart[item.productId] = Math.min(500, Math.round(item.qty));
        }
      }
      if (Object.keys(nextCart).length > 0) {
        setCart(nextCart);
        setIncludesIva(prefillOrder.includesIva);
        setPaymentModality(prefillOrder.paymentModality);
        if (prefillOrder.scheduledDeliveryDate) {
          setScheduledDeliveryDate(prefillOrder.scheduledDeliveryDate);
        }
        if (prefillOrder.deliveryAddress) {
          setDeliveryAddress(prefillOrder.deliveryAddress);
        }
        if (prefillOrder.notes) {
          setNotes(prefillOrder.notes);
        }
        setSubmittedOrder(null);
        setCheckoutOpen(true);
        setCartHydrated(true);
        return;
      }
    }

    try {
      const raw = window.localStorage.getItem(CART_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        const restored: Record<string, number> = {};
        for (const [id, qty] of Object.entries(parsed)) {
          const num = Math.round(Number(qty));
          if (productsById.has(id) && Number.isFinite(num) && num > 0) {
            restored[id] = Math.min(500, num);
          }
        }
        setCart(restored);
      }
    } catch {
      // Ignore invalid localStorage payload
    }
    setCartHydrated(true);
  }, [autoRepeatOrder, editQuoteOrder, productsById]);

  useEffect(() => {
    if (!cartHydrated) return;
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage quota issues
    }
  }, [cart, cartHydrated]);

  const activeBusinessType = normalizeB2BBusinessType(clientBusinessType);

  const scopedProducts = useMemo(() => {
    if (activeBusinessType === "general" || showFullCatalog) {
      return products;
    }
    return products.filter((p) =>
      isProductVisibleForBusinessType(p, activeBusinessType)
    );
  }, [products, activeBusinessType, showFullCatalog]);

  const hiddenCount = products.length - scopedProducts.length;

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const product of scopedProducts) {
      counts.set(product.category, (counts.get(product.category) ?? 0) + 1);
    }

    const orderedCategories = [
      ...CATEGORY_ORDER.filter((cat) => counts.has(cat)),
      ...Array.from(counts.keys()).filter(
        (cat) => !(CATEGORY_ORDER as readonly string[]).includes(cat)
      ),
    ];

    return orderedCategories.map((category) => ({
      category,
      count: counts.get(category) ?? 0,
    }));
  }, [scopedProducts]);

  useEffect(() => {
    if (
      selectedCategory !== "TODOS" &&
      !categoryCounts.some((c) => c.category === selectedCategory)
    ) {
      setSelectedCategory("TODOS");
    }
  }, [categoryCounts, selectedCategory]);

  const categoryScrollRef = useRef<HTMLDivElement | null>(null);
  const [canScrollCategoriesLeft, setCanScrollCategoriesLeft] = useState(false);
  const [canScrollCategoriesRight, setCanScrollCategoriesRight] =
    useState(false);

  const updateCategoryScrollState = useCallback(() => {
    const el = categoryScrollRef.current;
    if (!el) return;
    setCanScrollCategoriesLeft(el.scrollLeft > 2);
    setCanScrollCategoriesRight(
      el.scrollLeft + el.clientWidth < el.scrollWidth - 2
    );
  }, []);

  useEffect(() => {
    const el = categoryScrollRef.current;
    if (!el) return;

    updateCategoryScrollState();

    const handleWheel = (event: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      if (Math.abs(event.deltaY) > Math.abs(event.deltaX) && event.deltaY !== 0) {
        event.preventDefault();
        el.scrollLeft += event.deltaY;
      }
    };

    el.addEventListener("wheel", handleWheel, { passive: false });

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => updateCategoryScrollState())
        : null;
    resizeObserver?.observe(el);

    return () => {
      el.removeEventListener("wheel", handleWheel);
      resizeObserver?.disconnect();
    };
  }, [categoryCounts, updateCategoryScrollState]);

  const scrollCategoriesBy = (direction: "left" | "right") => {
    const el = categoryScrollRef.current;
    if (!el) return;
    el.scrollBy({
      left: direction === "left" ? -240 : 240,
      behavior: "smooth",
    });
  };

  const filteredProducts = useMemo(() => {
    const query = normalizeText(searchQuery);

    return scopedProducts.filter((product) => {
      if (selectedCategory !== "TODOS" && product.category !== selectedCategory) {
        return false;
      }

      if (!query) return true;

      const haystack = normalizeText(
        [
          product.name,
          product.presentation,
          product.sku ?? "",
          product.category,
          product.description ?? "",
        ].join(" ")
      );

      return haystack.includes(query);
    });
  }, [scopedProducts, searchQuery, selectedCategory]);

  const cartLines = useMemo(() => {
    const lines: Array<{
      product: B2BPublicProduct;
      qty: number;
    }> = [];

    for (const [productId, qty] of Object.entries(cart)) {
      if (qty <= 0) continue;
      const product = productsById.get(productId);
      if (!product) continue;
      lines.push({ product, qty });
    }
    return lines;
  }, [cart, productsById]);

  const cartSummary = useMemo(() => {
    const totalUnits = cartLines.reduce((acc, l) => acc + l.qty, 0);
    return {
      itemsCount: cartLines.length,
      totalUnits,
    };
  }, [cartLines]);

  function setProductQty(productId: string, nextQty: number) {
    setSubmittedOrder(null);
    setSubmitError(null);
    setCart((prev) => {
      const clamped = Math.min(500, Math.max(0, Math.round(nextQty)));
      if (clamped <= 0) {
        const copy = { ...prev };
        delete copy[productId];
        return copy;
      }
      return { ...prev, [productId]: clamped };
    });
  }

  function handleClearCart() {
    setCart({});
    setSubmitError(null);
  }

  function handleRepeatLastOrder() {
    if (!lastOrder || lastOrder.items.length === 0) return;
    const nextCart: Record<string, number> = {};
    for (const item of lastOrder.items) {
      if (productsById.has(item.productId) && item.qty > 0) {
        nextCart[item.productId] = Math.min(500, Math.round(item.qty));
      }
    }
    if (Object.keys(nextCart).length === 0) return;

    setCart(nextCart);
    setIncludesIva(lastOrder.includesIva);
    setPaymentModality(lastOrder.paymentModality);
    setSubmittedOrder(null);
    setSubmitError(null);
    setCheckoutOpen(true);
  }

  function getSingleConsultMessage(product: B2BPublicProduct): string {
    const skuPart = product.sku ? `[${product.sku}] ` : "";
    return `Hola ${supplierName}, quiero consultar disponibilidad y precio de: ${skuPart}${product.name} (${product.presentation}).`;
  }

  function getGuestCartWhatsappMessage(): string | null {
    if (whatsappChannels.length === 0 || cartLines.length === 0) return null;
    const fiscalLabel = includesIva
      ? `Factura fiscal (+${ivaPct.toFixed(0)}% IVA)`
      : "Nota de entrega (sin IVA)";
    const modalityLabel = B2B_PAYMENT_MODALITY_LABELS[paymentModality];
    const itemsText = cartLines
      .map(
        (l) =>
          `• ${l.qty} × ${l.product.name} (${l.product.presentation})`
      )
      .join("\n");
    return [
      `Hola ${supplierName}, solicito presupuesto para el siguiente pedido:`,
      itemsText,
      "",
      `Documento: ${fiscalLabel}`,
      `Modalidad: ${modalityLabel}`,
      "Quedo atento a la confirmación de precios.",
    ].join("\n");
  }

  function getConfirmedOrderWhatsappMessage(
    order: SubmittedOrderConfirmation
  ): string | null {
    if (whatsappChannels.length === 0) return null;
    const fiscalLabel = order.includesIva
      ? `Factura fiscal (+${ivaPct.toFixed(0)}% IVA)`
      : "Nota de entrega (sin IVA)";
    return [
      `Hola ${supplierName}, acabo de enviar la Solicitud de Presupuesto #${order.orderNumber} en Suscrito Negocios.`,
      `Comercio: ${businessName || "Mi negocio"}`,
      ...order.summaryLines,
      `Documento: ${fiscalLabel}`,
      `Modalidad: ${B2B_PAYMENT_MODALITY_LABELS[order.paymentModality]}`,
      "Quedo atento a la confirmación de precios para aprobar el pedido.",
    ].join("\n");
  }

  async function handleConfirmOrder(e: React.FormEvent) {
    e.preventDefault();
    if (cartLines.length === 0 || submitting) return;

    setSubmitError(null);
    setSubmitting(true);

    const summaryLines = cartLines.map(
      (l) => `• ${l.qty} × ${l.product.name} (${l.product.presentation})`
    );

    const result = await createB2BOrderAction({
      supplierId,
      items: cartLines.map((l) => ({ productId: l.product.id, qty: l.qty })),
      includesIva,
      paymentModality,
      businessName,
      contactName,
      phone,
      rif,
      deliveryAddress,
      scheduledDeliveryDate,
      notes,
      replaceOrderId: editQuoteOrder?.id ?? null,
    });

    setSubmitting(false);

    if (!result.ok || !result.orderId || !result.orderNumber) {
      setSubmitError(
        result.error || "No se pudo enviar la solicitud de presupuesto."
      );
      return;
    }

    setSubmittedOrder({
      orderId: result.orderId,
      orderNumber: result.orderNumber,
      includesIva: result.includesIva ?? includesIva,
      paymentModality,
      summaryLines,
    });
    setCart({});
    setNotes("");
    try {
      window.localStorage.removeItem(CART_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    if (editQuoteOrder || autoRepeatOrder) {
      router.replace("/business");
    } else {
      router.refresh();
    }
  }

  const activeRepeatItemsCount =
    lastOrder?.items.filter((i) => productsById.has(i.productId)).length ?? 0;

  return (
    <section
      aria-label="Explorador y carrito de catálogo B2B"
      className={`space-y-4 ${cartSummary.itemsCount > 0 ? "pb-24" : ""}`}
    >
      {/* Banner de presupuestos listos para aprobar */}
      {pendingQuotesCount > 0 && (
        <Card
          padding="sm"
          className="border-mint/60 bg-mint/15 dark:border-mint/50 dark:bg-mint/15"
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-ocean dark:text-slate-100">
                Tienes {pendingQuotesCount}{" "}
                {pendingQuotesCount === 1
                  ? "presupuesto listo para aprobar"
                  : "presupuestos listos para aprobar"}
              </p>
              <p className="text-[11px] text-secondary">
                {supplierName} ya confirmó los precios. Revísalo y decide si aprobarlo.
              </p>
            </div>
            <Link
              href="/business/cuenta"
              className="touch-manipulation inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-mint px-3 text-xs font-bold text-ink shadow-sm transition-colors hover:bg-mint-hover"
            >
              Revisar presupuesto
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </Card>
      )}

      {/* Buscador + repetir último pedido + filtro por rubro */}
      <Card padding="sm" className="space-y-2.5">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-secondary"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar envase, tina, bolsa, caja, limpieza o SKU..."
              aria-label="Buscar producto en catálogo"
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-9 text-sm text-ocean placeholder:text-slate-400 focus:border-mint focus:bg-white focus:outline-none focus:ring-2 focus:ring-mint/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-900"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Limpiar búsqueda"
                className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-secondary hover:bg-slate-200/70 hover:text-ocean dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {lastOrder && activeRepeatItemsCount > 0 && (
            <button
              type="button"
              onClick={handleRepeatLastOrder}
              title={`Repetir pedido #${lastOrder.orderNumber} (${activeRepeatItemsCount} productos)`}
              className="touch-manipulation inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-mint px-3 text-xs font-bold text-ink shadow-sm transition-colors hover:bg-mint-hover"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Repetir #{lastOrder.orderNumber}</span>
            </button>
          )}
        </div>

        {activeBusinessType !== "general" &&
          (hiddenCount > 0 || showFullCatalog) && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2 text-[11px] dark:border-slate-800">
              <span className="text-secondary">
                {showFullCatalog
                  ? `Catálogo completo · ${products.length} productos`
                  : `Catálogo para ${B2B_BUSINESS_TYPE_SHORT_LABELS[activeBusinessType]} · ${scopedProducts.length} productos`}
              </span>
              <button
                type="button"
                onClick={() => setShowFullCatalog((prev) => !prev)}
                className="font-semibold text-ocean underline decoration-mint decoration-2 underline-offset-2 hover:opacity-80 dark:text-mint"
              >
                {showFullCatalog
                  ? `Solo ${B2B_BUSINESS_TYPE_SHORT_LABELS[activeBusinessType]}`
                  : `Ver catálogo completo (${products.length})`}
              </button>
            </div>
          )}
      </Card>

      {/* Pills horizontales de categorías */}
      <div className="relative">
        {canScrollCategoriesLeft && (
          <div className="pointer-events-none absolute inset-y-0 left-0 z-10 hidden items-center bg-gradient-to-r from-appbg via-appbg/90 to-transparent pr-4 pb-1 dark:from-[#090f1a] dark:via-[#090f1a]/90 md:flex">
            <button
              type="button"
              onClick={() => scrollCategoriesBy("left")}
              aria-label="Desplazar categorías a la izquierda"
              className="pointer-events-auto flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-ocean shadow-sm transition-colors hover:border-mint hover:bg-mint/15 dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100 dark:hover:border-mint"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          </div>
        )}

        <div
          ref={categoryScrollRef}
          onScroll={updateCategoryScrollState}
          role="tablist"
          aria-label="Categorías del catálogo"
          className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedCategory === "TODOS"}
            onClick={() => setSelectedCategory("TODOS")}
            className={`touch-manipulation shrink-0 rounded-full border px-3.5 py-1.5 text-xs transition-colors ${
              selectedCategory === "TODOS"
                ? "border-mint bg-mint font-bold text-ink shadow-sm"
                : "border-slate-200 bg-white font-medium text-secondary hover:border-slate-300 hover:text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            Todos ({scopedProducts.length})
          </button>

          {categoryCounts.map(({ category, count }) => {
            const isActive = selectedCategory === category;
            return (
              <button
                key={category}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setSelectedCategory(category)}
                className={`touch-manipulation shrink-0 rounded-full border px-3.5 py-1.5 text-xs transition-colors ${
                  isActive
                    ? "border-mint bg-mint font-bold text-ink shadow-sm"
                    : "border-slate-200 bg-white font-medium text-secondary hover:border-slate-300 hover:text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-white"
                }`}
              >
                {category} ({count})
              </button>
            );
          })}
        </div>

        {canScrollCategoriesRight && (
          <div className="pointer-events-none absolute inset-y-0 right-0 z-10 hidden items-center bg-gradient-to-l from-appbg via-appbg/90 to-transparent pl-4 pb-1 dark:from-[#090f1a] dark:via-[#090f1a]/90 md:flex">
            <button
              type="button"
              onClick={() => scrollCategoriesBy("right")}
              aria-label="Desplazar categorías a la derecha"
              className="pointer-events-auto flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-ocean shadow-sm transition-colors hover:border-mint hover:bg-mint/15 dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100 dark:hover:border-mint"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Listado de productos */}
      {filteredProducts.length === 0 ? (
        <Card padding="lg" className="space-y-3 text-center">
          <p className="text-sm font-bold text-ocean dark:text-slate-100">
            No encontramos productos con esos filtros
          </p>
          <p className="text-xs text-secondary">
            Prueba buscando por otra palabra clave (ej. &quot;pizza&quot;, &quot;cierreplus&quot;, &quot;galón&quot;) o vuelve a ver todas las categorías.
          </p>
          <div>
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setSelectedCategory("TODOS");
              }}
              className="inline-flex h-10 items-center justify-center rounded-xl bg-mint px-4 text-xs font-bold text-ink hover:bg-mint-hover"
            >
              Limpiar filtros
            </button>
          </div>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {filteredProducts.map((product) => {
            const Icon = CATEGORY_ICON_MAP[product.category] ?? Package;
            const qtyInCart = cart[product.id] ?? 0;

            return (
              <Card
                key={product.id}
                padding="sm"
                className={`flex flex-col justify-between gap-3 transition-colors ${
                  qtyInCart > 0
                    ? "border-mint ring-1 ring-mint/35 dark:border-mint/70"
                    : ""
                }`}
              >
                <div className="flex items-start gap-3">
                  {product.image_url ? (
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewProduct({
                          id: product.id,
                          name: product.name,
                          presentation: product.presentation,
                          category: product.category,
                          description: product.description,
                          image_url: product.image_url!,
                        })
                      }
                      aria-label={`Ver foto ampliada de ${product.name}`}
                      className="touch-manipulation group relative h-16 w-16 shrink-0 cursor-zoom-in overflow-hidden rounded-xl border border-slate-200/80 bg-white transition-transform active:scale-95 dark:border-slate-700"
                    >
                      <img
                        src={product.image_url}
                        alt={product.name}
                        loading="lazy"
                        className="h-full w-full object-contain p-0.5 transition-transform duration-200 group-hover:scale-105"
                      />
                      <span
                        aria-hidden="true"
                        className="absolute bottom-1 right-1 flex h-5 w-5 items-center justify-center rounded-md bg-slate-900/65 text-white shadow-sm backdrop-blur-[1px]"
                      >
                        <ZoomIn className="h-3 w-3" />
                      </span>
                    </button>
                  ) : (
                    <div
                      aria-hidden="true"
                      className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-slate-200/80 bg-slate-50 text-mint-hover dark:border-slate-700 dark:bg-slate-800/80 dark:text-mint"
                    >
                      <Icon className="h-7 w-7" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1">
                    <h3 className="text-sm font-bold leading-snug text-ocean dark:text-slate-100">
                      {product.name}
                    </h3>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="info">{product.presentation}</Badge>
                    </div>

                    {selectedCategory === "TODOS" && (
                      <p className="text-[11px] font-medium text-secondary">
                        {product.category}
                      </p>
                    )}

                    {product.description && (
                      <p className="text-[11px] leading-snug text-secondary">
                        {product.description}
                      </p>
                    )}

                    {catalogPricesById && catalogRate && catalogPricesById[product.id] > 0 && (
                      <p className="price text-xs font-extrabold text-ocean dark:text-mint">
                        ${catalogPricesById[product.id].toFixed(2)}{" "}
                        <span className="font-semibold text-secondary dark:text-slate-400">
                          · Bs.{" "}
                          {(catalogPricesById[product.id] * catalogRate.rateBs).toFixed(2)}{" "}
                          ({catalogRate.shortLabel})
                        </span>
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 border-t border-slate-200/70 pt-2.5 dark:border-slate-800">
                  <div className="flex items-center gap-1.5">
                    {whatsappChannels.length > 0 && qtyInCart === 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setConsultTarget({
                            productName: product.name,
                            message: getSingleConsultMessage(product),
                          })
                        }
                        title="Consultar por WhatsApp"
                        aria-label={`Consultar ${product.name} por WhatsApp`}
                        className="touch-manipulation inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-secondary transition-colors hover:border-mint/50 hover:text-ocean dark:border-slate-700 dark:hover:text-mint"
                      >
                        <MessageCircle className="h-4 w-4" />
                      </button>
                    )}

                    {qtyInCart === 0 ? (
                      <button
                        type="button"
                        onClick={() => setProductQty(product.id, 1)}
                        className="touch-manipulation inline-flex h-9 shrink-0 items-center gap-1 rounded-xl bg-mint px-3 text-xs font-bold text-ink shadow-sm transition-colors hover:bg-mint-hover"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Agregar
                      </button>
                    ) : (
                      <div className="inline-flex h-9 items-center rounded-xl border border-mint/60 bg-mint/15 px-1">
                        <button
                          type="button"
                          onClick={() => setProductQty(product.id, qtyInCart - 1)}
                          aria-label={`Quitar 1 ${product.name}`}
                          className="touch-manipulation flex h-7 w-7 items-center justify-center rounded-lg text-ocean hover:bg-mint/30 dark:text-slate-100"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <QtyInput
                          value={qtyInCart}
                          ariaLabel={`Cantidad de ${product.name}`}
                          onCommit={(nextQty) => setProductQty(product.id, nextQty)}
                        />
                        <button
                          type="button"
                          onClick={() => setProductQty(product.id, qtyInCart + 1)}
                          aria-label={`Sumar 1 ${product.name}`}
                          className="touch-manipulation flex h-7 w-7 items-center justify-center rounded-lg text-ocean hover:bg-mint/30 dark:text-slate-100"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Barra flotante del carrito */}
      {cartSummary.itemsCount > 0 && (
        <div className="fixed inset-x-0 bottom-[68px] z-30 px-4 sm:bottom-20">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 rounded-2xl border border-mint/50 bg-white/95 px-4 py-3 text-ocean shadow-xl backdrop-blur dark:border-mint/50 dark:bg-[#0A2540]/95 dark:text-white">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-mint-hover dark:text-mint">
                <ShoppingCart className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {cartSummary.totalUnits}{" "}
                  {cartSummary.totalUnits === 1 ? "bulto/und" : "bultos/und"} ·{" "}
                  {cartSummary.itemsCount}{" "}
                  {cartSummary.itemsCount === 1 ? "producto" : "productos"}
                </span>
              </div>
              <p className="mt-0.5 text-xs font-bold text-ocean dark:text-slate-100">
                Presupuesto por confirmar
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setSubmittedOrder(null);
                setCheckoutOpen(true);
              }}
              className="touch-manipulation inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-mint px-4 text-xs font-extrabold text-ink shadow-sm transition-colors hover:bg-mint-hover"
            >
              Revisar solicitud
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* BottomSheet de Solicitud de Presupuesto */}
      <BottomSheet
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        title={
          submittedOrder
            ? `Solicitud #${submittedOrder.orderNumber} enviada`
            : "Solicitar presupuesto"
        }
        subtitle={
          submittedOrder
            ? `${supplierName} confirmará los precios pronto`
            : `${supplierName} · Lista de productos sin precios`
        }
      >
        {submittedOrder ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center dark:border-emerald-800 dark:bg-emerald-950/40">
              <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-600" />
              <p className="mt-2 text-sm font-bold text-ocean dark:text-slate-100">
                ¡Solicitud #{submittedOrder.orderNumber} enviada a {supplierName}!
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-secondary">
                {supplierName} revisará tu lista y confirmará los precios. Cuando el presupuesto esté listo podrás revisarlo y decidir si aprobarlo en{" "}
                <strong className="text-ocean dark:text-slate-100">Mi Cuenta</strong>.
              </p>
            </div>

            <div className="space-y-2">
              <Link
                href="/business/cuenta"
                onClick={() => setCheckoutOpen(false)}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-mint px-4 text-sm font-bold text-ink transition-colors hover:bg-mint-hover"
              >
                Ir a Mi Cuenta
                <ArrowRight className="h-4 w-4" />
              </Link>

              {(() => {
                const confirmedMsg =
                  getConfirmedOrderWhatsappMessage(submittedOrder);
                if (!confirmedMsg) return null;
                return (
                  <div className="space-y-1.5 pt-1 text-left">
                    <p className="text-center text-[11px] font-semibold text-secondary">
                      Avisar por WhatsApp a {supplierName}
                    </p>
                    <BusinessWhatsappChannelButtons
                      channels={whatsappChannels}
                      message={confirmedMsg}
                    />
                  </div>
                );
              })()}
            </div>
          </div>
        ) : cartLines.length === 0 ? (
          <div className="space-y-3 py-4 text-center">
            <p className="text-sm text-secondary">Tu lista está vacía.</p>
            <Button variant="primary" onClick={() => setCheckoutOpen(false)}>
              Seguir viendo el catálogo
            </Button>
          </div>
        ) : (
          <div className="max-h-[74dvh] space-y-4 overflow-y-auto pr-0.5">
            {editQuoteOrder && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-300/80 bg-amber-50/80 px-3 py-2 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
                <span>
                  Editando cotización #{String(editQuoteOrder.orderNumber).padStart(3, "0")}. Al enviar, la anterior se descartará.
                </span>
                <Link
                  href="/business"
                  className="shrink-0 font-bold underline"
                >
                  Cancelar
                </Link>
              </div>
            )}

            {/* Lista de ítems */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wide text-secondary">
                  Productos ({cartSummary.itemsCount})
                </span>
                <button
                  type="button"
                  onClick={handleClearCart}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Vaciar
                </button>
              </div>

              <div className="divide-y divide-slate-200/70 rounded-xl border border-slate-200/80 bg-slate-50/70 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/50">
                {cartLines.map(({ product, qty }) => (
                  <div
                    key={product.id}
                    className="flex items-center justify-between gap-2 p-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold text-ocean dark:text-slate-100">
                        {product.name}
                      </p>
                      <p className="text-[11px] text-secondary">
                        {product.presentation}
                      </p>
                    </div>

                    <div className="inline-flex h-8 items-center rounded-lg border border-slate-200 bg-white px-0.5 dark:border-slate-700 dark:bg-slate-800">
                      <button
                        type="button"
                        onClick={() => setProductQty(product.id, qty - 1)}
                        aria-label={`Reducir ${product.name}`}
                        className="flex h-6 w-6 items-center justify-center rounded text-ocean dark:text-slate-100"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <QtyInput
                        compact
                        value={qty}
                        ariaLabel={`Cantidad de ${product.name} en carrito`}
                        onCommit={(nextQty) => setProductQty(product.id, nextQty)}
                      />
                      <button
                        type="button"
                        onClick={() => setProductQty(product.id, qty + 1)}
                        aria-label={`Aumentar ${product.name}`}
                        className="flex h-6 w-6 items-center justify-center rounded text-ocean dark:text-slate-100"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Selector de Documento Fiscal / IVA (sin precios) */}
            <div className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
              <div className="flex flex-wrap items-baseline justify-between gap-1">
                <p className="text-xs font-bold text-ocean dark:text-slate-100">
                  Documento fiscal / IVA
                </p>
                <span className="text-[11px] text-secondary">
                  Los precios se confirman al cotizar
                </span>
              </div>

              <div
                role="group"
                aria-label="Seleccionar IVA del pedido"
                className="grid grid-cols-2 gap-2"
              >
                <button
                  type="button"
                  aria-pressed={!includesIva}
                  onClick={() => setIncludesIva(false)}
                  className={`touch-manipulation rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                    !includesIva
                      ? "border-mint bg-mint font-bold text-ink"
                      : "border-slate-200 bg-white text-secondary hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  }`}
                >
                  Nota de entrega
                  <span className="block text-[10px] font-normal opacity-80">
                    Sin IVA
                  </span>
                </button>

                <button
                  type="button"
                  aria-pressed={includesIva}
                  onClick={() => setIncludesIva(true)}
                  className={`touch-manipulation rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                    includesIva
                      ? "border-mint bg-mint font-bold text-ink"
                      : "border-slate-200 bg-white text-secondary hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  }`}
                >
                  Factura fiscal
                  <span className="block text-[10px] font-normal opacity-80">
                    +{ivaPct.toFixed(0)}% IVA
                  </span>
                </button>
              </div>
            </div>

            {/* Selector Modalidad de Pago */}
            <div className="space-y-1.5">
              <p className="text-xs font-bold text-ocean dark:text-slate-100">
                Modalidad de pago
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  ["CONTRA_ENTREGA", "CREDITO", "INMEDIATO"] as B2BPaymentModality[]
                ).map((mod) => {
                  const active = paymentModality === mod;
                  return (
                    <button
                      key={mod}
                      type="button"
                      onClick={() => setPaymentModality(mod)}
                      className={`rounded-xl border px-2 py-2 text-center text-[11px] leading-tight transition-colors ${
                        active
                          ? "border-mint bg-mint font-bold text-ink"
                          : "border-slate-200 bg-white font-medium text-secondary dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                      }`}
                    >
                      {B2B_PAYMENT_MODALITY_LABELS[mod]}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-secondary">
                {MODALITY_DESCRIPTIONS[paymentModality]}
              </p>
            </div>

            {isAuthenticated ? (
              <form onSubmit={handleConfirmOrder} className="space-y-2.5">
                {!editingClientDetails && hasAnySavedClientInfo ? (
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900/50">
                      <div className="min-w-0 space-y-0.5 text-xs">
                        <p className="truncate font-bold text-ocean dark:text-slate-100">
                          Entregar a: {businessName || "Tu comercio"}
                          {phone.trim() && (
                            <span className="font-medium text-secondary">
                              {" "}
                              · {phone.trim()}
                            </span>
                          )}
                        </p>
                        <p className="truncate text-[11px] text-secondary">
                          {deliveryAddress.trim()
                            ? stripGpsFromAddress(deliveryAddress)
                            : "Falta dirección de entrega"}
                          {rif.trim() ? ` · RIF ${rif.trim()}` : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setEditingClientDetails(true)}
                        className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                      >
                        Editar
                      </button>
                    </div>

                    {(!savedBusinessName || !savedPhone || !savedAddress) && (
                      <div className="space-y-2 rounded-xl border border-amber-200/80 bg-amber-50/50 p-2.5 dark:border-amber-800/60 dark:bg-amber-950/20">
                        <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                          Solo falta completar para tu cotización:
                        </p>
                        {!savedBusinessName && (
                          <input
                            type="text"
                            required
                            value={businessName}
                            onChange={(e) => setBusinessName(e.target.value)}
                            placeholder="Nombre del comercio *"
                            aria-label="Nombre del comercio"
                            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          />
                        )}
                        {!savedPhone && (
                          <input
                            type="tel"
                            required
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="Teléfono / WhatsApp *"
                            aria-label="Teléfono o WhatsApp"
                            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          />
                        )}
                        {!savedAddress && (
                          <input
                            type="text"
                            required
                            value={deliveryAddress}
                            onChange={(e) => setDeliveryAddress(e.target.value)}
                            placeholder="Dirección exacta de entrega en Caracas *"
                            aria-label="Dirección exacta de entrega"
                            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          />
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-ocean dark:text-slate-100">
                        Datos de tu comercio y entrega
                      </p>
                      {(hasCompleteClientProfile || hasAnySavedClientInfo) && (
                        <button
                          type="button"
                          onClick={() => setEditingClientDetails(false)}
                          className="text-[11px] font-semibold text-ocean underline decoration-mint decoration-2 underline-offset-2 dark:text-mint"
                        >
                          Listo
                        </button>
                      )}
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      {savedBusinessName ? (
                        <div className="flex h-10 items-center rounded-xl border border-slate-200/80 bg-slate-50 px-3 text-xs font-semibold text-ocean dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-100">
                          {savedBusinessName}
                        </div>
                      ) : (
                        <input
                          type="text"
                          required
                          value={businessName}
                          onChange={(e) => setBusinessName(e.target.value)}
                          placeholder="Nombre del comercio *"
                          aria-label="Nombre del comercio"
                          className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      )}
                      <input
                        type="text"
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        placeholder="Persona contacto"
                        aria-label="Persona contacto"
                        className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="Teléfono / WhatsApp *"
                        aria-label="Teléfono o WhatsApp"
                        className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                      <input
                        type="text"
                        value={rif}
                        onChange={(e) => setRif(e.target.value)}
                        placeholder={
                          includesIva
                            ? "RIF (recomendado p/ factura)"
                            : "RIF (opcional)"
                        }
                        aria-label="RIF del comercio"
                        className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <input
                      type="text"
                      required
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder="Dirección exacta de entrega en Caracas *"
                      aria-label="Dirección exacta de entrega"
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </>
                )}

                <BusinessDeliveryDateSelector
                  value={scheduledDeliveryDate}
                  onChange={setScheduledDeliveryDate}
                />

                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Notas de entrega u horario (opcional)"
                  aria-label="Notas de entrega"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />

                {submitError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-600 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                    {submitError}
                  </div>
                )}

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  fullWidth
                  disabled={submitting}
                >
                  {submitting
                    ? "Enviando solicitud..."
                    : "Enviar solicitud de presupuesto"}
                </Button>
              </form>
            ) : (
              <div className="space-y-2.5">
                <p className="rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs text-secondary dark:border-slate-800 dark:bg-slate-900/70">
                  Tu lista queda guardada automáticamente en este dispositivo. Inicia sesión para enviarla y aprobar tu presupuesto en la app, o solicítalo directo por WhatsApp.
                </p>

                <Link
                  href="/login?redirect=/business"
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-mint px-4 text-sm font-bold text-ink transition-colors hover:bg-mint-hover"
                >
                  <LogIn className="h-4 w-4" />
                  Iniciar sesión para enviar solicitud
                </Link>

                {(() => {
                  const guestMsg = getGuestCartWhatsappMessage();
                  if (!guestMsg) return null;
                  return (
                    <div className="space-y-1.5 pt-1">
                      <p className="text-center text-[11px] font-semibold text-secondary">
                        O enviar pedido por WhatsApp a {supplierName}
                      </p>
                      <BusinessWhatsappChannelButtons
                        channels={whatsappChannels}
                        message={guestMsg}
                      />
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        )}
      </BottomSheet>

      <ProductImageLightbox
        product={previewProduct}
        onClose={() => setPreviewProduct(null)}
        qtyInCart={previewProduct ? cart[previewProduct.id] ?? 0 : 0}
        onAdd={
          previewProduct
            ? () =>
                setProductQty(
                  previewProduct.id,
                  (cart[previewProduct.id] ?? 0) + 1
                )
            : undefined
        }
        onRemove={
          previewProduct
            ? () =>
                setProductQty(
                  previewProduct.id,
                  Math.max(0, (cart[previewProduct.id] ?? 0) - 1)
                )
            : undefined
        }
      />

      <BottomSheet
        open={Boolean(consultTarget)}
        onClose={() => setConsultTarget(null)}
        title={`Consultar · ${supplierName}`}
        subtitle={consultTarget?.productName}
      >
        {consultTarget && (
          <div className="space-y-2.5 pb-1">
            <p className="text-xs text-secondary">
              Elige cualquiera de las líneas de WhatsApp para enviar tu consulta:
            </p>
            <BusinessWhatsappChannelButtons
              channels={whatsappChannels}
              message={consultTarget.message}
              onSelect={() => setConsultTarget(null)}
            />
          </div>
        )}
      </BottomSheet>
    </section>
  );
}
