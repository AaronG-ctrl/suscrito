import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  CreditCard,
  FileText,
  Lock,
  Package,
  ReceiptText,
  RotateCcw,
} from "lucide-react";
import { BusinessClientProfileButton } from "@/components/business/BusinessClientProfileButton";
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
import { formatB2BAppliedRate } from "@/lib/b2bRates";
import { createClient } from "@/lib/supabase/server";
import {
  B2B_DELIVERY_STATUS_META,
  B2B_PAYMENT_METHOD_LABELS,
  B2B_PAYMENT_MODALITY_LABELS,
  B2B_PAYMENT_STATUS_META,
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
  const [context, whatsappChannels] = await Promise.all([
    getUserB2BContext(supplier?.id ?? null),
    getSupplierWhatsappChannels(supplier),
  ]);

  if (context.isSupplierMember && !context.isAdmin) {
    redirect("/business/panel");
  }

  if (!context.current) {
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
  const supabase = await createClient();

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
  const pendingQuotesCount = orders.filter(
    (o) => o.delivery_status === "COTIZADO"
  ).length;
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

  return (
    <div className="space-y-4">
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
                client?.business_name ?? context.current.profile?.full_name ?? "",
              contactName:
                client?.contact_name ?? context.current.profile?.full_name ?? "",
              phone: client?.phone ?? context.current.profile?.phone ?? "",
              rif: client?.rif ?? "",
              address: client?.address ?? context.current.profile?.address ?? "",
              defaultRequiresIva: Boolean(client?.default_requires_iva),
              businessType: normalizeB2BBusinessType(client?.business_type),
            }}
            buttonLabel={client ? "Mis datos" : "Completar ficha"}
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
                businessName: context.current.profile?.full_name ?? "",
                contactName: context.current.profile?.full_name ?? "",
                phone: context.current.profile?.phone ?? "",
                rif: "",
                address: context.current.profile?.address ?? "",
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
          {pendingQuotesCount > 0 && (
            <Card
              padding="sm"
              className="border-mint/60 bg-mint/15 dark:border-mint/50 dark:bg-mint/15"
            >
              <p className="text-xs font-extrabold text-ocean dark:text-slate-100">
                Tienes {pendingQuotesCount}{" "}
                {pendingQuotesCount === 1
                  ? "presupuesto listo para revisar y aprobar"
                  : "presupuestos listos para revisar y aprobar"}
              </p>
              <p className="mt-0.5 text-[11px] text-secondary">
                Revisa los precios confirmados abajo y decide si aprobar o rechazar cada presupuesto.
              </p>
            </Card>
          )}

          <div className="grid grid-cols-3 gap-2.5">
            <Card padding="sm" className="space-y-1">
              <p className="text-[11px] font-medium text-secondary">Saldo pendiente</p>
              <p className="price text-lg font-extrabold text-ocean dark:text-slate-50">
                {formatUsd(totalPendingUsd)}
              </p>
            </Card>
            <Card padding="sm" className="space-y-1">
              <p className="text-[11px] font-medium text-secondary">Total despachado</p>
              <p className="price text-lg font-extrabold text-ocean dark:text-slate-50">
                {formatUsd(totalInvoicedUsd)}
              </p>
            </Card>
            <Card padding="sm" className="space-y-1">
              <p className="text-[11px] font-medium text-secondary">Total abonado</p>
              <p className="price text-lg font-extrabold text-emerald-600">
                {formatUsd(totalPaidUsd)}
              </p>
            </Card>
          </div>

          <section className="space-y-3">
            <h2 className="text-sm font-bold text-ocean dark:text-slate-100">
              Desglose por pedido ({orders.length})
            </h2>

            {orders.length === 0 ? (
              <Card padding="md" className="text-center text-sm text-secondary">
                Aún no tienes pedidos registrados con {supplier?.name ?? "Insumos Fasano"}.
              </Card>
            ) : (
              orders.map((order) => {
                const deliveryMeta = B2B_DELIVERY_STATUS_META[order.delivery_status];
                const paymentMeta = B2B_PAYMENT_STATUS_META[order.payment_status];
                const isToQuote = order.delivery_status === "POR_COTIZAR";
                const isQuoted = order.delivery_status === "COTIZADO";
                const isQuoteStage = isToQuote || isQuoted;
                const isRejected =
                  order.delivery_status === "CANCELADO" &&
                  Boolean(order.client_rejected_at);
                const balanceUsd = calculateB2BOrderBalanceUsd(
                  order.total_usd,
                  order.paid_usd
                );
                const items = itemsByOrder.get(order.id) ?? [];
                const orderRateBs = Number(order.exchange_rate_bs || 0);
                const orderTotalBs =
                  orderRateBs > 0
                    ? usdToBs(Number(order.total_usd || 0), orderRateBs)
                    : null;

                return (
                  <Card
                    key={order.id}
                    padding="md"
                    className={`space-y-3 ${
                      isQuoted
                        ? "border-mint/60 ring-1 ring-mint/30 dark:border-mint/50"
                        : ""
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-extrabold text-ocean dark:text-slate-100">
                            Pedido #{order.order_number}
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
                        <Badge variant={deliveryMeta.variant}>
                          {deliveryMeta.label}
                        </Badge>
                        {!isQuoteStage && !isRejected && (
                          <Badge variant={paymentMeta.variant}>
                            {paymentMeta.label}
                          </Badge>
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
                            <li
                              key={item.id}
                              className="flex items-start justify-between gap-2"
                            >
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
                      <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2.5 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-300">
                        {supplier?.name ?? "Insumos Fasano"} está revisando tu solicitud para confirmar los precios.
                      </div>
                    ) : isQuoted ? (
                      <BusinessQuoteDecisionActions
                        orderId={order.id}
                        orderNumber={order.order_number}
                        totalUsd={Number(order.total_usd || 0)}
                        totalBs={orderTotalBs}
                        supplierName={supplier?.name ?? "Insumos Fasano"}
                        businessName={client.business_name}
                        whatsappChannels={whatsappChannels}
                      />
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
                        <div className="flex items-center gap-3">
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
              })
            )}
          </section>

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
                    </div>
                    <div className="text-right">
                      <p className="price font-bold text-emerald-600">
                        {formatUsd(payment.amount_usd)}
                      </p>
                      <span className="inline-flex items-center gap-1 text-[11px] text-secondary">
                        {payment.status === "VERIFICADO" ? (
                          <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <FileText className="h-3 w-3" />
                        )}
                        {payment.status === "VERIFICADO"
                          ? "Aplicado"
                          : payment.status === "EN_REVISION"
                          ? "En revisión"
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
