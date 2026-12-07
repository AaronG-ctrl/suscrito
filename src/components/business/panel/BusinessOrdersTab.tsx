"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BellRing,
  Check,
  ClipboardEdit,
  DollarSign,
  MessageCircle,
  Navigation,
  Plus,
  Search,
  X,
} from "lucide-react";
import {
  recordB2BClientPaymentAction,
  updateB2BOrderDeliveryStatusAction,
} from "@/app/business/panel/actions";
import { BusinessRateSelector } from "@/components/business/BusinessRateSelector";
import { Badge } from "@/components/ui/Badge";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  formatB2BAppliedRate,
  normalizeB2BRateType,
  resolveB2BRateValue,
  type B2BRateSnapshot,
  type B2BRateType,
} from "@/lib/b2bRates";
import { buildB2BQuoteWhatsappText } from "@/lib/b2bWhatsapp";
import { formatBs, formatUsd, roundMoney, usdToBs } from "@/lib/pricing";
import {
  B2B_DELIVERY_STATUS_META,
  formatB2BOrderNumber,
  B2B_PAYMENT_METHOD_LABELS,
  B2B_PAYMENT_MODALITY_LABELS,
  B2B_PAYMENT_STATUS_META,
  isB2BOrderBillable,
  type B2BClient,
  type B2BDeliveryStatus,
  type B2BPaymentMethod,
  type B2BSupplier,
} from "@/types/business";
import {
  STANDARD_DELIVERY_STATUSES,
  buildClientWhatsappUrl,
  formatDateShort,
  normalizeText,
  type OrderFilter,
  type PanelOrderRow,
} from "./panelShared";

interface BusinessOrdersTabProps {
  supplier: B2BSupplier;
  orders: PanelOrderRow[];
  clients: B2BClient[];
  rateSnapshot: B2BRateSnapshot;
  appOrigin: string;
  remindersAlertCount: number;
  gpsStartingId: string | null;
  onOpenReminders: () => void;
  onOpenCreateOrder: () => void;
  onOpenQuote: (order: PanelOrderRow) => void;
  onStartGps: (order: PanelOrderRow) => void;
}

export function BusinessOrdersTab({
  supplier,
  orders,
  clients,
  rateSnapshot,
  appOrigin,
  remindersAlertCount,
  gpsStartingId,
  onOpenReminders,
  onOpenCreateOrder,
  onOpenQuote,
  onStartGps,
}: BusinessOrdersTabProps) {
  const router = useRouter();
  const [orderFilter, setOrderFilter] = useState<OrderFilter>("TODOS");
  const [orderQuery, setOrderQuery] = useState("");
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);

  const [paymentOrder, setPaymentOrder] = useState<PanelOrderRow | null>(null);
  const [payAmountUsd, setPayAmountUsd] = useState("");
  const [payRateType, setPayRateType] = useState<B2BRateType>("USD");
  const [payCustomRate, setPayCustomRate] = useState("");
  const [payMethod, setPayMethod] = useState<B2BPaymentMethod>("PAGO_MOVIL");
  const [payReference, setPayReference] = useState("");
  const [payNotes, setPayNotes] = useState("");
  const [payBusy, setPayBusy] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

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
        `${formatB2BOrderNumber(o.order_number)} #${o.order_number} ${o.order_number} ${o.client?.business_name ?? ""} ${o.client?.phone ?? ""} ${itemsHay}`
      );
      return hay.includes(q);
    });
  }, [orders, orderFilter, orderQuery]);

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

  return (
    <>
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
              onClick={onOpenReminders}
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
              onClick={onOpenCreateOrder}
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
            Agrega primero al menos un comercio en la pestaña{" "}
            <strong>Comercios</strong> para poder cargarle pedidos manualmente desde aquí.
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
                      ivaPct: Number(
                        order.iva_pct ?? supplier.default_iva_pct ?? 16
                      ),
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
                    `Hola ${order.client?.business_name ?? ""}, recibimos tu solicitud de presupuesto ${formatB2BOrderNumber(order.order_number)} en ${supplier.name}. En breve te confirmamos los precios.`
                  )
                : buildClientWhatsappUrl(
                    order.client?.phone,
                    `Hola ${order.client?.business_name ?? ""}, te escribimos de ${supplier.name} sobre tu Pedido ${formatB2BOrderNumber(order.order_number)}. Total: ${formatUsd(order.total_usd)} · Abonado: ${formatUsd(order.paid_usd)} · Saldo pendiente: ${formatUsd(balanceUsd)}.`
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
                          {formatB2BOrderNumber(order.order_number)} ·{" "}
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
                        {order.payment_modality === "CREDITO" &&
                        order.due_date &&
                        balanceUsd > 0
                          ? ` · Vence ${formatDateShort(order.due_date)}`
                          : ""}
                        {!isToQuote && formatB2BAppliedRate(order)
                          ? ` · ${formatB2BAppliedRate(order)}`
                          : ""}
                      </p>
                      {order.notes && (
                        <p className="mt-0.5 text-[11px] font-medium text-ocean dark:text-slate-200">
                          {order.notes}
                        </p>
                      )}
                      {order.items.length === 0 &&
                        !isToQuote &&
                        order.includes_iva && (
                          <p className="mt-0.5 text-[11px] text-secondary">
                            Base {formatUsd(order.subtotal_usd)} + IVA (
                            {Number(order.iva_pct).toFixed(0)}%){" "}
                            {formatUsd(order.iva_amount_usd)}
                          </p>
                        )}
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
                          onClick={() => onOpenQuote(order)}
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
                            onClick={() => onStartGps(order)}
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

      {/* MODAL: REGISTRAR ABONO DE CLIENTE */}
      <BottomSheet
        open={Boolean(paymentOrder)}
        onClose={() => setPaymentOrder(null)}
        title={
          paymentOrder
            ? `Registrar abono · Pedido ${formatB2BOrderNumber(paymentOrder.order_number)}`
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
                Number.isFinite(parsedCustom) && parsedCustom > 0
                  ? parsedCustom
                  : null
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
                onChange={(e) =>
                  setPayMethod(e.target.value as B2BPaymentMethod)
                }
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

            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              disabled={payBusy}
            >
              <Check className="h-4 w-4" />
              {payBusy ? "Guardando abono..." : "Confirmar abono"}
            </Button>
          </form>
        )}
      </BottomSheet>
    </>
  );
}
