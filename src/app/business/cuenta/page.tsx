import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  Lock,
  Package,
  ReceiptText,
  RotateCcw,
  XCircle,
} from "lucide-react";
import {
  BusinessClientPayTrigger,
  type ClientOpenOrderOption,
  type SupplierPagoMovilInfo,
} from "@/components/business/BusinessClientPaySheet";
import { BusinessClientProfileButton } from "@/components/business/BusinessClientProfileButton";
import { BusinessLiveSync } from "@/components/business/BusinessLiveSync";
import { BusinessQuoteDecisionActions } from "@/components/business/BusinessQuoteDecisionActions";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import {
  calculateB2BOrderBalanceUsd,
  getDefaultB2BSupplier,
  getSupplierWhatsappChannels,
  getUserB2BContext,
} from "@/lib/business";
import { formatBs, formatUsd, roundMoney, usdToBs } from "@/lib/pricing";
import {
  formatB2BAppliedRate,
  normalizeB2BRateType,
  resolveB2BRateValue,
} from "@/lib/b2bRates";
import { getB2BRateSnapshot } from "@/lib/bcv";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  B2B_DELIVERY_STATUS_META,
  B2B_PAYMENT_METHOD_LABELS,
  B2B_PAYMENT_MODALITY_LABELS,
  B2B_PAYMENT_STATUS_META,
  formatB2BOrderNumber,
  isB2BOrderBillable,
  normalizeB2BBusinessType,
  type B2BClientPayment,
  type B2BOrder,
  type B2BOrderItem,
} from "@/types/business";

export const dynamic = "force-dynamic";

function formatShortDate(iso: string) {
  return new Intl.DateTimeFormat("es-VE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}

export default async function BusinessAccountPage() {
  const supplier = await getDefaultB2BSupplier();
  const [context, whatsappChannels, rateSnapshot] = await Promise.all([
    getUserB2BContext(supplier?.id ?? null),
    getSupplierWhatsappChannels(supplier),
    getB2BRateSnapshot(),
  ]);

  if (context.isSupplierMember && !context.isAdmin) {
    redirect("/business/panel");
  }

  if (!context.current && !context.clientProfile) {
    return (
      <Card padding="lg" className="space-y-4 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-mint/15 text-mint-hover dark:text-mint">
          <Lock className="h-6 w-6" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-extrabold text-ocean dark:text-slate-100">
            Estado de cuenta de tu comercio
          </h1>
          <p className="mx-auto max-w-md text-sm text-secondary">
            Inicia sesión para consultar exactamente cuánto debes, a qué pedido y productos corresponde cada monto y el historial de tus abonos.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <Link
            href="/login?redirect=/business/cuenta"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-mint px-5 text-sm font-bold text-ink transition-colors hover:bg-mint-hover"
          >
            Iniciar sesión
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/business/registro"
            className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 px-4 text-sm font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            Crear cuenta
          </Link>
        </div>
      </Card>
    );
  }

  const client = context.clientProfile;
  const supabase = context.current ? await createClient() : createAdminClient();

  let orders: B2BOrder[] = [];
  let itemsByOrder = new Map<string, B2BOrderItem[]>();
  let payments: B2BClientPayment[] = [];

  if (client) {
    const [{ data: orderRows }, { data: paymentRows }] = await Promise.all([
      supabase
        .from("b2b_orders")
        .select("*")
        .eq("client_id", client.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("b2b_client_payments")
        .select("*")
        .eq("client_id", client.id)
        .order("paid_at", { ascending: false })
        .limit(20),
    ]);

    orders = (orderRows ?? []) as B2BOrder[];
    payments = (paymentRows ?? []) as B2BClientPayment[];

    if (orders.length > 0) {
      const orderIds = orders.map((o) => o.id);
      const { data: itemRows } = await supabase
        .from("b2b_order_items")
        .select("*")
        .in("order_id", orderIds)
        .order("created_at", { ascending: true });

      for (const item of (itemRows ?? []) as B2BOrderItem[]) {
        const list = itemsByOrder.get(item.order_id) ?? [];
        list.push(item);
        itemsByOrder.set(item.order_id, list);
      }
    }
  }

  const activeOrders = orders.filter((o) => isB2BOrderBillable(o));
  const pendingQuoteOrders = orders.filter(
    (o) => o.delivery_status === "COTIZADO"
  );
  const historyOrders = orders.filter(
    (o) => o.delivery_status !== "COTIZADO"
  );
  const totalInvoicedUsd = roundMoney(
    activeOrders.reduce((acc, o) => acc + Number(o.total_usd || 0), 0)
  );
  const totalPaidUsd = roundMoney(
    activeOrders.reduce((acc, o) => acc + Number(o.paid_usd || 0), 0)
  );
  const totalPendingUsd = roundMoney(
    activeOrders.reduce(
      (acc, o) => acc + calculateB2BOrderBalanceUsd(o.total_usd, o.paid_usd),
      0
    )
  );

  const resolvedClientRate = client
    ? resolveB2BRateValue(
        normalizeB2BRateType(client.preferred_rate_type),
        rateSnapshot,
        client.custom_rate_bs
      )
    : null;
  const totalPendingBs =
    totalPendingUsd > 0 && resolvedClientRate && resolvedClientRate.rateBs > 0
      ? usdToBs(totalPendingUsd, resolvedClientRate.rateBs)
      : null;

  const openOrdersForPay: ClientOpenOrderOption[] = activeOrders
    .map((o) => ({
      id: o.id,
      order_number: o.order_number,
      total_usd: Number(o.total_usd || 0),
      paid_usd: Number(o.paid_usd || 0),
      balance_usd: calculateB2BOrderBalanceUsd(o.total_usd, o.paid_usd),
      created_at: o.created_at,
    }))
    .filter((o) => o.balance_usd > 0.009)
    .sort((a, b) => a.order_number - b.order_number);

  const supplierPagoMovil: SupplierPagoMovilInfo = {
    bank: supplier?.pago_movil_bank?.trim() || "Banco Provincial",
    phone: supplier?.pago_movil_phone?.trim() || "04123036279",
    document: supplier?.pago_movil_document?.trim() || "14518040",
    qrUrl: supplier?.pago_movil_qr_url ?? null,
  };

  const pendingReviewPayments = payments.filter(
    (p) => p.status === "EN_REVISION"
  );
  const orderNumberById = new Map<string, number>();
  for (const o of orders) {
    orderNumberById.set(o.id, o.order_number);
  }

  function renderOrderCard(order: B2BOrder) {
    if (!client) return null;
    const deliveryMeta = B2B_DELIVERY_STATUS_META[order.delivery_status];
    const paymentMeta = B2B_PAYMENT_STATUS_META[order.payment_status];
    const isToQuote = order.delivery_status === "POR_COTIZAR";
    const isQuoted = order.delivery_status === "COTIZADO";
    const isQuoteStage = isToQuote || isQuoted;
    const isRejected =
      order.delivery_status === "CANCELADO" && Boolean(order.client_rejected_at);
    const balanceUsd = calculateB2BOrderBalanceUsd(
      order.total_usd,
      order.paid_usd
    );
    const items = itemsByOrder.get(order.id) ?? [];
    const orderRateBs = Number(order.exchange_rate_bs || 0);
    const orderTotalBs =
      orderRateBs > 0 ? usdToBs(Number(order.total_usd || 0), orderRateBs) : null;

    return (
      <Card
        key={order.id}
        padding="md"
        className={`space-y-3 ${
          isQuoted ? "border-mint/60 ring-1 ring-mint/30 dark:border-mint/50" : ""
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold text-ocean dark:text-slate-100">
                Pedido {formatB2BOrderNumber(order.order_number)}
              </span>
              <span className="text-xs text-secondary">
                · {formatShortDate(order.created_at)}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-secondary">
              {order.includes_iva
                ? `Factura fiscal (+${Number(order.iva_pct).toFixed(0)}% IVA)`
                : "Nota de entrega (sin IVA)"}{" "}
              · {B2B_PAYMENT_MODALITY_LABELS[order.payment_modality]}
              {!isToQuote && formatB2BAppliedRate(order)
                ? ` · Tasa: ${formatB2BAppliedRate(order)}`
                : ""}
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <Badge variant={deliveryMeta.variant}>{deliveryMeta.label}</Badge>
            {!isQuoteStage && !isRejected && (
              <Badge variant={paymentMeta.variant}>{paymentMeta.label}</Badge>
            )}
          </div>
        </div>

        {items.length > 0 && (
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
            <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-secondary">
              <Package className="h-3.5 w-3.5" />
              Detalle de productos
            </p>
            <ul className="space-y-1.5 text-xs">
              {items.map((item) => (
                <li key={item.id} className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-ocean dark:text-slate-200">
                      {item.qty} × {item.product_name}{" "}
                      <span className="text-secondary">
                        ({item.presentation})
                      </span>
                    </span>
                    {isQuoted && (
                      <span className="block text-[11px] text-secondary">
                        {formatUsd(item.unit_price_usd)} c/u
                      </span>
                    )}
                  </div>

                  {isToQuote ? (
                    <span className="shrink-0 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                      Por cotizar
                    </span>
                  ) : (
                    <span className="price shrink-0 font-semibold text-ocean dark:text-slate-100">
                      {formatUsd(item.line_total_usd)}
                    </span>
                  )}
                </li>
              ))}
            </ul>

            {isQuoted && (
              <div className="mt-2.5 space-y-1 border-t border-slate-200/80 pt-2 text-xs dark:border-slate-800">
                {order.includes_iva && (
                  <>
                    <div className="flex justify-between text-secondary">
                      <span>Base imponible</span>
                      <span className="price font-semibold text-ocean dark:text-slate-100">
                        {formatUsd(order.subtotal_usd)}
                      </span>
                    </div>
                    <div className="flex justify-between text-secondary">
                      <span>IVA ({Number(order.iva_pct).toFixed(0)}%)</span>
                      <span className="price font-semibold text-ocean dark:text-slate-100">
                        +{formatUsd(order.iva_amount_usd)}
                      </span>
                    </div>
                  </>
                )}
                <div className="flex items-baseline justify-between pt-0.5">
                  <span className="font-bold text-ocean dark:text-slate-100">
                    Total presupuesto
                  </span>
                  <div className="text-right">
                    <span className="price text-sm font-extrabold text-ocean dark:text-slate-50">
                      {formatUsd(order.total_usd)}
                    </span>
                    {orderTotalBs !== null && (
                      <span className="price block text-[11px] text-secondary">
                        {formatBs(orderTotalBs)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {isQuoted && order.quote_notes && (
          <p className="rounded-xl border border-slate-200/80 bg-white px-3 py-2 text-xs text-secondary dark:border-slate-800 dark:bg-slate-900">
            <strong className="text-ocean dark:text-slate-100">
              Nota de {supplier?.name ?? "Insumos Fasano"}:
            </strong>{" "}
            {order.quote_notes}
          </p>
        )}

        {isToQuote ? (
          <div className="space-y-2">
            <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2.5 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-300">
              {supplier?.name ?? "Insumos Fasano"} está revisando tu solicitud para confirmar los precios.
            </div>
            <div className="flex justify-end">
              <Link
                href={`/business?editQuote=${order.id}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
              >
                Editar cotización
              </Link>
            </div>
          </div>
        ) : isQuoted ? (
          <div className="space-y-2.5">
            <BusinessQuoteDecisionActions
              key={order.id}
              orderId={order.id}
              orderNumber={order.order_number}
              totalUsd={Number(order.total_usd || 0)}
              totalBs={orderTotalBs}
              supplierName={supplier?.name ?? "Insumos Fasano"}
              businessName={client.business_name}
              whatsappChannels={whatsappChannels}
            />
            <div className="flex justify-end">
              <Link
                href={`/business?editQuote=${order.id}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
              >
                Editar productos o entrega
              </Link>
            </div>
          </div>
        ) : isRejected ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-2.5 text-xs dark:border-slate-800">
            <span className="font-medium text-secondary">
              Presupuesto rechazado
            </span>
            {items.length > 0 && (
              <Link
                href={`/business?repeat=${order.id}`}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-mint/40 bg-mint/15 px-2.5 text-[11px] font-bold text-ocean transition-colors hover:bg-mint/25 dark:text-mint"
              >
                <RotateCcw className="h-3 w-3" />
                Volver a cotizar
              </Link>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-2.5 text-xs dark:border-slate-800">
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
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {balanceUsd > 0.009 && resolvedClientRate && (
                <BusinessClientPayTrigger
                  label="Abonar"
                  variant="outline"
                  size="sm"
                  className="h-8 px-2.5 text-[11px]"
                  openOrders={openOrdersForPay}
                  initialOrderId={order.id}
                  rateBs={resolvedClientRate.rateBs}
                  rateLabel={resolvedClientRate.shortLabel}
                  rateType={resolvedClientRate.rateType}
                  customRateBs={client.custom_rate_bs}
                  pagoMovil={supplierPagoMovil}
                />
              )}
              {items.length > 0 && (
                <Link
                  href={`/business?repeat=${order.id}`}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-mint/40 bg-mint/15 px-2.5 text-[11px] font-bold text-ocean transition-colors hover:bg-mint/25 dark:text-mint"
                >
                  <RotateCcw className="h-3 w-3" />
                  Repetir pedido
                </Link>
              )}
              <div className="text-right">
                <span className="text-secondary">Por pagar: </span>
                <strong
                  className={`price text-sm ${
                    balanceUsd > 0
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-emerald-600"
                  }`}
                >
                  {formatUsd(balanceUsd)}
                </strong>
              </div>
            </div>
          </div>
        )}
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {client && <BusinessLiveSync scope="client" />}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold text-ocean dark:text-slate-100">
            Mi Cuenta y Saldo
          </h1>
          <p className="text-xs text-secondary">
            {client
              ? `${client.business_name} · Estado transparente con ${supplier?.name ?? "Insumos Fasano"}`
              : `Cuenta conectada con ${supplier?.name ?? "Insumos Fasano"}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <BusinessClientProfileButton
            initialData={{
              businessName:
                client?.business_name ?? context.current?.profile?.full_name ?? "",
              contactName:
                client?.contact_name ?? context.current?.profile?.full_name ?? "",
              phone: client?.phone ?? context.current?.profile?.phone ?? "",
              rif: client?.rif ?? "",
              address: client?.address ?? context.current?.profile?.address ?? "",
              defaultRequiresIva: Boolean(client?.default_requires_iva),
              businessType: normalizeB2BBusinessType(client?.business_type),
            }}
            buttonLabel={client ? "Mis datos" : "Completar ficha"}
            canCreateAccount={!context.current && Boolean(client && !client.user_id)}
          />
          {client && (
            <Badge variant={totalPendingUsd > 0 ? "warning" : "success"}>
              {totalPendingUsd > 0 ? "Saldo pendiente" : "Al día"}
            </Badge>
          )}
        </div>
      </div>

      {!client ? (
        <Card padding="lg" className="space-y-3">
          <div className="flex items-center gap-2 text-ocean dark:text-slate-100">
            <ReceiptText className="h-5 w-5 text-mint-hover dark:text-mint" />
            <h2 className="text-base font-bold">Personaliza los datos de tu comercio</h2>
          </div>
          <p className="text-sm leading-relaxed text-secondary">
            Completa tu ficha rápida con{" "}
            <strong className="text-ocean dark:text-slate-100">
              {supplier?.name ?? "Insumos Fasano"}
            </strong>{" "}
            para ver tus pedidos y saldo en tiempo real, o haz tu primer pedido directo en el catálogo.
          </p>
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <BusinessClientProfileButton
              initialData={{
                businessName: context.current?.profile?.full_name ?? "",
                contactName: context.current?.profile?.full_name ?? "",
                phone: context.current?.profile?.phone ?? "",
                rif: "",
                address: context.current?.profile?.address ?? "",
                defaultRequiresIva: false,
                businessType: "general",
              }}
              buttonLabel="Completar datos de mi comercio"
            />
            <Link
              href="/business"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-mint px-3 text-xs font-bold text-ink hover:bg-mint-hover"
            >
              Ir al catálogo
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </Card>
      ) : (
        <>
          <Card padding="md" className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-secondary">
                  Saldo pendiente
                </p>
                <p
                  className={`price text-2xl font-extrabold tracking-tight ${
                    totalPendingUsd > 0
                      ? "text-ocean dark:text-slate-50"
                      : "text-emerald-600 dark:text-emerald-400"
                  }`}
                >
                  {formatUsd(totalPendingUsd)}
                </p>
                {totalPendingBs !== null && resolvedClientRate ? (
                  <p className="price text-xs text-secondary">
                    ≈ {formatBs(totalPendingBs)} · {resolvedClientRate.shortLabel} (
                    {resolvedClientRate.rateBs.toFixed(2)} Bs/$)
                  </p>
                ) : totalPendingUsd === 0 ? (
                  <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    Tu cuenta está al día
                  </p>
                ) : null}
              </div>

              {openOrdersForPay.length > 0 && resolvedClientRate && (
                <BusinessClientPayTrigger
                  label="Reportar Pago Móvil"
                  variant="primary"
                  size="sm"
                  openOrders={openOrdersForPay}
                  rateBs={resolvedClientRate.rateBs}
                  rateLabel={resolvedClientRate.shortLabel}
                  rateType={resolvedClientRate.rateType}
                  customRateBs={client.custom_rate_bs}
                  pagoMovil={supplierPagoMovil}
                />
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 border-t border-slate-200/70 pt-3 dark:border-slate-800">
              <div>
                <p className="text-[11px] text-secondary">Total despachado</p>
                <p className="price text-sm font-bold text-ocean dark:text-slate-100">
                  {formatUsd(totalInvoicedUsd)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-secondary">Total abonado</p>
                <p className="price text-sm font-bold text-emerald-600 dark:text-emerald-400">
                  {formatUsd(totalPaidUsd)}
                </p>
              </div>
            </div>
          </Card>

          {pendingReviewPayments.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-amber-700 dark:text-amber-300">
                <Clock className="h-4 w-4" />
                Pagos por aplicar ({pendingReviewPayments.length})
              </h2>
              <Card
                padding="none"
                className="divide-y divide-amber-200/70 border-amber-300/80 bg-amber-50/40 dark:divide-amber-900/50 dark:border-amber-800/60 dark:bg-amber-950/20"
              >
                {pendingReviewPayments.map((payment) => {
                  const targetOrderNum = payment.order_id
                    ? orderNumberById.get(payment.order_id)
                    : null;
                  return (
                    <div
                      key={payment.id}
                      className="flex items-start justify-between gap-3 px-4 py-3 text-xs"
                    >
                      <div className="space-y-0.5">
                        <p className="font-bold text-ocean dark:text-slate-100">
                          {targetOrderNum
                            ? `Abono a Factura ${formatB2BOrderNumber(targetOrderNum)}`
                            : "Abono general (se aplicará por antigüedad)"}
                        </p>
                        <p className="text-secondary">
                          {B2B_PAYMENT_METHOD_LABELS[payment.payment_method]}
                          {payment.reference ? ` · Ref. ${payment.reference}` : ""}
                          {" · "}
                          {formatShortDate(payment.paid_at)}
                        </p>
                        <p className="text-[11px] text-amber-700 dark:text-amber-300">
                          Esperando verificación de {supplier?.name ?? "Insumos Fasano"}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="price font-extrabold text-ocean dark:text-slate-100">
                          {formatUsd(payment.amount_usd)}
                        </p>
                        {payment.amount_bs && (
                          <p className="price text-[11px] text-secondary">
                            {formatBs(payment.amount_bs)}
                          </p>
                        )}
                        <Badge variant="warning" className="mt-1">
                          Por aplicar
                        </Badge>
                      </div>
                    </div>
                  );
                })}
              </Card>
            </section>
          )}

          {pendingQuoteOrders.length > 0 && (
            <section className="space-y-3">
              <div>
                <h2 className="text-sm font-extrabold text-ocean dark:text-slate-100">
                  Requiere tu aprobación ({pendingQuoteOrders.length})
                </h2>
                <p className="text-[11px] text-secondary">
                  Revisa los precios confirmados y aprueba o rechaza cada presupuesto.
                </p>
              </div>
              <div className="space-y-3">
                {pendingQuoteOrders.map(renderOrderCard)}
              </div>
            </section>
          )}

          {(orders.length === 0 || historyOrders.length > 0) && (
            <section className="space-y-3">
              <h2 className="text-sm font-bold text-ocean dark:text-slate-100">
                {orders.length === 0
                  ? "Desglose por pedido (0)"
                  : `Historial de pedidos (${historyOrders.length})`}
              </h2>

              {orders.length === 0 ? (
                <Card padding="md" className="text-center text-sm text-secondary">
                  Aún no tienes pedidos registrados con{" "}
                  {supplier?.name ?? "Insumos Fasano"}.
                </Card>
              ) : (
                <div className="space-y-3">
                  {historyOrders.map(renderOrderCard)}
                </div>
              )}
            </section>
          )}

          <section className="space-y-2.5">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-ocean dark:text-slate-100">
              <CreditCard className="h-4 w-4 text-mint-hover dark:text-mint" />
              Historial de abonos y pagos ({payments.length})
            </h2>

            {payments.length === 0 ? (
              <Card padding="sm" className="text-xs text-secondary">
                No hay pagos o abonos registrados todavía.
              </Card>
            ) : (
              <Card padding="none" className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {payments.map((payment) => (
                  <div
                    key={payment.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <p className="font-semibold text-ocean dark:text-slate-100">
                        {B2B_PAYMENT_METHOD_LABELS[payment.payment_method]}
                        {payment.reference ? ` · Ref. ${payment.reference}` : ""}
                      </p>
                      <p className="text-secondary">
                        {formatShortDate(payment.paid_at)}
                        {payment.notes ? ` · ${payment.notes}` : ""}
                      </p>
                      {payment.status === "RECHAZADO" && payment.rejection_reason && (
                        <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                          Motivo: {payment.rejection_reason}
                        </p>
                      )}
                    </div>
                    <div className="text-right">
                      <p
                        className={`price font-bold ${
                          payment.status === "RECHAZADO"
                            ? "text-rose-600 line-through"
                            : payment.status === "EN_REVISION"
                            ? "text-amber-600 dark:text-amber-400"
                            : "text-emerald-600"
                        }`}
                      >
                        {formatUsd(payment.amount_usd)}
                      </p>
                      <span className="inline-flex items-center gap-1 text-[11px] text-secondary">
                        {payment.status === "VERIFICADO" ? (
                          <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                        ) : payment.status === "EN_REVISION" ? (
                          <Clock className="h-3 w-3 text-amber-600" />
                        ) : payment.status === "RECHAZADO" ? (
                          <XCircle className="h-3 w-3 text-rose-600" />
                        ) : (
                          <FileText className="h-3 w-3" />
                        )}
                        {payment.status === "VERIFICADO"
                          ? "Aplicado"
                          : payment.status === "EN_REVISION"
                          ? "Por aplicar · En revisión"
                          : "Rechazado"}
                      </span>
                    </div>
                  </div>
                ))}
              </Card>
            )}
          </section>
        </>
      )}
    </div>
  );
}
