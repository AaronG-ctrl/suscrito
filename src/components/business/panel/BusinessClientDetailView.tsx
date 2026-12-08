"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CalendarClock,
  CreditCard,
  MessageCircle,
  Navigation,
  Plus,
  SlidersHorizontal,
} from "lucide-react";
import { updateB2BOrderDeliveryStatusAction } from "@/app/business/panel/actions";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { formatFollowupFrequencyShort } from "@/lib/b2bFollowups";
import { formatB2BAppliedRate, getB2BRateMeta, normalizeB2BRateType } from "@/lib/b2bRates";
import {
  buildB2BQuoteWhatsappText,
  resolveClientBusinessUrl,
} from "@/lib/b2bWhatsapp";
import { stripGpsFromAddress } from "@/lib/geo";
import { formatBs, formatUsd, roundMoney } from "@/lib/pricing";
import {
  B2B_BUSINESS_TYPE_SHORT_LABELS,
  B2B_PAYMENT_METHOD_LABELS,
  B2B_PAYMENT_MODALITY_LABELS,
  B2B_PAYMENT_STATUS_META,
  formatB2BOrderNumber,
  isB2BOrderBillable,
  normalizeB2BBusinessType,
  type B2BClient,
  type B2BClientFollowup,
  type B2BDeliveryStatus,
  type B2BSupplier,
} from "@/types/business";
import {
  buildBusinessMagicAccessUrl,
  buildBusinessRegisterUrl,
  buildClientWhatsappUrl,
  buildInviteWhatsappUrl,
  formatDateShort,
  type PanelOrderRow,
} from "./panelShared";

type ClientInvoiceFilter = "TODAS" | "POR_COBRAR" | "PAGADAS";
type ClientDetailSection = "FACTURAS" | "ABONOS";

interface BusinessClientDetailViewProps {
  supplier: B2BSupplier;
  client: B2BClient;
  clientOrders: PanelOrderRow[];
  pendingUsd: number;
  followup?: B2BClientFollowup;
  appOrigin: string;
  gpsStartingId: string | null;
  onBack: () => void;
  onOpenPayment: (orderId?: string | null) => void;
  onOpenCreateOrder: () => void;
  onOpenConfig: () => void;
  onOpenReminders: () => void;
  onOpenQuote: (order: PanelOrderRow) => void;
  onStartGps: (order: PanelOrderRow) => void;
}

export function BusinessClientDetailView({
  supplier,
  client,
  clientOrders,
  pendingUsd,
  followup,
  appOrigin,
  gpsStartingId,
  onBack,
  onOpenPayment,
  onOpenCreateOrder,
  onOpenConfig,
  onOpenReminders,
  onOpenQuote,
  onStartGps,
}: BusinessClientDetailViewProps) {
  const router = useRouter();
  const [section, setSection] = useState<ClientDetailSection>("FACTURAS");
  const [filter, setFilter] = useState<ClientInvoiceFilter>("TODAS");
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);

  const hasAccount = Boolean(client.user_id);
  const businessType = normalizeB2BBusinessType(client.business_type);
  const rateType = normalizeB2BRateType(client.preferred_rate_type);
  const rateMeta = getB2BRateMeta(rateType);
  const rateLabel =
    rateType === "CUSTOM" && client.custom_rate_bs
      ? `${rateMeta.shortLabel} (${Number(client.custom_rate_bs).toFixed(2)} Bs)`
      : rateMeta.shortLabel;

  const clientAccessUrl = client.access_token
    ? buildBusinessMagicAccessUrl(appOrigin, client.access_token)
    : buildBusinessRegisterUrl(appOrigin, client);
  const inviteWaUrl = !hasAccount
    ? buildInviteWhatsappUrl(client, clientAccessUrl, supplier.name)
    : null;

  const sortedOrders = useMemo(() => {
    return [...clientOrders].sort((a, b) => a.order_number - b.order_number);
  }, [clientOrders]);

  const clientPayments = useMemo(() => {
    return clientOrders
      .flatMap((o) =>
        (o.payments ?? []).map((p) => ({
          ...p,
          order_number: o.order_number,
        }))
      )
      .sort(
        (a, b) =>
          new Date(b.paid_at).getTime() - new Date(a.paid_at).getTime()
      );
  }, [clientOrders]);

  const filteredOrders = useMemo(() => {
    return sortedOrders.filter((o) => {
      if (filter === "POR_COBRAR") {
        return (
          isB2BOrderBillable(o) &&
          roundMoney(Number(o.total_usd) - Number(o.paid_usd)) > 0.01
        );
      }
      if (filter === "PAGADAS") {
        return o.payment_status === "PAGADO";
      }
      return true;
    });
  }, [sortedOrders, filter]);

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

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Comercios
        </button>

        <span className="text-xs font-medium text-secondary">
          {clientOrders.length}{" "}
          {clientOrders.length === 1 ? "factura / pedido" : "facturas / pedidos"}
        </span>
      </div>

      <Card padding="md" className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="text-base font-extrabold text-ocean dark:text-slate-100">
                {client.business_name}
              </h2>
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
              <p className="text-[11px] text-secondary">
                {stripGpsFromAddress(client.address)}
              </p>
            )}
            <p className="text-[11px] text-secondary">
              {B2B_BUSINESS_TYPE_SHORT_LABELS[businessType]} · Tasa: {rateLabel}
              {followup?.active
                ? ` · Seguimiento ${formatFollowupFrequencyShort(followup.frequency_days)}`
                : ""}
            </p>
          </div>

          <div className="shrink-0 text-right">
            <p className="text-[10px] font-semibold text-secondary">
              Saldo pendiente
            </p>
            <p
              className={`price text-lg font-extrabold ${
                pendingUsd > 0
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-emerald-600"
              }`}
            >
              {formatUsd(pendingUsd)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-3 dark:border-slate-800">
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
              onClick={onOpenReminders}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <CalendarClock className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
              <span>
                {followup?.active
                  ? formatFollowupFrequencyShort(followup.frequency_days)
                  : "Seguimiento"}
              </span>
            </button>
          )}

          {pendingUsd > 0 && (
            <button
              type="button"
              onClick={() => onOpenPayment(null)}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-500/40 px-2.5 text-xs font-semibold text-amber-700 hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-950/30"
            >
              <CreditCard className="h-3.5 w-3.5" />
              <span>Abono</span>
            </button>
          )}

          <Button
            variant="outline"
            size="sm"
            className="h-8"
            onClick={onOpenCreateOrder}
          >
            <Plus className="h-3.5 w-3.5" />
            Pedido
          </Button>

          <button
            type="button"
            onClick={onOpenConfig}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
            Ajustes
          </button>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-slate-800">
        <button
          type="button"
          onClick={() => setSection("FACTURAS")}
          className={`h-8 rounded-lg text-xs transition-colors ${
            section === "FACTURAS"
              ? "bg-white font-bold text-ocean shadow-sm dark:bg-slate-900 dark:text-slate-100"
              : "font-medium text-secondary hover:text-ocean dark:text-slate-300 dark:hover:text-white"
          }`}
        >
          Facturas ({sortedOrders.length})
        </button>
        <button
          type="button"
          onClick={() => setSection("ABONOS")}
          className={`h-8 rounded-lg text-xs transition-colors ${
            section === "ABONOS"
              ? "bg-white font-bold text-ocean shadow-sm dark:bg-slate-900 dark:text-slate-100"
              : "font-medium text-secondary hover:text-ocean dark:text-slate-300 dark:hover:text-white"
          }`}
        >
          Historial de abonos ({clientPayments.length})
        </button>
      </div>

      {section === "FACTURAS" && (
        <div
          role="tablist"
          aria-label="Filtros de facturas del comercio"
          className="flex gap-1.5 overflow-x-auto pb-0.5"
        >
          {(
            [
              { id: "TODAS", label: `Todas (${sortedOrders.length})` },
              { id: "POR_COBRAR", label: "Por cobrar" },
              { id: "PAGADAS", label: "Pagadas" },
            ] as Array<{ id: ClientInvoiceFilter; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filter === tab.id}
              onClick={() => setFilter(tab.id)}
              className={`touch-manipulation shrink-0 rounded-full border px-3 py-1 text-xs transition-colors ${
                filter === tab.id
                  ? "border-mint bg-mint font-bold text-ink"
                  : "border-slate-200 bg-white font-medium text-secondary hover:border-slate-300 hover:text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {section === "ABONOS" ? (
        clientPayments.length === 0 ? (
          <Card padding="md" className="text-center text-xs text-secondary">
            No hay abonos registrados para {client.business_name}.
          </Card>
        ) : (
          <div className="space-y-2">
            {clientPayments.map((p) => (
              <Card key={p.id} padding="sm" className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-ocean dark:text-slate-100">
                      Abono a factura #{formatB2BOrderNumber(p.order_number)}
                    </p>
                    <p className="text-[11px] text-secondary">
                      {formatDateShort(p.paid_at)} ·{" "}
                      {B2B_PAYMENT_METHOD_LABELS[p.payment_method] ??
                        p.payment_method}
                      {p.reference ? ` · Ref: ${p.reference}` : ""}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="price text-sm font-extrabold text-emerald-600 dark:text-emerald-400">
                      +{formatUsd(p.amount_usd)}
                    </p>
                    {Number(p.amount_bs) > 0 && (
                      <p className="text-[10px] text-secondary">
                        {formatBs(Number(p.amount_bs))}
                      </p>
                    )}
                  </div>
                </div>
                {p.notes && (
                  <p className="text-[11px] text-secondary">{p.notes}</p>
                )}
              </Card>
            ))}
          </div>
        )
      ) : filteredOrders.length === 0 ? (
        <Card padding="md" className="text-center text-xs text-secondary">
          No hay facturas en este filtro para {client.business_name}.
        </Card>
      ) : (
        <div className="space-y-3">
          {filteredOrders.map((order) => {
            const payMeta = B2B_PAYMENT_STATUS_META[order.payment_status];
            const isToQuote = order.delivery_status === "POR_COTIZAR";
            const isQuoted = order.delivery_status === "COTIZADO";
            const isQuoteStage = isToQuote || isQuoted;
            const isCanceled = order.delivery_status === "CANCELADO";
            const isDelivered = order.delivery_status === "ENTREGADO";
            const balanceUsd = Math.max(
              0,
              roundMoney(Number(order.total_usd) - Number(order.paid_usd))
            );
            const orderLabel = formatB2BOrderNumber(order.order_number);

            const clientWa = isQuoted
              ? buildClientWhatsappUrl(
                  client.phone,
                  buildB2BQuoteWhatsappText({
                    supplierName: supplier.name,
                    businessName: client.business_name,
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
                    accountUrl: resolveClientBusinessUrl({
                      origin: appOrigin,
                      client,
                      to: "cuenta",
                    }),
                  })
                )
              : isToQuote
              ? buildClientWhatsappUrl(
                  client.phone,
                  `Hola ${client.business_name}, recibimos tu solicitud de presupuesto ${orderLabel} en ${supplier.name}. En breve te confirmamos los precios.`
                )
              : buildClientWhatsappUrl(
                  client.phone,
                  `Hola ${client.business_name}, te escribimos de ${supplier.name} sobre tu Pedido ${orderLabel}. Total: ${formatUsd(order.total_usd)} · Abonado: ${formatUsd(order.paid_usd)} · Saldo pendiente: ${formatUsd(balanceUsd)}.`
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
                        {orderLabel}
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
                    {isCanceled ? (
                      <Badge variant="danger">Cancelado</Badge>
                    ) : isDelivered ? (
                      <>
                        <Badge variant="success">Entregado</Badge>
                        <Badge variant={payMeta.variant}>{payMeta.label}</Badge>
                      </>
                    ) : (
                      <Badge variant="warning">Pendiente</Badge>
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

                <div
                  className={`flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-2.5 dark:border-slate-800 ${
                    isQuoteStage ? "justify-between" : "justify-end"
                  }`}
                >
                  {isQuoteStage && (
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
                  )}

                  <div className="flex flex-wrap items-center gap-1.5">
                    {isQuoteStage && (
                      <Button
                        variant={isToQuote ? "primary" : "outline"}
                        size="sm"
                        onClick={() => onOpenQuote(order)}
                      >
                        {isToQuote ? "Cotizar ahora" : "Editar cotización"}
                      </Button>
                    )}

                    {(order.delivery_status === "RECIBIDO" ||
                      order.delivery_status === "PREPARANDO" ||
                      order.delivery_status === "EN_RUTA") && (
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

                    {isB2BOrderBillable(order) &&
                      order.payment_status !== "PAGADO" &&
                      balanceUsd > 0 && (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => onOpenPayment(order.id)}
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
                        WhatsApp
                      </a>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
