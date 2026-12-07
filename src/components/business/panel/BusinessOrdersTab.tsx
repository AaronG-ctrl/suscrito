"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Calendar,
  Clock,
  MessageCircle,
  Navigation,
  Plus,
  Search,
  X,
} from "lucide-react";
import { updateB2BOrderDeliveryStatusAction } from "@/app/business/panel/actions";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  addDaysToIsoDate,
  buildFollowupOutboxFeed,
  buildHumanFollowupMessage,
  buildHumanInvoiceFollowupMessage,
  getCaracasTodayIso,
  type OutboxItem,
} from "@/lib/b2bFollowups";
import {
  formatB2BAppliedRate,
  resolveB2BRateValue,
  type B2BRateSnapshot,
} from "@/lib/b2bRates";
import { buildB2BQuoteWhatsappText } from "@/lib/b2bWhatsapp";
import { formatUsd, roundMoney } from "@/lib/pricing";
import {
  B2B_DELIVERY_STATUS_META,
  B2B_PAYMENT_MODALITY_LABELS,
  B2B_PAYMENT_STATUS_META,
  formatB2BOrderNumber,
  type B2BClient,
  type B2BClientFollowup,
  type B2BDeliveryStatus,
  type B2BSupplier,
} from "@/types/business";
import { BusinessClientPaymentSheet } from "./BusinessClientPaymentSheet";
import {
  BusinessFollowupFormSheet,
  type BusinessFollowupFormTarget,
} from "./BusinessFollowupFormSheet";
import {
  buildClientWhatsappUrl,
  formatDateShort,
  normalizeText,
  STANDARD_DELIVERY_STATUSES,
  type PanelOrderRow,
  type PanelProductRow,
} from "./panelShared";

type ActivityFilter = "TODO" | "COTIZACIONES" | "DESPACHOS" | "SEGUIMIENTOS";

interface BusinessOrdersTabProps {
  supplier: B2BSupplier;
  orders: PanelOrderRow[];
  clients: B2BClient[];
  products: PanelProductRow[];
  followups: B2BClientFollowup[];
  onFollowupsChange: (next: B2BClientFollowup[]) => void;
  rateSnapshot: B2BRateSnapshot;
  appOrigin: string;
  gpsStartingId: string | null;
  onOpenQuote: (order: PanelOrderRow) => void;
  onStartGps: (order: PanelOrderRow) => void;
}

function formatScheduleBadge(
  isoDate: string | null | undefined,
  createdAt: string,
  todayIso: string,
  tomorrowIso: string
): { label: string; variant: "danger" | "warning" | "info" | "neutral" } {
  const effectiveIso =
    isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate)
      ? isoDate
      : createdAt.slice(0, 10);

  if (effectiveIso < todayIso) {
    return { label: `Atrasado · ${formatDateShort(effectiveIso)}`, variant: "danger" };
  }
  if (effectiveIso === todayIso) {
    return { label: "Entrega: Hoy", variant: "warning" };
  }
  if (effectiveIso === tomorrowIso) {
    return { label: "Entrega: Mañana", variant: "info" };
  }
  return { label: `Entrega: ${formatDateShort(effectiveIso)}`, variant: "neutral" };
}

function formatAgeLabel(createdAt: string): string {
  const diffHours = Math.max(
    0,
    Math.floor((Date.now() - new Date(createdAt).getTime()) / 3_600_000)
  );
  if (diffHours < 1) return "Hace <1h";
  if (diffHours < 24) return `Hace ${diffHours}h`;
  const days = Math.floor(diffHours / 24);
  return `Hace ${days}d`;
}

export function BusinessOrdersTab({
  supplier,
  orders,
  clients,
  products,
  followups,
  onFollowupsChange,
  rateSnapshot,
  appOrigin,
  gpsStartingId,
  onOpenQuote,
  onStartGps,
}: BusinessOrdersTabProps) {
  const router = useRouter();
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>("TODO");
  const [query, setQuery] = useState("");
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [paymentSheet, setPaymentSheet] = useState<{
    clientId: string;
    orderId: string | null;
  } | null>(null);
  const [followupFormTarget, setFollowupFormTarget] =
    useState<BusinessFollowupFormTarget | null>(null);

  const todayIso = getCaracasTodayIso();
  const tomorrowIso = addDaysToIsoDate(todayIso, 1);

  const clientsById = useMemo(() => {
    const map = new Map<string, B2BClient>();
    for (const c of clients) map.set(c.id, c);
    return map;
  }, [clients]);

  const ordersByClientId = useMemo(() => {
    const map = new Map<string, PanelOrderRow[]>();
    for (const o of orders) {
      const list = map.get(o.client_id) ?? [];
      list.push(o);
      map.set(o.client_id, list);
    }
    return map;
  }, [orders]);

  const normalizedQuery = useMemo(() => normalizeText(query), [query]);

  function matchesOrderQuery(o: PanelOrderRow): boolean {
    if (!normalizedQuery) return true;
    const itemsHay = o.items
      .map((i) => `${i.product_name} ${i.presentation}`)
      .join(" ");
    const hay = normalizeText(
      `${formatB2BOrderNumber(o.order_number)} #${o.order_number} ${o.order_number} ${o.client?.business_name ?? ""} ${o.client?.phone ?? ""} ${o.notes ?? ""} ${itemsHay}`
    );
    return hay.includes(normalizedQuery);
  }

  // 1. Cotizaciones por hacer (POR_COTIZAR) — oldest first
  const toQuoteOrders = useMemo(() => {
    return orders
      .filter((o) => o.delivery_status === "POR_COTIZAR" && matchesOrderQuery(o))
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, normalizedQuery]);

  // 2. Despachos próximos / en progreso (RECIBIDO, PREPARANDO, EN_RUTA)
  // Chronological by scheduled_delivery_date (fallback created_at date), then oldest created_at first
  const dispatchOrders = useMemo(() => {
    return orders
      .filter(
        (o) =>
          (o.delivery_status === "RECIBIDO" ||
            o.delivery_status === "PREPARANDO" ||
            o.delivery_status === "EN_RUTA") &&
          matchesOrderQuery(o)
      )
      .sort((a, b) => {
        const dateA = a.scheduled_delivery_date || a.created_at.slice(0, 10);
        const dateB = b.scheduled_delivery_date || b.created_at.slice(0, 10);
        if (dateA !== dateB) return dateA.localeCompare(dateB);
        return a.created_at.localeCompare(b.created_at);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, normalizedQuery]);

  // 3a. Cotizados esperando respuesta del cliente (COTIZADO) — oldest first (inside Seguimientos)
  const quotedPendingOrders = useMemo(() => {
    return orders
      .filter((o) => o.delivery_status === "COTIZADO" && matchesOrderQuery(o))
      .sort((a, b) => {
        const refA = a.quoted_at || a.created_at;
        const refB = b.quoted_at || b.created_at;
        return refA.localeCompare(refB);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, normalizedQuery]);

  // 3b. Seguimientos de cobro y reposición
  const outboxItems = useMemo(() => {
    const resolved = resolveB2BRateValue("USD", rateSnapshot, null);
    const feed = buildFollowupOutboxFeed({
      supplierName: supplier.name,
      clients,
      orders,
      products,
      followups,
      activeRate: resolved.rateBs,
      rateLabel: resolved.shortLabel,
    });
    if (!normalizedQuery) return feed;
    return feed.filter((item) =>
      normalizeText(
        `${item.client.business_name} ${item.client.contact_name ?? ""} ${item.client.phone ?? ""} ${item.title} ${item.subtitle}`
      ).includes(normalizedQuery)
    );
  }, [
    supplier.name,
    clients,
    orders,
    products,
    followups,
    rateSnapshot,
    normalizedQuery,
  ]);

  const totalFollowupsCount = quotedPendingOrders.length + outboxItems.length;

  async function handleOrderStatusChange(
    orderId: string,
    deliveryStatus: B2BDeliveryStatus
  ) {
    setUpdatingOrderId(orderId);
    await updateB2BOrderDeliveryStatusAction({
      supplierId: supplier.id,
      orderId,
      deliveryStatus,
    });
    setUpdatingOrderId(null);
    router.refresh();
  }

  function buildOutboxWhatsappHref(item: OutboxItem): string | null {
    const clientRate = resolveB2BRateValue(
      item.client.preferred_rate_type,
      rateSnapshot,
      item.client.custom_rate_bs
    );
    const message =
      item.kind === "COBRO_FACTURA" && item.invoiceMeta
        ? buildHumanInvoiceFollowupMessage({
            supplierName: supplier.name,
            client: item.client,
            pendingUsd: item.invoiceMeta.pendingUsd,
            activeRate: clientRate.rateBs,
            rateLabel: clientRate.shortLabel,
            openOrders: item.invoiceMeta.openOrders,
            isOverdue: item.invoiceMeta.isOverdue,
            maxDaysDelivered: item.invoiceMeta.maxDaysDelivered,
            variantIndex: item.defaultVariantIndex,
          })
        : buildHumanFollowupMessage({
            supplierName: supplier.name,
            client: item.client,
            habitualProducts: item.orderMeta?.habitualProducts,
            complementaryProducts: item.orderMeta?.complementaryProducts,
            daysSinceLastOrder: item.orderMeta?.daysSinceLastOrder,
            customNote: item.orderMeta?.customNote,
            variantIndex: item.defaultVariantIndex,
          });

    return buildClientWhatsappUrl(item.client.phone, message);
  }

  const paymentTargetClient = useMemo(
    () =>
      paymentSheet ? clientsById.get(paymentSheet.clientId) ?? null : null,
    [clientsById, paymentSheet]
  );

  const showCotizaciones =
    activityFilter === "TODO" || activityFilter === "COTIZACIONES";
  const showDespachos =
    activityFilter === "TODO" || activityFilter === "DESPACHOS";
  const showSeguimientos =
    activityFilter === "TODO" || activityFilter === "SEGUIMIENTOS";

  const hasAnyVisible =
    (showCotizaciones && toQuoteOrders.length > 0) ||
    (showDespachos && dispatchOrders.length > 0) ||
    (showSeguimientos && totalFollowupsCount > 0);

  function renderOrderCard(
    order: PanelOrderRow,
    mode: "QUOTE" | "DISPATCH" | "QUOTED_FOLLOWUP"
  ) {
    const delMeta = B2B_DELIVERY_STATUS_META[order.delivery_status];
    const payMeta = B2B_PAYMENT_STATUS_META[order.payment_status];
    const balanceUsd = Math.max(
      0,
      roundMoney(Number(order.total_usd) - Number(order.paid_usd))
    );
    const orderLabel = formatB2BOrderNumber(order.order_number);
    const scheduleBadge = formatScheduleBadge(
      order.scheduled_delivery_date,
      order.created_at,
      todayIso,
      tomorrowIso
    );

    const clientWa =
      mode === "QUOTED_FOLLOWUP"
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
        : mode === "QUOTE"
        ? buildClientWhatsappUrl(
            order.client?.phone,
            `Hola ${order.client?.business_name ?? ""}, recibimos tu solicitud de presupuesto ${orderLabel} en ${supplier.name}. En breve te confirmamos los precios.`
          )
        : buildClientWhatsappUrl(
            order.client?.phone,
            `Hola ${order.client?.business_name ?? ""}, te escribimos de ${supplier.name} sobre tu Pedido ${orderLabel}. Total: ${formatUsd(order.total_usd)} · Abonado: ${formatUsd(order.paid_usd)} · Saldo pendiente: ${formatUsd(balanceUsd)}.`
          );

    return (
      <Card
        key={order.id}
        padding="md"
        className={`space-y-3 ${
          mode === "QUOTE"
            ? "border-amber-300/80 dark:border-amber-700/70"
            : mode === "QUOTED_FOLLOWUP"
            ? "border-mint/60 dark:border-mint/50"
            : ""
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-extrabold text-ocean dark:text-slate-100">
                {orderLabel} · {order.client?.business_name ?? "Comercio"}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] text-secondary">
                <Clock className="h-3 w-3" />
                {formatAgeLabel(
                  mode === "QUOTED_FOLLOWUP"
                    ? order.quoted_at || order.created_at
                    : order.created_at
                )}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-secondary">
              {order.includes_iva
                ? `Factura +${Number(order.iva_pct).toFixed(0)}% IVA`
                : "Nota de entrega"}{" "}
              · {B2B_PAYMENT_MODALITY_LABELS[order.payment_modality]}
              {mode !== "QUOTE" && formatB2BAppliedRate(order)
                ? ` · ${formatB2BAppliedRate(order)}`
                : ""}
            </p>
            {order.notes && (
              <p className="mt-0.5 text-[11px] font-medium text-ocean dark:text-slate-200">
                {order.notes}
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {mode === "DISPATCH" ? (
              <Badge variant={scheduleBadge.variant}>{scheduleBadge.label}</Badge>
            ) : order.scheduled_delivery_date ? (
              <Badge variant="info">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3 w-3" />
                  {formatScheduleBadge(
                    order.scheduled_delivery_date,
                    order.created_at,
                    todayIso,
                    tomorrowIso
                  ).label}
                </span>
              </Badge>
            ) : null}
            <Badge variant={delMeta.variant}>{delMeta.label}</Badge>
            {mode === "DISPATCH" && (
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
                  <span className="text-secondary">({item.presentation})</span>
                </span>
                {mode === "QUOTE" ? (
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
          </ul>
        )}

        {mode === "QUOTE" ? (
          <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
            Requiere cotización del equipo · El cliente aún no ve precios.
          </p>
        ) : mode === "QUOTED_FOLLOWUP" ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-secondary">
              Total presupuesto:{" "}
              <strong className="price text-ocean dark:text-slate-100">
                {formatUsd(order.total_usd)}
              </strong>
            </span>
            <span className="text-[11px] font-semibold text-ocean dark:text-mint">
              Esperando aprobación o rechazo del cliente
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap gap-3 text-xs text-secondary">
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
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5 dark:border-slate-800">
          {mode !== "DISPATCH" ? (
            <button
              type="button"
              disabled={updatingOrderId === order.id}
              onClick={() => handleOrderStatusChange(order.id, "CANCELADO")}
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

          <div className="flex flex-wrap items-center gap-1.5">
            {mode !== "DISPATCH" && (
              <Button
                variant={mode === "QUOTE" ? "primary" : "outline"}
                size="sm"
                onClick={() => onOpenQuote(order)}
              >
                {mode === "QUOTE" ? "Cotizar ahora" : "Editar cotización"}
              </Button>
            )}

            {mode === "DISPATCH" && (
              <Button
                variant="outline"
                size="sm"
                disabled={gpsStartingId === order.id}
                onClick={() => onStartGps(order)}
              >
                <Navigation className="h-3.5 w-3.5" />
                {gpsStartingId === order.id ? "Cargando..." : "Ruta GPS"}
              </Button>
            )}

            {mode === "DISPATCH" && balanceUsd > 0 && (
              <Button
                variant="primary"
                size="sm"
                onClick={() =>
                  setPaymentSheet({
                    clientId: order.client_id,
                    orderId: order.id,
                  })
                }
              >
                Abonar
              </Button>
            )}

            {clientWa && (
              <a
                href={clientWa}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-500/40 px-2.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/30"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                {mode === "QUOTED_FOLLOWUP" ? "Recordar" : "WhatsApp"}
              </a>
            )}
          </div>
        </div>
      </Card>
    );
  }

  return (
    <>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[190px] flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-secondary"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar en actividad por comercio, #pedido o producto..."
              aria-label="Buscar en actividad"
              className="h-9 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-8 text-xs text-ocean placeholder:text-slate-400 focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Limpiar búsqueda"
                className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-secondary hover:bg-slate-100 hover:text-ocean dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <Button
            variant="primary"
            size="sm"
            onClick={() => setFollowupFormTarget({ mode: "create" })}
            disabled={clients.length === 0}
          >
            <Plus className="h-3.5 w-3.5" />
            Seguimiento
          </Button>
        </div>

        <div
          role="tablist"
          aria-label="Filtros de actividad"
          className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {(
            [
              { id: "TODO", label: "Todo", count: 0 },
              {
                id: "COTIZACIONES",
                label: "Cotizaciones",
                count: toQuoteOrders.length,
              },
              {
                id: "DESPACHOS",
                label: "Despachos",
                count: dispatchOrders.length,
              },
              {
                id: "SEGUIMIENTOS",
                label: "Seguimientos",
                count: totalFollowupsCount,
              },
            ] as Array<{ id: ActivityFilter; label: string; count: number }>
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={activityFilter === f.id}
              onClick={() => setActivityFilter(f.id)}
              className={`touch-manipulation inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors ${
                activityFilter === f.id
                  ? "border-mint bg-mint font-bold text-ink"
                  : "border-slate-200 bg-white font-medium text-secondary hover:border-slate-300 hover:text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              <span>{f.label}</span>
              {f.count > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                    activityFilter === f.id
                      ? "bg-ink/10 text-ink"
                      : "bg-slate-100 text-ocean dark:bg-slate-800 dark:text-slate-200"
                  }`}
                >
                  {f.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {!hasAnyVisible ? (
          <Card padding="md" className="space-y-2.5 text-center text-sm text-secondary">
            <p>
              {query
                ? `No hay acciones que coincidan con "${query}".`
                : "No hay acciones pendientes en esta vista. Para crear pedidos o ver facturas históricas, entra en Comercios."}
            </p>
            {(query || activityFilter !== "TODO") && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setActivityFilter("TODO");
                }}
                className="inline-flex h-8 items-center justify-center rounded-lg border border-slate-200 px-3 text-xs font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                Ver toda la actividad
              </button>
            )}
          </Card>
        ) : (
          <div className="space-y-4">
            {showCotizaciones && toQuoteOrders.length > 0 && (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-extrabold uppercase tracking-wide text-ocean dark:text-slate-200">
                    Cotizaciones por hacer ({toQuoteOrders.length})
                  </h2>
                  <span className="text-[11px] text-secondary">
                    Más antiguas primero
                  </span>
                </div>
                <div className="space-y-2.5">
                  {toQuoteOrders.map((o) => renderOrderCard(o, "QUOTE"))}
                </div>
              </section>
            )}

            {showDespachos && dispatchOrders.length > 0 && (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-extrabold uppercase tracking-wide text-ocean dark:text-slate-200">
                    Despachos próximos ({dispatchOrders.length})
                  </h2>
                  <span className="text-[11px] text-secondary">
                    Orden cronológico
                  </span>
                </div>
                <div className="space-y-2.5">
                  {dispatchOrders.map((o) => renderOrderCard(o, "DISPATCH"))}
                </div>
              </section>
            )}

            {showSeguimientos && totalFollowupsCount > 0 && (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-extrabold uppercase tracking-wide text-ocean dark:text-slate-200">
                    Seguimientos ({totalFollowupsCount})
                  </h2>
                </div>

                {quotedPendingOrders.length > 0 && (
                  <div className="space-y-2.5">
                    {quotedPendingOrders.map((o) =>
                      renderOrderCard(o, "QUOTED_FOLLOWUP")
                    )}
                  </div>
                )}

                {outboxItems.length > 0 && (
                  <div className="space-y-2">
                    {outboxItems.map((item) => {
                      const waHref = buildOutboxWhatsappHref(item);
                      return (
                        <Card key={item.id} padding="sm" className="space-y-2">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-sm font-extrabold text-ocean dark:text-slate-100">
                                  {item.client.business_name}
                                </span>
                                <span className="text-xs font-semibold text-secondary">
                                  · {item.title}
                                </span>
                              </div>
                              <p className="text-xs text-secondary">
                                {item.subtitle}
                              </p>
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              {waHref && (
                                <a
                                  href={waHref}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-mint px-2.5 text-xs font-bold text-ink hover:bg-mint-hover"
                                >
                                  <MessageCircle className="h-3.5 w-3.5" />
                                  WhatsApp
                                </a>
                              )}
                              {item.kind === "COBRO_FACTURA" ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPaymentSheet({
                                      clientId: item.client.id,
                                      orderId: null,
                                    })
                                  }
                                  className="inline-flex h-8 items-center rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
                                >
                                  Abonar
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setFollowupFormTarget({
                                      mode: "edit",
                                      client: item.client,
                                      followup: item.followup ?? null,
                                      suggestion: item.suggestion ?? null,
                                    })
                                  }
                                  className="inline-flex h-8 items-center rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
                                >
                                  Editar
                                </button>
                              )}
                            </div>
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </div>

      <BusinessClientPaymentSheet
        open={Boolean(paymentTargetClient)}
        supplierId={supplier.id}
        client={paymentTargetClient}
        clientOrders={
          paymentTargetClient
            ? ordersByClientId.get(paymentTargetClient.id) ?? []
            : []
        }
        initialOrderId={paymentSheet?.orderId ?? null}
        rateSnapshot={rateSnapshot}
        onClose={() => setPaymentSheet(null)}
        onSaved={() => {
          setPaymentSheet(null);
          router.refresh();
        }}
      />

      <BusinessFollowupFormSheet
        open={Boolean(followupFormTarget)}
        target={followupFormTarget}
        supplierId={supplier.id}
        clients={clients}
        followups={followups}
        onClose={() => setFollowupFormTarget(null)}
        onFollowupsChange={(next) => {
          onFollowupsChange(next);
          router.refresh();
        }}
      />
    </>
  );
}
