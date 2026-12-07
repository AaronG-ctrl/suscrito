"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BellRing,
  CalendarClock,
  Camera,
  Check,
  ClipboardEdit,
  Copy,
  DollarSign,
  Edit3,
  Link2,
  MapPin,
  MessageCircle,
  Minus,
  Navigation,
  Package,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  UserCog,
  X,
  ZoomIn,
} from "lucide-react";
import {
  createB2BClientAction,
  createB2BOrderForClientAction,
  createB2BProductAction,
  recordB2BClientPaymentAction,
  updateB2BClientBusinessTypeAction,
  updateB2BClientRateAction,
  updateB2BOrderDeliveryStatusAction,
  updateB2BProductAction,
} from "@/app/business/panel/actions";
import { BusinessAdvancedRatesSheet } from "@/components/business/BusinessAdvancedRatesSheet";
import { BusinessFinancesTab } from "@/components/business/BusinessFinancesTab";
import {
  BusinessGpsDispatch,
  type B2BNavTarget,
  type B2BPinTarget,
} from "@/components/business/BusinessGpsDispatch";
import { BusinessIvaSummaryCard } from "@/components/business/BusinessIvaSummaryCard";
import { BusinessQuoteEditorSheet } from "@/components/business/BusinessQuoteEditorSheet";
import { BusinessRateSelector } from "@/components/business/BusinessRateSelector";
import {
  BusinessRemindersSheet,
  type ReminderSheetTab,
} from "@/components/business/BusinessRemindersSheet";
import {
  BusinessTeamSheet,
  type TeamMemberRow,
} from "@/components/business/BusinessTeamSheet";
import {
  ProductImageLightbox,
  type ProductPreviewItem,
} from "@/components/business/ProductImageLightbox";
import { Badge } from "@/components/ui/Badge";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  B2B_RATE_OPTIONS,
  formatB2BAppliedRate,
  getB2BRateMeta,
  normalizeB2BRateType,
  resolveB2BRateValue,
  type B2BRateSnapshot,
  type B2BRateType,
} from "@/lib/b2bRates";
import { buildB2BQuoteWhatsappText } from "@/lib/b2bWhatsapp";
import { parseGpsFromAddress, stripGpsFromAddress } from "@/lib/geo";
import { formatBs, formatUsd, roundMoney, usdToBs } from "@/lib/pricing";
import {
  B2B_BUSINESS_TYPE_OPTIONS,
  B2B_BUSINESS_TYPE_SHORT_LABELS,
  B2B_DELIVERY_STATUS_META,
  B2B_PAYMENT_METHOD_LABELS,
  B2B_PAYMENT_MODALITY_LABELS,
  B2B_PAYMENT_STATUS_META,
  isB2BOrderBillable,
  normalizeB2BBusinessType,
  type B2BBusinessType,
  type B2BClient,
  type B2BClientFollowup,
  type B2BClientPayment,
  type B2BDeliveryStatus,
  type B2BExpense,
  type B2BOrder,
  type B2BOrderItem,
  type B2BPaymentMethod,
  type B2BPaymentModality,
  type B2BProduct,
  type B2BSupplier,
  type B2BWholesaler,
  type B2BWholesalerPayment,
  type B2BWholesalerPurchase,
} from "@/types/business";

const SPECIFIC_BUSINESS_TYPES = B2B_BUSINESS_TYPE_OPTIONS.filter(
  (o) => o.value !== "general"
);

const CATEGORIES = [
  "Envases y contenedores",
  "Tinas, vasos y copas",
  "Bolsas",
  "Cubiertos, pitillos y complementos",
  "Servilletas, toallas y papel",
  "Empaque, envoltura y protección",
  "Cajas y presentación",
  "Limpieza",
] as const;

export interface PanelOrderRow extends B2BOrder {
  client: Pick<
    B2BClient,
    "id" | "business_name" | "phone" | "address" | "preferred_rate_type" | "custom_rate_bs"
  > | null;
  items: B2BOrderItem[];
  payments: B2BClientPayment[];
}

export interface PanelProductRow extends B2BProduct {
  cost_price_usd: number;
}

export interface PanelKpis {
  receivableUsd: number;
  payableWholesalersUsd: number;
  monthEstimatedProfitUsd: number;
  realFreeCashUsd: number;
  activeOrdersCount: number;
  monthSalesUsd: number;
  monthExpensesUsd: number;
  purchasesCount: number;
}

interface BusinessPanelClientProps {
  supplier: B2BSupplier;
  orders: PanelOrderRow[];
  clients: B2BClient[];
  products: PanelProductRow[];
  followups: B2BClientFollowup[];
  wholesalers: B2BWholesaler[];
  purchases: B2BWholesalerPurchase[];
  wholesalerPayments: B2BWholesalerPayment[];
  expenses: B2BExpense[];
  itemCosts: Array<{ order_id: string; line_cost_usd: number }>;
  kpis: PanelKpis;
  initialRateSnapshot: B2BRateSnapshot;
  teamMembers: TeamMemberRow[];
  currentUserId: string;
  canManageTeam: boolean;
}

type PanelTab = "pedidos" | "comercios" | "catalogo" | "finanzas" | "resumen";
const VALID_PANEL_TABS = new Set<PanelTab>([
  "pedidos",
  "comercios",
  "catalogo",
  "finanzas",
  "resumen",
]);
type OrderFilter =
  | "TODOS"
  | "POR_COTIZAR"
  | "COTIZADOS"
  | "POR_COBRAR"
  | "EN_PROCESO"
  | "ENTREGADOS";

const STANDARD_DELIVERY_STATUSES: B2BDeliveryStatus[] = [
  "RECIBIDO",
  "PREPARANDO",
  "EN_RUTA",
  "ENTREGADO",
  "CANCELADO",
];

function formatDateShort(iso: string) {
  return new Intl.DateTimeFormat("es-VE", {
    day: "2-digit",
    month: "short",
  }).format(new Date(iso));
}

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

const DEFAULT_PUBLIC_ORIGIN = "https://suscrito-omega.vercel.app";

function buildClientWhatsappUrl(
  phone: string | null | undefined,
  text: string
): string | null {
  if (!phone) return null;
  const digits = phone.replace(/[^0-9]/g, "");
  if (!digits) return null;
  const normalized = digits.startsWith("58")
    ? digits
    : `58${digits.replace(/^0/, "")}`;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}

function buildBusinessRegisterUrl(
  origin: string,
  client?: Pick<B2BClient, "business_name" | "phone" | "business_type">
): string {
  const base = `${origin.replace(/\/+$/, "")}/business/registro`;
  if (!client) return base;

  const params = new URLSearchParams();
  const cleanName = client.business_name?.trim();
  const cleanPhone = client.phone?.trim();
  const cleanType = normalizeB2BBusinessType(client.business_type);
  if (cleanName) params.set("name", cleanName);
  if (cleanPhone) params.set("phone", cleanPhone);
  if (cleanType !== "general") params.set("type", cleanType);

  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

function buildInviteWhatsappUrl(
  client: B2BClient,
  registerUrl: string,
  supplierName: string
): string | null {
  const msg = [
    `Hola ${client.business_name}, te saluda ${supplierName}.`,
    `Ya puedes hacer tus pedidos y ver tu estado de cuenta directo en Suscrito Business.`,
    `Crea tu acceso en segundos aquí (tus datos ya están listos): ${registerUrl}`,
  ].join("\n");
  return buildClientWhatsappUrl(client.phone, msg);
}

function buildGeneralRegisterWhatsappUrl(
  registerUrl: string,
  supplierName: string
): string {
  const msg = `Hola, te saluda ${supplierName}. Registra tu comercio en Suscrito Business para ver nuestro catálogo y hacer tus pedidos directo: ${registerUrl}`;
  return `https://wa.me/?text=${encodeURIComponent(msg)}`;
}

function HiddenBusinessTypesPicker({
  selected,
  onToggle,
}: {
  selected: B2BBusinessType[];
  onToggle: (type: B2BBusinessType) => void;
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-semibold text-secondary">
        Ocultar para rubros específicos (opcional)
      </p>
      <div className="flex flex-wrap gap-1.5">
        {SPECIFIC_BUSINESS_TYPES.map((opt) => {
          const isHidden = selected.includes(opt.value);
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onToggle(opt.value)}
              className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                isHidden
                  ? "border-amber-300 bg-amber-50 font-bold text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                  : "border-slate-200 bg-white font-medium text-secondary hover:text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              {isHidden ? `Oculto: ${opt.shortLabel}` : opt.shortLabel}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function BusinessPanelClient({
  supplier,
  orders,
  clients,
  products,
  followups,
  wholesalers,
  purchases,
  wholesalerPayments,
  expenses,
  itemCosts,
  kpis,
  initialRateSnapshot,
  teamMembers,
  currentUserId,
  canManageTeam,
}: BusinessPanelClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<PanelTab>("pedidos");
  const [previewProduct, setPreviewProduct] =
    useState<ProductPreviewItem | null>(null);

  function selectTab(nextTab: PanelTab) {
    setActiveTab(nextTab);
    window.history.replaceState(null, "", `/business/panel?tab=${nextTab}`);
    window.dispatchEvent(
      new CustomEvent("suscrito:business-panel-tab", { detail: nextTab })
    );
  }

  useEffect(() => {
    const readFromUrl = () => {
      const param = new URLSearchParams(window.location.search).get("tab");
      if (param && VALID_PANEL_TABS.has(param as PanelTab)) {
        setActiveTab(param as PanelTab);
      } else if (!param) {
        setActiveTab("pedidos");
      }
    };

    const syncFromEvent = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (detail && VALID_PANEL_TABS.has(detail as PanelTab)) {
        setActiveTab(detail as PanelTab);
      }
    };

    readFromUrl();
    window.addEventListener("suscrito:business-panel-tab", syncFromEvent);
    window.addEventListener("popstate", readFromUrl);
    return () => {
      window.removeEventListener("suscrito:business-panel-tab", syncFromEvent);
      window.removeEventListener("popstate", readFromUrl);
    };
  }, []);
  const [teamOpen, setTeamOpen] = useState(false);
  const [rateSnapshot, setRateSnapshot] =
    useState<B2BRateSnapshot>(initialRateSnapshot);
  const [advancedRatesOpen, setAdvancedRatesOpen] = useState(false);

  const [orderFilter, setOrderFilter] = useState<OrderFilter>("TODOS");
  const [orderQuery, setOrderQuery] = useState("");
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [quoteOrder, setQuoteOrder] = useState<PanelOrderRow | null>(null);

  // Payment modal state
  const [paymentOrder, setPaymentOrder] = useState<PanelOrderRow | null>(null);
  const [payAmountUsd, setPayAmountUsd] = useState("");
  const [payRateType, setPayRateType] = useState<B2BRateType>("USD");
  const [payCustomRate, setPayCustomRate] = useState("");
  const [payMethod, setPayMethod] = useState<B2BPaymentMethod>("PAGO_MOVIL");
  const [payReference, setPayReference] = useState("");
  const [payNotes, setPayNotes] = useState("");
  const [payBusy, setPayBusy] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  // New client modal state
  const [newClientOpen, setNewClientOpen] = useState(false);
  const [cName, setCName] = useState("");
  const [cBusinessType, setCBusinessType] = useState<B2BBusinessType>("general");
  const [cRateType, setCRateType] = useState<B2BRateType>("USD");
  const [cCustomRate, setCCustomRate] = useState("");
  const [cContact, setCContact] = useState("");
  const [cPhone, setCPhone] = useState("");
  const [cRif, setCRif] = useState("");
  const [cAddress, setCAddress] = useState("");
  const [cZone, setCZone] = useState("");
  const [cRequiresIva, setCRequiresIva] = useState(false);
  const [cTermsDays, setCTermsDays] = useState("7");
  const [clientBusy, setClientBusy] = useState(false);
  const [clientError, setClientError] = useState<string | null>(null);
  const [updatingClientTypeId, setUpdatingClientTypeId] = useState<string | null>(
    null
  );
  const [updatingClientRateId, setUpdatingClientRateId] = useState<string | null>(
    null
  );
  const [clientQuery, setClientQuery] = useState("");
  const [clientOnlyDebt, setClientOnlyDebt] = useState(false);
  const [configClientId, setConfigClientId] = useState<string | null>(null);
  const [configRateType, setConfigRateType] = useState<B2BRateType>("USD");
  const [configCustomRate, setConfigCustomRate] = useState("");
  const [configRateError, setConfigRateError] = useState<string | null>(null);

  // Create order for client modal state
  const [createOrderOpen, setCreateOrderOpen] = useState(false);
  const [orderClientId, setOrderClientId] = useState("");
  const [orderProdQuery, setOrderProdQuery] = useState("");
  const [orderCart, setOrderCart] = useState<Record<string, number>>({});
  const [orderIva, setOrderIva] = useState(false);
  const [orderModality, setOrderModality] =
    useState<B2BPaymentModality>("CONTRA_ENTREGA");
  const [orderRateType, setOrderRateType] = useState<B2BRateType>("USD");
  const [orderCustomRate, setOrderCustomRate] = useState("");
  const [orderNotes, setOrderNotes] = useState("");
  const [createOrderBusy, setCreateOrderBusy] = useState(false);
  const [createOrderError, setCreateOrderError] = useState<string | null>(null);

  // Catalog tab & product modals
  const [catQuery, setCatQuery] = useState("");
  const [catFilter, setCatFilter] = useState<string>("TODOS");
  const [editingProduct, setEditingProduct] = useState<PanelProductRow | null>(
    null
  );
  const [pName, setPName] = useState("");
  const [pPres, setPPres] = useState("");
  const [pSale, setPSale] = useState("");
  const [pCost, setPCost] = useState("");
  const [pInStock, setPInStock] = useState(true);
  const [pActive, setPActive] = useState(true);
  const [pHiddenTypes, setPHiddenTypes] = useState<B2BBusinessType[]>([]);
  const [prodBusy, setProdBusy] = useState(false);
  const [prodError, setProdError] = useState<string | null>(null);

  const [newProdOpen, setNewProdOpen] = useState(false);
  const [npSku, setNpSku] = useState("");
  const [npName, setNpName] = useState("");
  const [npCategory, setNpCategory] = useState<string>(CATEGORIES[0]);
  const [npPres, setNpPres] = useState("");
  const [npSale, setNpSale] = useState("");
  const [npCost, setNpCost] = useState("");
  const [npDesc, setNpDesc] = useState("");
  const [npHiddenTypes, setNpHiddenTypes] = useState<B2BBusinessType[]>([]);
  const [npBusy, setNpBusy] = useState(false);
  const [npError, setNpError] = useState<string | null>(null);

  const [uploadingProductId, setUploadingProductId] = useState<string | null>(
    null
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingUploadProductId = useRef<string | null>(null);

  const [followupList, setFollowupList] =
    useState<B2BClientFollowup[]>(followups);
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [remindersInitialTab, setRemindersInitialTab] =
    useState<ReminderSheetTab>("seguimientos");
  const [remindersClientId, setRemindersClientId] = useState<string | null>(
    null
  );
  const [pinTarget, setPinTarget] = useState<B2BPinTarget | null>(null);
  const [navTarget, setNavTarget] = useState<B2BNavTarget | null>(null);
  const [gpsStartingId, setGpsStartingId] = useState<string | null>(null);

  const [appOrigin, setAppOrigin] = useState(DEFAULT_PUBLIC_ORIGIN);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.origin) {
      setAppOrigin(window.location.origin);
    }
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  async function handleCopyRegisterLink(key: string, url: string) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const ta = document.createElement("textarea");
        ta.value = url;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopiedKey(key);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Ignore clipboard failures silently
    }
  }

  const generalRegisterUrl = buildBusinessRegisterUrl(appOrigin);
  const generalShareWaUrl = buildGeneralRegisterWhatsappUrl(
    generalRegisterUrl,
    supplier.name
  );

  const followupsByClientId = useMemo(() => {
    const map = new Map<string, B2BClientFollowup>();
    for (const f of followupList) map.set(f.client_id, f);
    return map;
  }, [followupList]);

  function openRemindersSheet(
    tab: ReminderSheetTab = "seguimientos",
    clientId: string | null = null
  ) {
    setRemindersInitialTab(tab);
    setRemindersClientId(clientId);
    setRemindersOpen(true);
  }

  const remindersAlertCount = useMemo(() => {
    const active = orders.filter((o) => isB2BOrderBillable(o));
    const debtClients = new Set<string>();
    const latestByClient = new Map<string, string>();

    for (const o of active) {
      if (Number(o.total_usd) - Number(o.paid_usd) > 0.01) {
        debtClients.add(o.client_id);
      }
      const prev = latestByClient.get(o.client_id);
      if (!prev || o.created_at > prev) latestByClient.set(o.client_id, o.created_at);
    }

    let restockCount = 0;
    const nowMs = Date.now();
    for (const [, iso] of latestByClient.entries()) {
      if (nowMs - new Date(iso).getTime() >= 10 * 24 * 60 * 60 * 1000) {
        restockCount++;
      }
    }

    const todayIso = new Date(Date.now() - 4 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const dueFollowups = followupList.filter(
      (f) => f.active && f.next_due_date <= todayIso
    ).length;

    return dueFollowups + debtClients.size + restockCount;
  }, [orders, followupList]);

  async function handleStartGpsForOrder(order: PanelOrderRow) {
    setGpsStartingId(order.id);
    const rawAddr = order.delivery_address || order.client?.address || "";
    let coords = parseGpsFromAddress(rawAddr);
    let resolvedAddress = rawAddr;

    if (!coords && stripGpsFromAddress(rawAddr).length >= 3) {
      try {
        const res = await fetch(
          `/api/geo/search?q=${encodeURIComponent(stripGpsFromAddress(rawAddr))}`
        );
        if (res.ok) {
          const data = (await res.json()) as {
            results?: Array<{ lat: number; lon: number }>;
          };
          const first = data.results?.[0];
          if (first && Number.isFinite(first.lat) && Number.isFinite(first.lon)) {
            coords = { lat: first.lat, lng: first.lon };
            resolvedAddress = `${stripGpsFromAddress(rawAddr)} [GPS: ${first.lat.toFixed(
              5
            )}, ${first.lon.toFixed(5)}]`;
          }
        }
      } catch {
        // Fallback to manual pin picker
      }
    }

    if (!coords) {
      setGpsStartingId(null);
      setPinTarget({
        clientId: order.client_id,
        clientName: order.client?.business_name ?? "Comercio",
        initialAddress: rawAddr,
        orderId: order.id,
        openNavAfterSave: true,
        orderForNav: order,
      });
      return;
    }

    if (
      order.delivery_status === "RECIBIDO" ||
      order.delivery_status === "PREPARANDO"
    ) {
      await updateB2BOrderDeliveryStatusAction({
        supplierId: supplier.id,
        orderId: order.id,
        deliveryStatus: "EN_RUTA",
      });
      router.refresh();
    }

    setGpsStartingId(null);
    setNavTarget({
      order: {
        ...order,
        delivery_status:
          order.delivery_status === "RECIBIDO" ||
          order.delivery_status === "PREPARANDO"
            ? "EN_RUTA"
            : order.delivery_status,
        delivery_address: resolvedAddress,
      },
      coords,
    });
  }

  const clientBalances = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of orders) {
      if (!isB2BOrderBillable(o)) {
        continue;
      }
      const bal = Math.max(0, roundMoney(Number(o.total_usd) - Number(o.paid_usd)));
      map.set(o.client_id, roundMoney((map.get(o.client_id) ?? 0) + bal));
    }
    return map;
  }, [orders]);

  const quoteCounts = useMemo(() => {
    let toQuote = 0;
    let quoted = 0;
    for (const o of orders) {
      if (o.delivery_status === "POR_COTIZAR") toQuote++;
      else if (o.delivery_status === "COTIZADO") quoted++;
    }
    return { toQuote, quoted };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = normalizeText(orderQuery);
    return orders.filter((o) => {
      if (orderFilter === "POR_COTIZAR" && o.delivery_status !== "POR_COTIZAR") {
        return false;
      }
      if (orderFilter === "COTIZADOS" && o.delivery_status !== "COTIZADO") {
        return false;
      }
      if (
        orderFilter === "POR_COBRAR" &&
        !(isB2BOrderBillable(o) && o.payment_status !== "PAGADO")
      ) {
        return false;
      }
      if (
        orderFilter === "EN_PROCESO" &&
        o.delivery_status !== "RECIBIDO" &&
        o.delivery_status !== "PREPARANDO" &&
        o.delivery_status !== "EN_RUTA"
      ) {
        return false;
      }
      if (orderFilter === "ENTREGADOS" && o.delivery_status !== "ENTREGADO") {
        return false;
      }
      if (!q) return true;

      const itemsHay = o.items.map((item) => item.product_name).join(" ");
      const hay = normalizeText(
        `#${o.order_number} ${o.order_number} ${o.client?.business_name ?? ""} ${o.client?.phone ?? ""} ${itemsHay}`
      );
      return hay.includes(q);
    });
  }, [orders, orderFilter, orderQuery]);

  const debtClientsCount = useMemo(() => {
    let count = 0;
    for (const c of clients) {
      if ((clientBalances.get(c.id) ?? 0) > 0) count++;
    }
    return count;
  }, [clients, clientBalances]);

  const filteredClients = useMemo(() => {
    const q = normalizeText(clientQuery);
    return clients.filter((c) => {
      if (clientOnlyDebt && (clientBalances.get(c.id) ?? 0) <= 0) {
        return false;
      }
      if (!q) return true;
      const hay = normalizeText(
        `${c.business_name} ${c.contact_name ?? ""} ${c.phone ?? ""} ${c.zone ?? ""} ${stripGpsFromAddress(c.address ?? "")}`
      );
      return hay.includes(q);
    });
  }, [clients, clientQuery, clientOnlyDebt, clientBalances]);

  const configClient = useMemo(
    () => clients.find((c) => c.id === configClientId) ?? null,
    [clients, configClientId]
  );

  const filteredCatalogProducts = useMemo(() => {
    const q = normalizeText(catQuery);
    return products.filter((p) => {
      if (catFilter !== "TODOS" && p.category !== catFilter) return false;
      if (!q) return true;
      const hay = normalizeText(
        `${p.name} ${p.presentation} ${p.sku ?? ""} ${p.category}`
      );
      return hay.includes(q);
    });
  }, [products, catQuery, catFilter]);

  const orderModalProducts = useMemo(() => {
    const q = normalizeText(orderProdQuery);
    return products
      .filter((p) => p.active)
      .filter((p) => {
        if (!q) return true;
        return normalizeText(`${p.name} ${p.presentation} ${p.sku ?? ""}`).includes(q);
      })
      .slice(0, 25);
  }, [products, orderProdQuery]);

  const orderDraftLines = useMemo(() => {
    const lines: Array<{
      product: PanelProductRow;
      qty: number;
      lineSubtotalUsd: number;
    }> = [];
    for (const [id, qty] of Object.entries(orderCart)) {
      if (qty <= 0) continue;
      const prod = products.find((p) => p.id === id);
      if (!prod) continue;
      lines.push({
        product: prod,
        qty,
        lineSubtotalUsd: roundMoney(Number(prod.sale_price_usd) * qty),
      });
    }
    return lines;
  }, [orderCart, products]);

  const orderDraftTotals = useMemo(() => {
    const totalUnits = orderDraftLines.reduce((acc, l) => acc + l.qty, 0);
    const sub = roundMoney(
      orderDraftLines.reduce((acc, l) => acc + l.lineSubtotalUsd, 0)
    );
    const ivaPct = Number(supplier.default_iva_pct ?? 16);
    const iva = orderIva ? roundMoney(sub * (ivaPct / 100)) : 0;
    const total = roundMoney(sub + iva);
    const parsedCustom = Number(orderCustomRate);
    const resolved = resolveB2BRateValue(
      orderRateType,
      rateSnapshot,
      Number.isFinite(parsedCustom) && parsedCustom > 0 ? parsedCustom : null
    );
    const rate = resolved.rateBs;
    return {
      itemsCount: orderDraftLines.length,
      totalUnits,
      sub,
      subBs: usdToBs(sub, rate),
      ivaPct,
      iva,
      ivaBs: orderIva ? usdToBs(iva, rate) : 0,
      total,
      totalBs: usdToBs(total, rate),
      rate,
      rateLabel: resolved.shortLabel,
    };
  }, [orderDraftLines, orderIva, supplier.default_iva_pct, orderRateType, orderCustomRate, rateSnapshot]);

  async function handleOrderStatusChange(
    orderId: string,
    nextStatus: B2BDeliveryStatus
  ) {
    setUpdatingOrderId(orderId);
    await updateB2BOrderDeliveryStatusAction({
      supplierId: supplier.id,
      orderId,
      deliveryStatus: nextStatus,
    });
    setUpdatingOrderId(null);
    router.refresh();
  }

  function openPaymentModal(order: PanelOrderRow) {
    const balance = Math.max(
      0,
      roundMoney(Number(order.total_usd) - Number(order.paid_usd))
    );
    const orderClient = clients.find((c) => c.id === order.client_id);
    const initialRate = normalizeB2BRateType(
      order.exchange_rate_type || orderClient?.preferred_rate_type || "USD"
    );
    setPaymentOrder(order);
    setPayAmountUsd(balance > 0 ? balance.toFixed(2) : "");
    setPayRateType(initialRate);
    setPayCustomRate(
      orderClient?.custom_rate_bs ? String(orderClient.custom_rate_bs) : ""
    );
    setPayMethod("PAGO_MOVIL");
    setPayReference("");
    setPayNotes("");
    setPayError(null);
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!paymentOrder || payBusy) return;
    setPayError(null);
    setPayBusy(true);

    const parsedCustom = Number(payCustomRate);
    const res = await recordB2BClientPaymentAction({
      supplierId: supplier.id,
      clientId: paymentOrder.client_id,
      orderId: paymentOrder.id,
      amountUsd: Number(payAmountUsd),
      rateType: payRateType,
      customRateBs:
        payRateType === "CUSTOM" && Number.isFinite(parsedCustom) && parsedCustom > 0
          ? parsedCustom
          : null,
      paymentMethod: payMethod,
      reference: payReference,
      notes: payNotes,
    });

    setPayBusy(false);
    if (!res.ok) {
      setPayError(res.error || "No se pudo registrar el abono.");
      return;
    }

    setPaymentOrder(null);
    router.refresh();
  }

  async function handleCreateClient(e: React.FormEvent) {
    e.preventDefault();
    if (clientBusy) return;
    setClientError(null);
    setClientBusy(true);

    const parsedCustom = Number(cCustomRate);
    const res = await createB2BClientAction({
      supplierId: supplier.id,
      businessName: cName,
      contactName: cContact,
      phone: cPhone,
      rif: cRif,
      address: cAddress,
      zone: cZone,
      businessType: cBusinessType,
      preferredRateType: cRateType,
      customRateBs:
        cRateType === "CUSTOM" && Number.isFinite(parsedCustom) && parsedCustom > 0
          ? parsedCustom
          : null,
      defaultRequiresIva: cRequiresIva,
      paymentTermsDays: Number(cTermsDays || 7),
    });

    setClientBusy(false);
    if (!res.ok) {
      setClientError(res.error || "No se pudo crear el comercio.");
      return;
    }

    setNewClientOpen(false);
    setCName("");
    setCBusinessType("general");
    setCRateType("USD");
    setCCustomRate("");
    setCContact("");
    setCPhone("");
    setCRif("");
    setCAddress("");
    setCZone("");
    router.refresh();
  }

  async function handleClientTypeChange(
    clientId: string,
    nextType: B2BBusinessType
  ) {
    setUpdatingClientTypeId(clientId);
    await updateB2BClientBusinessTypeAction({
      supplierId: supplier.id,
      clientId,
      businessType: nextType,
    });
    setUpdatingClientTypeId(null);
    router.refresh();
  }

  async function handleClientRateChange(
    clientId: string,
    nextRate: B2BRateType,
    customRateBs?: number | null
  ) {
    setConfigRateError(null);
    setUpdatingClientRateId(clientId);
    const res = await updateB2BClientRateAction({
      supplierId: supplier.id,
      clientId,
      preferredRateType: nextRate,
      customRateBs,
    });
    setUpdatingClientRateId(null);
    if (!res.ok) {
      setConfigRateError(res.error || "No se pudo guardar la tasa del comercio.");
      return;
    }
    router.refresh();
  }

  function openClientConfig(client: B2BClient) {
    setConfigClientId(client.id);
    setConfigRateType(normalizeB2BRateType(client.preferred_rate_type));
    setConfigCustomRate(client.custom_rate_bs ? String(client.custom_rate_bs) : "");
    setConfigRateError(null);
  }

  async function handleSaveConfigCustomRate(e: React.FormEvent) {
    e.preventDefault();
    if (!configClient) return;
    const parsed = Number(configCustomRate);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setConfigRateError("Ingresa una tasa personalizada válida mayor a 0.");
      return;
    }
    await handleClientRateChange(configClient.id, "CUSTOM", parsed);
  }

  function openCreateOrderModal(preselectedClientId?: string) {
    const targetClient =
      clients.find((c) => c.id === preselectedClientId) ?? clients[0] ?? null;
    setOrderClientId(targetClient?.id ?? "");
    setOrderIva(Boolean(targetClient?.default_requires_iva));
    setOrderModality("CONTRA_ENTREGA");
    setOrderRateType(
      normalizeB2BRateType(targetClient?.preferred_rate_type || "USD")
    );
    setOrderCustomRate(
      targetClient?.custom_rate_bs ? String(targetClient.custom_rate_bs) : ""
    );
    setOrderCart({});
    setOrderProdQuery("");
    setOrderNotes("");
    setCreateOrderError(null);
    setCreateOrderOpen(true);
  }

  async function handleCreateOrderForClient(e: React.FormEvent) {
    e.preventDefault();
    if (createOrderBusy) return;
    const items = Object.entries(orderCart)
      .filter(([, qty]) => qty > 0)
      .map(([productId, qty]) => ({ productId, qty }));

    if (!orderClientId || items.length === 0) {
      setCreateOrderError("Selecciona un comercio y al menos 1 producto.");
      return;
    }

    setCreateOrderError(null);
    setCreateOrderBusy(true);

    const parsedCustom = Number(orderCustomRate);
    const res = await createB2BOrderForClientAction({
      supplierId: supplier.id,
      clientId: orderClientId,
      items,
      includesIva: orderIva,
      paymentModality: orderModality,
      rateType: orderRateType,
      customRateBs:
        orderRateType === "CUSTOM" && Number.isFinite(parsedCustom) && parsedCustom > 0
          ? parsedCustom
          : null,
      notes: orderNotes,
    });

    setCreateOrderBusy(false);
    if (!res.ok) {
      setCreateOrderError(res.error || "No se pudo crear el pedido.");
      return;
    }

    setCreateOrderOpen(false);
    selectTab("pedidos");
    router.refresh();
  }

  function openEditProduct(product: PanelProductRow) {
    setEditingProduct(product);
    setPName(product.name);
    setPPres(product.presentation);
    setPSale(String(product.sale_price_usd));
    setPCost(String(product.cost_price_usd));
    setPInStock(product.in_stock);
    setPActive(product.active);
    setPHiddenTypes(product.hidden_for_types ?? []);
    setProdError(null);
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!editingProduct || prodBusy) return;
    setProdError(null);
    setProdBusy(true);

    const res = await updateB2BProductAction({
      supplierId: supplier.id,
      productId: editingProduct.id,
      name: pName,
      presentation: pPres,
      salePriceUsd: Number(pSale),
      costPriceUsd: Number(pCost),
      inStock: pInStock,
      active: pActive,
      hiddenForTypes: pHiddenTypes,
    });

    setProdBusy(false);
    if (!res.ok) {
      setProdError(res.error || "No se pudo guardar el producto.");
      return;
    }

    setEditingProduct(null);
    router.refresh();
  }

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    if (npBusy) return;
    setNpError(null);
    setNpBusy(true);

    const res = await createB2BProductAction({
      supplierId: supplier.id,
      sku: npSku,
      name: npName,
      category: npCategory,
      presentation: npPres,
      salePriceUsd: Number(npSale),
      costPriceUsd: Number(npCost || 0),
      description: npDesc,
      hiddenForTypes: npHiddenTypes,
    });

    setNpBusy(false);
    if (!res.ok) {
      setNpError(res.error || "No se pudo crear el producto.");
      return;
    }

    setNewProdOpen(false);
    setNpSku("");
    setNpName("");
    setNpPres("");
    setNpSale("");
    setNpCost("");
    setNpDesc("");
    setNpHiddenTypes([]);
    router.refresh();
  }

  function triggerPhotoUpload(productId: string) {
    pendingUploadProductId.current = productId;
    fileInputRef.current?.click();
  }

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    const productId = pendingUploadProductId.current;
    e.target.value = "";
    if (!file || !productId) return;

    setUploadingProductId(productId);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("productId", productId);
      fd.append("supplierId", supplier.id);

      const res = await fetch("/api/business/product-image", {
        method: "POST",
        body: fd,
      });
      if (res.ok) {
        router.refresh();
      }
    } finally {
      setUploadingProductId(null);
    }
  }

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={handleFileSelected}
      />

      {/* Cabecera minimalista + Equipo (sin selector de tasas estorbando en el inicio) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h1 className="text-lg font-extrabold text-ocean sm:text-xl dark:text-slate-100">
            Panel · {supplier.name}
          </h1>
          {canManageTeam && (
            <button
              type="button"
              onClick={() => setTeamOpen(true)}
              title="Usuarios de Insumos Fasano"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <UserCog className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
              <span className="hidden sm:inline">Equipo</span>
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: PEDIDOS Y COBRANZA */}
      {activeTab === "pedidos" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-secondary"
              />
              <input
                type="search"
                value={orderQuery}
                onChange={(e) => setOrderQuery(e.target.value)}
                placeholder="Buscar por #pedido o comercio..."
                aria-label="Buscar pedidos por número o comercio"
                className="h-9 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-8 text-xs text-ocean placeholder:text-slate-400 focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              {orderQuery && (
                <button
                  type="button"
                  onClick={() => setOrderQuery("")}
                  aria-label="Limpiar búsqueda de pedidos"
                  className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-secondary hover:bg-slate-100 hover:text-ocean dark:hover:bg-slate-800 dark:hover:text-slate-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openRemindersSheet("seguimientos", null)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <BellRing className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
                <span>Seguimientos</span>
                {remindersAlertCount > 0 && (
                  <span className="rounded-full bg-mint px-1.5 py-0.5 text-[10px] font-extrabold text-ink">
                    {remindersAlertCount}
                  </span>
                )}
              </button>

              <Button
                variant="primary"
                size="sm"
                onClick={() => openCreateOrderModal()}
                disabled={clients.length === 0}
              >
                <Plus className="h-3.5 w-3.5" />
                Crear pedido
              </Button>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Filtros de pedidos"
            className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {(
              [
                { id: "TODOS", label: "Todos" },
                {
                  id: "POR_COTIZAR",
                  label:
                    quoteCounts.toQuote > 0
                      ? `Por cotizar (${quoteCounts.toQuote})`
                      : "Por cotizar",
                },
                {
                  id: "COTIZADOS",
                  label:
                    quoteCounts.quoted > 0
                      ? `Cotizados (${quoteCounts.quoted})`
                      : "Cotizados",
                },
                { id: "POR_COBRAR", label: "Por cobrar" },
                { id: "EN_PROCESO", label: "En proceso" },
                { id: "ENTREGADOS", label: "Entregados" },
              ] as Array<{ id: OrderFilter; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={orderFilter === f.id}
                onClick={() => setOrderFilter(f.id)}
                className={`touch-manipulation shrink-0 rounded-full border px-3 py-1 text-xs transition-colors ${
                  orderFilter === f.id
                    ? "border-mint bg-mint font-bold text-ink"
                    : "border-slate-200 bg-white font-medium text-secondary hover:border-slate-300 hover:text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-white"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {clients.length === 0 && (
            <Card padding="sm" className="text-xs text-secondary">
              Agrega primero al menos un comercio en la pestaña <strong>Comercios</strong> para poder cargarle pedidos manualmente desde aquí.
            </Card>
          )}

          {filteredOrders.length === 0 ? (
            <Card padding="md" className="space-y-2.5 text-center text-sm text-secondary">
              <p>
                {orderQuery
                  ? `No hay pedidos que coincidan con "${orderQuery}".`
                  : "No hay pedidos en este filtro todavía."}
              </p>
              {(orderQuery || orderFilter !== "TODOS") && (
                <button
                  type="button"
                  onClick={() => {
                    setOrderQuery("");
                    setOrderFilter("TODOS");
                  }}
                  className="inline-flex h-8 items-center justify-center rounded-lg border border-slate-200 px-3 text-xs font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  Limpiar búsqueda y filtro
                </button>
              )}
            </Card>
          ) : (
            <div className="space-y-3">
              {filteredOrders.map((order) => {
                const delMeta = B2B_DELIVERY_STATUS_META[order.delivery_status];
                const payMeta = B2B_PAYMENT_STATUS_META[order.payment_status];
                const isToQuote = order.delivery_status === "POR_COTIZAR";
                const isQuoted = order.delivery_status === "COTIZADO";
                const isQuoteStage = isToQuote || isQuoted;
                const balanceUsd = Math.max(
                  0,
                  roundMoney(Number(order.total_usd) - Number(order.paid_usd))
                );
                const clientWa = isQuoted
                  ? buildClientWhatsappUrl(
                      order.client?.phone,
                      buildB2BQuoteWhatsappText({
                        supplierName: supplier.name,
                        businessName: order.client?.business_name ?? "Comercio",
                        orderNumber: order.order_number,
                        items: order.items.map((item) => ({
                          productName: item.product_name,
                          presentation: item.presentation,
                          qty: item.qty,
                          unitPriceUsd: Number(item.unit_price_usd || 0),
                          lineTotalUsd: Number(item.line_total_usd || 0),
                        })),
                        includesIva: order.includes_iva,
                        ivaPct: Number(order.iva_pct ?? supplier.default_iva_pct ?? 16),
                        subtotalUsd: Number(order.subtotal_usd || 0),
                        ivaAmountUsd: Number(order.iva_amount_usd || 0),
                        totalUsd: Number(order.total_usd || 0),
                        exchangeRateBs: order.exchange_rate_bs,
                        quoteNotes: order.quote_notes,
                        accountUrl: `${appOrigin}/business/cuenta`,
                      })
                    )
                  : isToQuote
                  ? buildClientWhatsappUrl(
                      order.client?.phone,
                      `Hola ${order.client?.business_name ?? ""}, recibimos tu solicitud de presupuesto #${order.order_number} en ${supplier.name}. En breve te confirmamos los precios.`
                    )
                  : buildClientWhatsappUrl(
                      order.client?.phone,
                      `Hola ${order.client?.business_name ?? ""}, te escribimos de ${supplier.name} sobre tu Pedido #${order.order_number}. Total: ${formatUsd(order.total_usd)} · Abonado: ${formatUsd(order.paid_usd)} · Saldo pendiente: ${formatUsd(balanceUsd)}.`
                    );

                return (
                  <Card
                    key={order.id}
                    padding="md"
                    className={`space-y-3 ${
                      isToQuote
                        ? "border-amber-300/80 dark:border-amber-700/70"
                        : isQuoted
                        ? "border-mint/60 dark:border-mint/50"
                        : ""
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-extrabold text-ocean dark:text-slate-100">
                            #{order.order_number} ·{" "}
                            {order.client?.business_name ?? "Comercio"}
                          </span>
                          <span className="text-xs text-secondary">
                            {formatDateShort(order.created_at)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-secondary">
                          {order.includes_iva
                            ? `Factura +${Number(order.iva_pct).toFixed(0)}% IVA`
                            : "Nota de entrega"}{" "}
                          · {B2B_PAYMENT_MODALITY_LABELS[order.payment_modality]}
                          {!isToQuote && formatB2BAppliedRate(order)
                            ? ` · ${formatB2BAppliedRate(order)}`
                            : ""}
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        <Badge variant={delMeta.variant}>{delMeta.label}</Badge>
                        {!isQuoteStage && (
                          <Badge variant={payMeta.variant}>{payMeta.label}</Badge>
                        )}
                      </div>
                    </div>

                    {order.items.length > 0 && (
                      <ul className="space-y-1 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-900/50">
                        {order.items.map((item) => (
                          <li
                            key={item.id}
                            className="flex items-center justify-between gap-2"
                          >
                            <span className="text-ocean dark:text-slate-200">
                              {item.qty} × {item.product_name}{" "}
                              <span className="text-secondary">
                                ({item.presentation})
                              </span>
                            </span>
                            {isToQuote ? (
                              <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                                Por cotizar
                              </span>
                            ) : (
                              <span className="price font-semibold text-ocean dark:text-slate-100">
                                {formatUsd(item.line_total_usd)}
                              </span>
                            )}
                          </li>
                        ))}
                        {!isToQuote && order.includes_iva && (
                          <li className="flex items-center justify-between gap-2 border-t border-slate-200/70 pt-1.5 text-[11px] text-secondary dark:border-slate-800">
                            <span>
                              Base {formatUsd(order.subtotal_usd)} + IVA (
                              {Number(order.iva_pct).toFixed(0)}%){" "}
                              {formatUsd(order.iva_amount_usd)}
                            </span>
                            <span className="price font-bold text-ocean dark:text-slate-100">
                              {formatUsd(order.total_usd)}
                            </span>
                          </li>
                        )}
                      </ul>
                    )}

                    {isToQuote ? (
                      <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                        Pendiente por confirmar precios · El cliente aún no ve precios ni puede aprobarlo.
                      </p>
                    ) : isQuoted ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-secondary">
                          Total presupuesto:{" "}
                          <strong className="price text-ocean dark:text-slate-100">
                            {formatUsd(order.total_usd)}
                          </strong>
                        </span>
                        <span className="text-[11px] font-semibold text-ocean dark:text-mint">
                          Esperando aprobación del comercio
                        </span>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap gap-3 text-secondary">
                          <span>
                            Total:{" "}
                            <strong className="price text-ocean dark:text-slate-100">
                              {formatUsd(order.total_usd)}
                            </strong>
                          </span>
                          <span>
                            Abonado:{" "}
                            <strong className="price text-emerald-600">
                              {formatUsd(order.paid_usd)}
                            </strong>
                          </span>
                          <span>
                            Saldo:{" "}
                            <strong
                              className={`price ${
                                balanceUsd > 0
                                  ? "text-amber-600 dark:text-amber-400"
                                  : "text-emerald-600"
                              }`}
                            >
                              {formatUsd(balanceUsd)}
                            </strong>
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5 dark:border-slate-800">
                      {isQuoteStage ? (
                        <button
                          type="button"
                          disabled={updatingOrderId === order.id}
                          onClick={() =>
                            handleOrderStatusChange(order.id, "CANCELADO")
                          }
                          className="inline-flex h-9 items-center rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-red-950/30"
                        >
                          Cancelar
                        </button>
                      ) : (
                        <select
                          aria-label={`Estado entrega pedido ${order.order_number}`}
                          value={order.delivery_status}
                          disabled={updatingOrderId === order.id}
                          onChange={(e) =>
                            handleOrderStatusChange(
                              order.id,
                              e.target.value as B2BDeliveryStatus
                            )
                          }
                          className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        >
                          {STANDARD_DELIVERY_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              Entrega: {B2B_DELIVERY_STATUS_META[st].label}
                            </option>
                          ))}
                        </select>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        {isQuoteStage && (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => setQuoteOrder(order)}
                          >
                            <ClipboardEdit className="h-3.5 w-3.5" />
                            {isToQuote
                              ? "Cotizar y enviar presupuesto"
                              : "Editar presupuesto"}
                          </Button>
                        )}

                        {!isQuoteStage &&
                          order.delivery_status !== "CANCELADO" &&
                          order.delivery_status !== "ENTREGADO" && (
                            <button
                              type="button"
                              disabled={gpsStartingId === order.id}
                              onClick={() => handleStartGpsForOrder(order)}
                              className="inline-flex h-9 items-center gap-1 rounded-lg border border-mint/40 bg-mint/15 px-2.5 text-xs font-bold text-ocean hover:bg-mint/25 disabled:opacity-50 dark:text-mint"
                            >
                              <Navigation className="h-3.5 w-3.5" />
                              {gpsStartingId === order.id ? "..." : "GPS"}
                            </button>
                          )}

                        {clientWa && (
                          <a
                            href={clientWa}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
                          >
                            <MessageCircle className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
                            {isQuoted ? "Avisar por WhatsApp" : "WhatsApp"}
                          </a>
                        )}

                        {!isQuoteStage &&
                          order.delivery_status !== "CANCELADO" &&
                          order.payment_status !== "PAGADO" && (
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() => openPaymentModal(order)}
                            >
                              <DollarSign className="h-3.5 w-3.5" />
                              Registrar abono
                            </Button>
                          )}
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: COMERCIOS CLIENTES */}
      {activeTab === "comercios" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[190px] flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-secondary"
              />
              <input
                type="search"
                value={clientQuery}
                onChange={(e) => setClientQuery(e.target.value)}
                placeholder="Buscar comercio, contacto o WhatsApp..."
                aria-label="Buscar comercio"
                className="h-9 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-8 text-xs text-ocean placeholder:text-slate-400 focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              {clientQuery && (
                <button
                  type="button"
                  onClick={() => setClientQuery("")}
                  aria-label="Limpiar búsqueda de comercios"
                  className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-secondary hover:bg-slate-100 hover:text-ocean dark:hover:bg-slate-800 dark:hover:text-slate-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                aria-pressed={clientOnlyDebt}
                onClick={() => setClientOnlyDebt((prev) => !prev)}
                className={`touch-manipulation inline-flex h-9 items-center gap-1 rounded-full border px-3 text-xs transition-colors ${
                  clientOnlyDebt
                    ? "border-mint bg-mint font-bold text-ink"
                    : "border-slate-200 bg-white font-medium text-secondary hover:border-slate-300 hover:text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-white"
                }`}
              >
                <span>Con saldo</span>
                {debtClientsCount > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                      clientOnlyDebt
                        ? "bg-ink/10 text-ink"
                        : "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
                    }`}
                  >
                    {debtClientsCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() =>
                  handleCopyRegisterLink("general", generalRegisterUrl)
                }
                title="Copiar enlace de registro"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                {copiedKey === "general" ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    <span className="hidden sm:inline">Link copiado</span>
                  </>
                ) : (
                  <>
                    <Link2 className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
                    <span className="hidden sm:inline">Copiar link</span>
                  </>
                )}
              </button>

              <a
                href={generalShareWaUrl}
                target="_blank"
                rel="noreferrer"
                title="Compartir link de registro por WhatsApp"
                aria-label="Compartir link de registro por WhatsApp"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-ocean hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <MessageCircle className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
              </a>

              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setClientError(null);
                  setNewClientOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                Nuevo comercio
              </Button>
            </div>
          </div>

          {clients.length === 0 ? (
            <Card padding="md" className="text-center text-sm text-secondary">
              Aún no hay comercios registrados. Crea el primero con el botón{" "}
              <strong>Nuevo comercio</strong>.
            </Card>
          ) : filteredClients.length === 0 ? (
            <Card padding="md" className="space-y-2.5 text-center text-sm text-secondary">
              <p>No hay comercios que coincidan con los filtros actuales.</p>
              <button
                type="button"
                onClick={() => {
                  setClientQuery("");
                  setClientOnlyDebt(false);
                }}
                className="inline-flex h-8 items-center justify-center rounded-lg border border-slate-200 px-3 text-xs font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                Limpiar filtros
              </button>
            </Card>
          ) : (
            <div className="space-y-2.5">
              {filteredClients.map((client) => {
                const pending = clientBalances.get(client.id) ?? 0;
                const hasAccount = Boolean(client.user_id);
                const clientRegisterUrl = !hasAccount
                  ? buildBusinessRegisterUrl(appOrigin, client)
                  : null;
                const inviteWaUrl = clientRegisterUrl
                  ? buildInviteWhatsappUrl(
                      client,
                      clientRegisterUrl,
                      supplier.name
                    )
                  : null;
                const businessType = normalizeB2BBusinessType(client.business_type);
                const rateType = normalizeB2BRateType(client.preferred_rate_type);
                const rateMeta = getB2BRateMeta(rateType);
                const rateLabel =
                  rateType === "CUSTOM" && client.custom_rate_bs
                    ? `${rateMeta.shortLabel} (${Number(client.custom_rate_bs).toFixed(2)} Bs)`
                    : rateMeta.shortLabel;
                const activeFollowup = followupsByClientId.get(client.id);

                return (
                  <Card key={client.id} padding="sm" className="space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="text-sm font-bold text-ocean dark:text-slate-100">
                            {client.business_name}
                          </h3>
                          {hasAccount ? (
                            <Badge variant="success">Cuenta activa</Badge>
                          ) : (
                            <Badge variant="neutral">Sin cuenta</Badge>
                          )}
                          {client.default_requires_iva && (
                            <Badge variant="info">Pide IVA</Badge>
                          )}
                        </div>
                        <p className="text-xs text-secondary">
                          {client.contact_name ? `${client.contact_name} · ` : ""}
                          {client.phone ?? "Sin teléfono"}
                        </p>
                        {client.address && (
                          <p className="truncate text-[11px] text-secondary">
                            {stripGpsFromAddress(client.address)}
                          </p>
                        )}
                        <p className="text-[11px] text-secondary">
                          {B2B_BUSINESS_TYPE_SHORT_LABELS[businessType]} · Tasa: {rateLabel}
                          {activeFollowup?.active
                            ? ` · Seguimiento c/${activeFollowup.frequency_days}d`
                            : ""}
                        </p>
                      </div>

                      <div className="shrink-0 text-right">
                        <p className="text-[10px] text-secondary">Saldo pendiente</p>
                        <p
                          className={`price text-sm font-extrabold ${
                            pending > 0
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-emerald-600"
                          }`}
                        >
                          {formatUsd(pending)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-1.5 border-t border-slate-200/70 pt-2 dark:border-slate-800">
                      {!hasAccount && inviteWaUrl ? (
                        <a
                          href={inviteWaUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-8 items-center gap-1 rounded-lg bg-mint px-2.5 text-xs font-bold text-ink hover:bg-mint-hover"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          Invitar
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openRemindersSheet("seguimientos", client.id)}
                          title="Configurar seguimiento periódico por WhatsApp"
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
                        >
                          <CalendarClock className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
                          <span>
                            {activeFollowup?.active
                              ? `c/${activeFollowup.frequency_days}d`
                              : "Seguimiento"}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => openClientConfig(client)}
                        title="Configurar comercio"
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
                        <span>Ajustes</span>
                      </button>

                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8"
                        onClick={() => openCreateOrderModal(client.id)}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Pedido
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: CATÁLOGO Y COSTOS PRIVADOS */}
      {activeTab === "catalogo" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-secondary" />
              <input
                type="search"
                value={catQuery}
                onChange={(e) => setCatQuery(e.target.value)}
                placeholder="Buscar producto o SKU para editar precio/costo/foto..."
                className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            <select
              aria-label="Filtrar categoría"
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="h-10 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="TODOS">Todas las categorías</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setAdvancedRatesOpen(true)}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
              Opciones de tasa
            </button>

            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setNpError(null);
                setNpHiddenTypes([]);
                setNewProdOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              Nuevo producto
            </Button>
          </div>

          <div className="space-y-2">
            {filteredCatalogProducts.map((product) => {
              const sale = Number(product.sale_price_usd || 0);
              const cost = Number(product.cost_price_usd || 0);
              const marginUsd = roundMoney(sale - cost);
              const marginPct =
                sale > 0 && cost > 0 ? Math.round((marginUsd / sale) * 100) : null;

              return (
                <Card
                  key={product.id}
                  padding="sm"
                  className="flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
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
                            priceUsd: sale,
                          })
                        }
                        aria-label={`Ver foto ampliada de ${product.name}`}
                        className="touch-manipulation group relative h-12 w-12 shrink-0 cursor-zoom-in overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700"
                      >
                        <img
                          src={product.image_url}
                          alt={product.name}
                          className="h-full w-full object-contain p-0.5 transition-transform duration-200 group-hover:scale-105"
                        />
                        <span
                          aria-hidden="true"
                          className="absolute bottom-0.5 right-0.5 flex h-4 w-4 items-center justify-center rounded bg-slate-900/65 text-white"
                        >
                          <ZoomIn className="h-2.5 w-2.5" />
                        </span>
                      </button>
                    ) : (
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-secondary dark:border-slate-700 dark:bg-slate-800">
                        <Package className="h-5 w-5" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-xs font-bold text-ocean dark:text-slate-100">
                          {product.name}
                        </p>
                        {!product.in_stock && (
                          <Badge variant="danger">Agotado</Badge>
                        )}
                      </div>
                      <p className="text-[11px] text-secondary">
                        {product.presentation}
                        {product.sku ? ` · ${product.sku}` : ""}
                        {(product.hidden_for_types ?? []).length > 0
                          ? ` · Oculto en ${product.hidden_for_types.length} ${
                              product.hidden_for_types.length === 1
                                ? "rubro"
                                : "rubros"
                            }`
                          : ""}
                      </p>
                      <div className="flex flex-wrap gap-2 text-[11px]">
                        <span>
                          Venta:{" "}
                          <strong className="price text-ocean dark:text-slate-100">
                            {formatUsd(sale)}
                          </strong>
                        </span>
                        <span className="text-secondary">
                          Costo:{" "}
                          <strong className="price text-ocean dark:text-slate-200">
                            {cost > 0 ? formatUsd(cost) : "Sin cargar"}
                          </strong>
                        </span>
                        {cost > 0 && (
                          <span
                            className={`price font-bold ${
                              marginUsd >= 0 ? "text-emerald-600" : "text-red-600"
                            }`}
                          >
                            Margen: {formatUsd(marginUsd)}
                            {marginPct !== null ? ` (${marginPct}%)` : ""}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={uploadingProductId === product.id}
                      onClick={() => triggerPhotoUpload(product.id)}
                      title="Subir foto"
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2 text-[11px] font-semibold text-ocean hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      {uploadingProductId === product.id ? "..." : "Foto"}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditProduct(product)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-mint px-2.5 text-[11px] font-bold text-ink hover:bg-mint-hover"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Editar
                    </button>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: FINANZAS (MAYORISTAS, GASTOS Y RENTABILIDAD) */}
      {activeTab === "finanzas" && (
        <BusinessFinancesTab
          supplierId={supplier.id}
          orders={orders}
          wholesalers={wholesalers}
          purchases={purchases}
          wholesalerPayments={wholesalerPayments}
          expenses={expenses}
          itemCosts={itemCosts}
          tasaBcvUsd={rateSnapshot.tasaBcv}
          tasaBcvEur={rateSnapshot.tasaBcvEur}
          rateMode="USD"
        />
      )}

      {/* TAB 5: RESUMEN (KPIs PRINCIPALES) */}
      {activeTab === "resumen" && (
        <div className="space-y-3">
          <div>
            <h2 className="text-base font-bold text-ocean dark:text-slate-100">
              Resumen financiero
            </h2>
            <p className="text-xs text-secondary">
              Balance general de cuentas por cobrar, mayoristas, ganancia del mes y caja libre.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <Card padding="sm" className="space-y-1">
              <p className="text-xs font-medium text-secondary">Por cobrar</p>
              <p className="price text-lg font-extrabold text-amber-600 sm:text-xl dark:text-amber-400">
                {formatUsd(kpis.receivableUsd)}
              </p>
            </Card>

            <Card padding="sm" className="space-y-1">
              <p className="text-xs font-medium text-secondary">
                Por pagar mayoristas
              </p>
              <p className="price text-lg font-extrabold text-ocean sm:text-xl dark:text-slate-100">
                {formatUsd(kpis.payableWholesalersUsd)}
              </p>
            </Card>

            <Card padding="sm" className="space-y-1">
              <p className="text-xs font-medium text-secondary">Ganancia mes</p>
              <p
                className={`price text-lg font-extrabold sm:text-xl ${
                  kpis.monthEstimatedProfitUsd >= 0
                    ? "text-emerald-600"
                    : "text-red-600"
                }`}
              >
                {formatUsd(kpis.monthEstimatedProfitUsd)}
              </p>
            </Card>

            <Card padding="sm" className="space-y-1">
              <p className="text-xs font-medium text-secondary">Caja libre</p>
              <p
                className={`price text-lg font-extrabold sm:text-xl ${
                  kpis.realFreeCashUsd >= 0
                    ? "text-emerald-600"
                    : "text-amber-600 dark:text-amber-400"
                }`}
              >
                {formatUsd(kpis.realFreeCashUsd)}
              </p>
            </Card>
          </div>
        </div>
      )}

      {/* MODAL: REGISTRAR ABONO DE CLIENTE */}
      <BottomSheet
        open={Boolean(paymentOrder)}
        onClose={() => setPaymentOrder(null)}
        title={
          paymentOrder
            ? `Registrar abono · Pedido #${paymentOrder.order_number}`
            : "Registrar abono"
        }
        subtitle={paymentOrder?.client?.business_name ?? undefined}
      >
        {paymentOrder && (
          <form onSubmit={handleRecordPayment} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-ocean dark:text-slate-200">
                Monto USD *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={payAmountUsd}
                onChange={(e) => setPayAmountUsd(e.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            <BusinessRateSelector
              value={payRateType}
              onChange={setPayRateType}
              customRateBs={payCustomRate}
              onCustomRateBsChange={setPayCustomRate}
              rateSnapshot={rateSnapshot}
              label="Tasa aplicada al abono"
              compact
            />

            {(() => {
              const parsedCustom = Number(payCustomRate);
              const resolved = resolveB2BRateValue(
                payRateType,
                rateSnapshot,
                Number.isFinite(parsedCustom) && parsedCustom > 0 ? parsedCustom : null
              );
              return (
                <p className="price rounded-xl bg-slate-50 px-3 py-2 text-xs text-secondary dark:bg-slate-900">
                  Equivalente en Bs.:{" "}
                  <strong className="text-ocean dark:text-slate-100">
                    {formatBs(usdToBs(Number(payAmountUsd || 0), resolved.rateBs))}
                  </strong>{" "}
                  ({resolved.shortLabel} · Bs. {resolved.rateBs.toFixed(2)})
                </p>
              );
            })()}

            <div className="grid grid-cols-2 gap-2">
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as B2BPaymentMethod)}
                className="h-10 rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                {(
                  Object.keys(B2B_PAYMENT_METHOD_LABELS) as B2BPaymentMethod[]
                ).map((m) => (
                  <option key={m} value={m}>
                    {B2B_PAYMENT_METHOD_LABELS[m]}
                  </option>
                ))}
              </select>

              <input
                type="text"
                value={payReference}
                onChange={(e) => setPayReference(e.target.value)}
                placeholder="Referencia (opcional)"
                className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            <input
              type="text"
              value={payNotes}
              onChange={(e) => setPayNotes(e.target.value)}
              placeholder="Nota del abono (opcional)"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />

            {payError && (
              <p className="text-xs font-medium text-red-600">{payError}</p>
            )}

            <Button type="submit" variant="primary" size="lg" fullWidth disabled={payBusy}>
              <Check className="h-4 w-4" />
              {payBusy ? "Guardando abono..." : "Confirmar abono"}
            </Button>
          </form>
        )}
      </BottomSheet>

      {/* MODAL: NUEVO COMERCIO */}
      <BottomSheet
        open={newClientOpen}
        onClose={() => setNewClientOpen(false)}
        title="Registrar comercio cliente"
      >
        <form onSubmit={handleCreateClient} className="space-y-2.5">
          <input
            type="text"
            required
            value={cName}
            onChange={(e) => setCName(e.target.value)}
            placeholder="Nombre del negocio / restaurante *"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <select
            aria-label="Tipo de comercio"
            value={cBusinessType}
            onChange={(e) =>
              setCBusinessType(normalizeB2BBusinessType(e.target.value))
            }
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {B2B_BUSINESS_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                Tipo: {opt.label}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={cContact}
              onChange={(e) => setCContact(e.target.value)}
              placeholder="Encargado / contacto"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <input
              type="tel"
              value={cPhone}
              onChange={(e) => setCPhone(e.target.value)}
              placeholder="WhatsApp / Teléfono"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={cRif}
              onChange={(e) => setCRif(e.target.value)}
              placeholder="RIF (opcional)"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <input
              type="number"
              min="0"
              value={cTermsDays}
              onChange={(e) => setCTermsDays(e.target.value)}
              placeholder="Días crédito (ej. 7)"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          <input
            type="text"
            value={cAddress}
            onChange={(e) => setCAddress(e.target.value)}
            placeholder="Dirección de entrega"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <BusinessRateSelector
            value={cRateType}
            onChange={setCRateType}
            customRateBs={cCustomRate}
            onCustomRateBsChange={setCCustomRate}
            rateSnapshot={rateSnapshot}
            label="Tasa predeterminada del comercio"
            compact
          />
          <label className="flex items-center gap-2 text-xs text-ocean dark:text-slate-200">
            <input
              type="checkbox"
              checked={cRequiresIva}
              onChange={(e) => setCRequiresIva(e.target.checked)}
              className="h-4 w-4 accent-mint"
            />
            Habitualmente pide Factura Fiscal (+16% IVA)
          </label>
          {clientError && (
            <p className="text-xs font-medium text-red-600">{clientError}</p>
          )}
          <Button type="submit" variant="primary" size="lg" fullWidth disabled={clientBusy}>
            {clientBusy ? "Guardando..." : "Guardar comercio"}
          </Button>
        </form>
      </BottomSheet>

      {/* MODAL: CREAR PEDIDO EN NOMBRE DE CLIENTE */}
      <BottomSheet
        open={createOrderOpen}
        onClose={() => setCreateOrderOpen(false)}
        title="Crear pedido para comercio"
      >
        <form
          onSubmit={handleCreateOrderForClient}
          className="max-h-[74dvh] space-y-3 overflow-y-auto pr-0.5"
        >
          <select
            value={orderClientId}
            onChange={(e) => {
              const id = e.target.value;
              setOrderClientId(id);
              const cl = clients.find((c) => c.id === id);
              if (cl) setOrderIva(Boolean(cl.default_requires_iva));
            }}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.business_name}
              </option>
            ))}
          </select>

          <input
            type="search"
            value={orderProdQuery}
            onChange={(e) => setOrderProdQuery(e.target.value)}
            placeholder="Buscar producto para agregar..."
            className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />

          <div className="max-h-44 divide-y divide-slate-200/70 overflow-y-auto rounded-xl border border-slate-200/80 dark:divide-slate-800 dark:border-slate-800">
            {orderModalProducts.map((p) => {
              const q = orderCart[p.id] ?? 0;
              return (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 px-2.5 py-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-ocean dark:text-slate-100">
                      {p.name}
                    </p>
                    <p className="text-[10px] text-secondary">
                      {p.presentation} · {formatUsd(p.sale_price_usd)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setOrderCart((prev) => ({
                          ...prev,
                          [p.id]: Math.max(0, (prev[p.id] ?? 0) - 1),
                        }))
                      }
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="price w-6 text-center font-bold">{q}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setOrderCart((prev) => ({
                          ...prev,
                          [p.id]: (prev[p.id] ?? 0) + 1,
                        }))
                      }
                      className="flex h-7 w-7 items-center justify-center rounded-lg bg-mint text-ink"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {orderDraftLines.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wide text-secondary">
                  Carrito del pedido ({orderDraftTotals.itemsCount}{" "}
                  {orderDraftTotals.itemsCount === 1 ? "producto" : "productos"} ·{" "}
                  {orderDraftTotals.totalUnits}{" "}
                  {orderDraftTotals.totalUnits === 1 ? "bulto/und" : "bultos/und"})
                </span>
                <button
                  type="button"
                  onClick={() => setOrderCart({})}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 hover:underline"
                >
                  <Trash2 className="h-3 w-3" />
                  Vaciar
                </button>
              </div>
              <div className="divide-y divide-slate-200/70 rounded-xl border border-slate-200/80 bg-slate-50/70 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/50">
                {orderDraftLines.map(({ product, qty, lineSubtotalUsd }) => (
                  <div
                    key={product.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold text-ocean dark:text-slate-100">
                        {product.name}
                      </p>
                      <p className="text-[10px] text-secondary">
                        {product.presentation} · {formatUsd(product.sale_price_usd)} c/u
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="inline-flex h-7 items-center rounded-lg border border-slate-200 bg-white px-0.5 dark:border-slate-700 dark:bg-slate-800">
                        <button
                          type="button"
                          onClick={() =>
                            setOrderCart((prev) => ({
                              ...prev,
                              [product.id]: Math.max(0, (prev[product.id] ?? 0) - 1),
                            }))
                          }
                          aria-label={`Reducir ${product.name}`}
                          className="flex h-6 w-6 items-center justify-center rounded text-ocean dark:text-slate-100"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="price min-w-[20px] text-center font-bold text-ocean dark:text-slate-100">
                          {qty}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setOrderCart((prev) => ({
                              ...prev,
                              [product.id]: (prev[product.id] ?? 0) + 1,
                            }))
                          }
                          aria-label={`Aumentar ${product.name}`}
                          className="flex h-6 w-6 items-center justify-center rounded text-ocean dark:text-slate-100"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                      <span className="price w-14 text-right font-bold text-ocean dark:text-slate-100">
                        {formatUsd(lineSubtotalUsd)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2.5">
            <select
              value={orderModality}
              onChange={(e) =>
                setOrderModality(e.target.value as B2BPaymentModality)
              }
              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              {(
                Object.keys(B2B_PAYMENT_MODALITY_LABELS) as B2BPaymentModality[]
              ).map((m) => (
                <option key={m} value={m}>
                  {B2B_PAYMENT_MODALITY_LABELS[m]}
                </option>
              ))}
            </select>

            <BusinessRateSelector
              value={orderRateType}
              onChange={setOrderRateType}
              customRateBs={orderCustomRate}
              onCustomRateBsChange={setOrderCustomRate}
              rateSnapshot={rateSnapshot}
              label="Tasa del pedido"
              compact
            />
          </div>

          <BusinessIvaSummaryCard
            includesIva={orderIva}
            onChangeIncludesIva={setOrderIva}
            ivaPct={orderDraftTotals.ivaPct}
            subtotalUsd={orderDraftTotals.sub}
            subtotalBs={orderDraftTotals.subBs}
            ivaUsd={orderDraftTotals.iva}
            ivaBs={orderDraftTotals.ivaBs}
            totalUsd={orderDraftTotals.total}
            totalBs={orderDraftTotals.totalBs}
            totalLabel="Total del pedido"
          />

          <input
            type="text"
            value={orderNotes}
            onChange={(e) => setOrderNotes(e.target.value)}
            placeholder="Nota del pedido (opcional)"
            className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />

          {createOrderError && (
            <p className="text-xs font-medium text-red-600">{createOrderError}</p>
          )}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            disabled={createOrderBusy}
          >
            {createOrderBusy
              ? "Creando..."
              : orderDraftLines.length > 0
                ? `Guardar pedido · ${formatUsd(orderDraftTotals.total)}`
                : "Guardar pedido"}
          </Button>
        </form>
      </BottomSheet>

      {/* MODAL: EDITAR PRODUCTO Y COSTO PRIVADO */}
      <BottomSheet
        open={Boolean(editingProduct)}
        onClose={() => setEditingProduct(null)}
        title="Editar producto y costo privado"
        subtitle={editingProduct?.sku ?? undefined}
      >
        {editingProduct && (
          <form onSubmit={handleSaveProduct} className="space-y-3">
            <input
              type="text"
              required
              value={pName}
              onChange={(e) => setPName(e.target.value)}
              placeholder="Nombre del producto"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              required
              value={pPres}
              onChange={(e) => setPPres(e.target.value)}
              placeholder="Presentación (ej. 200 unidades)"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-secondary">
                  Precio venta (USD)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={pSale}
                  onChange={(e) => setPSale(e.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-secondary">
                  Costo mayorista (privado)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={pCost}
                  onChange={(e) => setPCost(e.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex gap-4 text-xs text-ocean dark:text-slate-200">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={pInStock}
                  onChange={(e) => setPInStock(e.target.checked)}
                  className="h-4 w-4 accent-mint"
                />
                Disponible (en stock)
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={pActive}
                  onChange={(e) => setPActive(e.target.checked)}
                  className="h-4 w-4 accent-mint"
                />
                Visible en catálogo
              </label>
            </div>

            <HiddenBusinessTypesPicker
              selected={pHiddenTypes}
              onToggle={(type) =>
                setPHiddenTypes((prev) =>
                  prev.includes(type)
                    ? prev.filter((t) => t !== type)
                    : [...prev, type]
                )
              }
            />

            {prodError && (
              <p className="text-xs font-medium text-red-600">{prodError}</p>
            )}

            <Button type="submit" variant="primary" size="lg" fullWidth disabled={prodBusy}>
              {prodBusy ? "Guardando..." : "Guardar cambios"}
            </Button>
          </form>
        )}
      </BottomSheet>

      {/* MODAL: NUEVO PRODUCTO */}
      <BottomSheet
        open={newProdOpen}
        onClose={() => setNewProdOpen(false)}
        title="Agregar nuevo producto"
      >
        <form onSubmit={handleCreateProduct} className="space-y-2.5">
          <div className="grid grid-cols-3 gap-2">
            <input
              type="text"
              value={npSku}
              onChange={(e) => setNpSku(e.target.value)}
              placeholder="SKU (opc.)"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              required
              value={npName}
              onChange={(e) => setNpName(e.target.value)}
              placeholder="Nombre producto *"
              className="col-span-2 h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          <select
            value={npCategory}
            onChange={(e) => setNpCategory(e.target.value)}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            value={npPres}
            onChange={(e) => setNpPres(e.target.value)}
            placeholder="Presentación (ej. Bulto 200 unidades) *"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              step="0.01"
              min="0"
              required
              value={npSale}
              onChange={(e) => setNpSale(e.target.value)}
              placeholder="Precio venta USD *"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <input
              type="number"
              step="0.01"
              min="0"
              value={npCost}
              onChange={(e) => setNpCost(e.target.value)}
              placeholder="Costo mayorista USD"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          <input
            type="text"
            value={npDesc}
            onChange={(e) => setNpDesc(e.target.value)}
            placeholder="Nota o descripción (opcional)"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <HiddenBusinessTypesPicker
            selected={npHiddenTypes}
            onToggle={(type) =>
              setNpHiddenTypes((prev) =>
                prev.includes(type)
                  ? prev.filter((t) => t !== type)
                  : [...prev, type]
              )
            }
          />
          {npError && <p className="text-xs font-medium text-red-600">{npError}</p>}
          <Button type="submit" variant="primary" size="lg" fullWidth disabled={npBusy}>
            {npBusy ? "Creando..." : "Crear producto"}
          </Button>
        </form>
      </BottomSheet>

      {/* MODAL: CONFIGURAR COMERCIO */}
      <BottomSheet
        open={Boolean(configClient)}
        onClose={() => setConfigClientId(null)}
        title={configClient?.business_name ?? "Configurar comercio"}
        subtitle={
          configClient
            ? [configClient.contact_name, configClient.phone]
                .filter(Boolean)
                .join(" · ") || "Ajustes rápidos del comercio"
            : undefined
        }
      >
        {configClient &&
          (() => {
            const hasAccount = Boolean(configClient.user_id);
            const configRegisterUrl = !hasAccount
              ? buildBusinessRegisterUrl(appOrigin, configClient)
              : null;
            const configInviteWaUrl = configRegisterUrl
              ? buildInviteWhatsappUrl(
                  configClient,
                  configRegisterUrl,
                  supplier.name
                )
              : null;
            const activeFollowup = followupsByClientId.get(configClient.id);

            return (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="config-client-type"
                    className="block text-xs font-bold text-ocean dark:text-slate-100"
                  >
                    Tipo de comercio (catálogo recomendado)
                  </label>
                  <select
                    id="config-client-type"
                    disabled={updatingClientTypeId === configClient.id}
                    value={normalizeB2BBusinessType(configClient.business_type)}
                    onChange={(e) =>
                      handleClientTypeChange(
                        configClient.id,
                        normalizeB2BBusinessType(e.target.value)
                      )
                    }
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-ocean focus:border-mint focus:outline-none disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    {B2B_BUSINESS_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="config-client-rate"
                    className="block text-xs font-bold text-ocean dark:text-slate-100"
                  >
                    Tasa de cambio asignada
                  </label>
                  <select
                    id="config-client-rate"
                    disabled={updatingClientRateId === configClient.id}
                    value={configRateType}
                    onChange={(e) => {
                      const nextRate = normalizeB2BRateType(e.target.value);
                      setConfigRateType(nextRate);
                      setConfigRateError(null);
                      if (nextRate !== "CUSTOM") {
                        void handleClientRateChange(configClient.id, nextRate);
                      }
                    }}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-ocean focus:border-mint focus:outline-none disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    {B2B_RATE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  {configRateType === "CUSTOM" && (
                    <form
                      onSubmit={handleSaveConfigCustomRate}
                      className="flex items-center gap-2"
                    >
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={configCustomRate}
                        onChange={(e) => setConfigCustomRate(e.target.value)}
                        placeholder="Ej. 52.50 Bs/$"
                        aria-label="Tasa personalizada en Bs"
                        className="h-10 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                      <Button
                        type="submit"
                        variant="primary"
                        size="sm"
                        disabled={updatingClientRateId === configClient.id}
                      >
                        {updatingClientRateId === configClient.id
                          ? "Guardando..."
                          : "Guardar"}
                      </Button>
                    </form>
                  )}

                  {configRateError && (
                    <p className="text-xs font-medium text-red-600 dark:text-red-400">
                      {configRateError}
                    </p>
                  )}
                </div>

                <div className="space-y-2 border-t border-slate-200/70 pt-3 dark:border-slate-800">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-secondary">
                    Acciones del comercio
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const targetId = configClient.id;
                        setConfigClientId(null);
                        openRemindersSheet("seguimientos", targetId);
                      }}
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                    >
                      <CalendarClock className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
                      <span>
                        {activeFollowup?.active
                          ? `Seguimiento c/${activeFollowup.frequency_days}d`
                          : "Seguimiento WA"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const target = {
                          clientId: configClient.id,
                          clientName: configClient.business_name,
                          initialAddress: configClient.address ?? "",
                        };
                        setConfigClientId(null);
                        setPinTarget(target);
                      }}
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                    >
                      <MapPin className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
                      <span>Fijar pin GPS</span>
                    </button>
                  </div>

                  {!hasAccount && configRegisterUrl && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyRegisterLink(configClient.id, configRegisterUrl)
                        }
                        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                      >
                        {copiedKey === configClient.id ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            <span>Link copiado</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5 text-secondary" />
                            <span>Copiar link</span>
                          </>
                        )}
                      </button>

                      {configInviteWaUrl && (
                        <a
                          href={configInviteWaUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-mint px-3 text-xs font-bold text-ink hover:bg-mint-hover"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span>Invitar WhatsApp</span>
                        </a>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
      </BottomSheet>

      <BusinessGpsDispatch
        supplierId={supplier.id}
        pinTarget={pinTarget}
        onClosePin={() => setPinTarget(null)}
        navTarget={navTarget}
        onCloseNav={() => setNavTarget(null)}
        onOpenNav={(next) => setNavTarget(next)}
      />

      <BusinessRemindersSheet
        open={remindersOpen}
        onClose={() => setRemindersOpen(false)}
        supplier={supplier}
        orders={orders}
        clients={clients}
        products={products}
        followups={followupList}
        onFollowupsChange={setFollowupList}
        initialTab={remindersInitialTab}
        preselectedClientId={remindersClientId}
        tasaBcvUsd={rateSnapshot.tasaBcv}
        tasaBcvEur={rateSnapshot.tasaBcvEur}
        rateMode="USD"
      />

      {canManageTeam && (
        <BusinessTeamSheet
          open={teamOpen}
          onClose={() => setTeamOpen(false)}
          supplierId={supplier.id}
          supplierName={supplier.name}
          currentUserId={currentUserId}
          members={teamMembers}
        />
      )}

      <BusinessQuoteEditorSheet
        order={quoteOrder}
        supplierId={supplier.id}
        supplierName={supplier.name}
        products={products}
        ivaPct={Number(supplier.default_iva_pct ?? 16)}
        rateSnapshot={rateSnapshot}
        onClose={() => setQuoteOrder(null)}
        onSaved={() => router.refresh()}
      />

      <BusinessAdvancedRatesSheet
        open={advancedRatesOpen}
        onClose={() => setAdvancedRatesOpen(false)}
        supplierId={supplier.id}
        snapshot={rateSnapshot}
        onSnapshotUpdated={(next) => {
          setRateSnapshot(next);
          router.refresh();
        }}
      />

      <ProductImageLightbox
        product={previewProduct}
        onClose={() => setPreviewProduct(null)}
      />
    </div>
  );
}
