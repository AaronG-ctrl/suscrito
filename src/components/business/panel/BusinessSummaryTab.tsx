"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  FileText,
  ShoppingBag,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { formatUsd } from "@/lib/pricing";
import {
  B2B_PAYMENT_METHOD_LABELS,
  formatB2BOrderNumber,
  isB2BOrderBillable,
  type B2BWholesaler,
  type B2BWholesalerPayment,
  type B2BWholesalerPurchase,
} from "@/types/business";
import { formatDateShort, type PanelKpis, type PanelOrderRow } from "./panelShared";

interface BusinessSummaryTabProps {
  kpis: PanelKpis;
  orders: PanelOrderRow[];
  wholesalers: B2BWholesaler[];
  purchases: B2BWholesalerPurchase[];
  wholesalerPayments: B2BWholesalerPayment[];
}

type FeedFilter = "TODOS" | "FACTURAS" | "ABONOS" | "MAYORISTAS";

interface FeedItem {
  id: string;
  category: Exclude<FeedFilter, "TODOS">;
  typeLabel: string;
  title: string;
  subtitle: string;
  amountUsd: number;
  isPositive: boolean;
  dateIso: string;
  icon: "invoice" | "payment_in" | "paid" | "purchase" | "payment_out";
}

export function BusinessSummaryTab({
  kpis,
  orders,
  wholesalers,
  purchases,
  wholesalerPayments,
}: BusinessSummaryTabProps) {
  const [filter, setFilter] = useState<FeedFilter>("TODOS");

  const feedItems = useMemo(() => {
    const wholesalerById = new Map<string, string>();
    for (const w of wholesalers) wholesalerById.set(w.id, w.name);

    const orderById = new Map<string, PanelOrderRow>();
    for (const o of orders) orderById.set(o.id, o);

    const items: FeedItem[] = [];

    for (const o of orders) {
      if (!isB2BOrderBillable(o)) continue;
      const clientName = o.client?.business_name ?? "Comercio";
      const orderNum = formatB2BOrderNumber(o.order_number);

      items.push({
        id: `ord-${o.id}`,
        category: "FACTURAS",
        typeLabel: "Factura agregada",
        title: `Factura #${orderNum} · ${clientName}`,
        subtitle: `${o.items.length} ${o.items.length === 1 ? "producto" : "productos"}`,
        amountUsd: Number(o.total_usd || 0),
        isPositive: true,
        dateIso: o.created_at,
        icon: "invoice",
      });

      for (const p of o.payments ?? []) {
        items.push({
          id: `cpay-${p.id}`,
          category: "ABONOS",
          typeLabel: "Abono recibido",
          title: `Abono · ${clientName}`,
          subtitle: `Factura #${orderNum} · ${
            B2B_PAYMENT_METHOD_LABELS[p.payment_method] ?? p.payment_method
          }${p.reference ? ` · Ref: ${p.reference}` : ""}`,
          amountUsd: Number(p.amount_usd || 0),
          isPositive: true,
          dateIso: p.paid_at,
          icon: "payment_in",
        });
      }

      if (o.payment_status === "PAGADO") {
        const lastPay = (o.payments ?? [])
          .slice()
          .sort(
            (a, b) =>
              new Date(b.paid_at).getTime() - new Date(a.paid_at).getTime()
          )[0];
        items.push({
          id: `paid-${o.id}`,
          category: "FACTURAS",
          typeLabel: "Factura pagada",
          title: `Factura #${orderNum} pagada · ${clientName}`,
          subtitle: "Cobrada en su totalidad",
          amountUsd: Number(o.total_usd || 0),
          isPositive: true,
          dateIso: lastPay?.paid_at ?? o.updated_at ?? o.created_at,
          icon: "paid",
        });
      }
    }

    for (const pur of purchases) {
      const wName = wholesalerById.get(pur.wholesaler_id) ?? "Mayorista";
      const linkedOrder = pur.order_id ? orderById.get(pur.order_id) : undefined;
      const linkedLabel = linkedOrder
        ? ` · Enlazada a #${formatB2BOrderNumber(linkedOrder.order_number)}`
        : " · Compra general";
      items.push({
        id: `pur-${pur.id}`,
        category: "MAYORISTAS",
        typeLabel: "Compra a mayorista",
        title: `Compra · ${wName}`,
        subtitle: `${pur.reference_code ? `Ref: ${pur.reference_code}` : "Sin referencia"}${linkedLabel}`,
        amountUsd: Number(pur.total_usd || 0),
        isPositive: false,
        dateIso: pur.purchased_at,
        icon: "purchase",
      });
    }

    for (const wp of wholesalerPayments) {
      const wName = wholesalerById.get(wp.wholesaler_id) ?? "Mayorista";
      items.push({
        id: `wpay-${wp.id}`,
        category: "MAYORISTAS",
        typeLabel: "Pago a mayorista",
        title: `Pago · ${wName}`,
        subtitle: `${
          B2B_PAYMENT_METHOD_LABELS[wp.payment_method] ?? wp.payment_method
        }${wp.reference ? ` · Ref: ${wp.reference}` : ""}`,
        amountUsd: Number(wp.amount_usd || 0),
        isPositive: false,
        dateIso: wp.paid_at,
        icon: "payment_out",
      });
    }

    items.sort(
      (a, b) => new Date(b.dateIso).getTime() - new Date(a.dateIso).getTime()
    );
    return items;
  }, [orders, wholesalers, purchases, wholesalerPayments]);

  const filteredFeed = useMemo(() => {
    if (filter === "TODOS") return feedItems.slice(0, 60);
    return feedItems.filter((item) => item.category === filter).slice(0, 60);
  }, [feedItems, filter]);

  return (
    <div className="space-y-4">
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

      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-ocean dark:text-slate-100">
            Movimientos recientes
          </h3>
          <span className="text-[11px] text-secondary">
            {filteredFeed.length} {filteredFeed.length === 1 ? "movimiento" : "movimientos"}
          </span>
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              { id: "TODOS", label: "Todos" },
              { id: "FACTURAS", label: "Facturas" },
              { id: "ABONOS", label: "Abonos" },
              { id: "MAYORISTAS", label: "Mayoristas" },
            ] as Array<{ id: FeedFilter; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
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

        {filteredFeed.length === 0 ? (
          <Card padding="md" className="text-center text-xs text-secondary">
            No hay movimientos registrados en este filtro.
          </Card>
        ) : (
          <div className="space-y-2">
            {filteredFeed.map((item) => (
              <Card key={item.id} padding="sm" className="flex items-center justify-between gap-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                      item.icon === "payment_in" || item.icon === "paid"
                        ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400"
                        : item.icon === "invoice"
                        ? "bg-sky-50 text-sky-600 dark:bg-sky-950/40 dark:text-sky-400"
                        : "bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400"
                    }`}
                  >
                    {item.icon === "invoice" && <FileText className="h-4 w-4" />}
                    {item.icon === "payment_in" && <ArrowDownLeft className="h-4 w-4" />}
                    {item.icon === "paid" && <CheckCircle2 className="h-4 w-4" />}
                    {item.icon === "purchase" && <ShoppingBag className="h-4 w-4" />}
                    {item.icon === "payment_out" && <ArrowUpRight className="h-4 w-4" />}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-ocean dark:text-slate-100">
                      {item.title}
                    </p>
                    <p className="truncate text-[11px] text-secondary">
                      {item.typeLabel} · {formatDateShort(item.dateIso)} · {item.subtitle}
                    </p>
                  </div>
                </div>
                <span
                  className={`price shrink-0 text-xs font-extrabold ${
                    item.isPositive
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-amber-600 dark:text-amber-400"
                  }`}
                >
                  {item.isPositive ? "+" : "-"}
                  {formatUsd(item.amountUsd)}
                </span>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
