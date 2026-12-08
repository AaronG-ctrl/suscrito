"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  FileText,
  Receipt,
  ShoppingBag,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { formatUsd, roundMoney } from "@/lib/pricing";
import {
  B2B_EXPENSE_CATEGORY_LABELS,
  B2B_PAYMENT_METHOD_LABELS,
  formatB2BOrderNumber,
  isB2BOrderBillable,
  type B2BExpense,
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
  expenses: B2BExpense[];
}

type FeedFilter = "TODOS" | "FACTURAS" | "ABONOS" | "MAYORISTAS";

interface FeedBreakdownLine {
  label: string;
  amountUsd: number;
}

interface FeedItem {
  id: string;
  category: Exclude<FeedFilter, "TODOS">;
  typeLabel: string;
  title: string;
  subtitle: string;
  amountUsd: number;
  tone: "income" | "receivable" | "expense";
  dateIso: string;
  icon: "invoice" | "payment_in" | "purchase" | "payment_out" | "expense";
  breakdown?: FeedBreakdownLine[];
}

export function BusinessSummaryTab({
  kpis,
  orders,
  wholesalers,
  purchases,
  wholesalerPayments,
  expenses,
}: BusinessSummaryTabProps) {
  const [filter, setFilter] = useState<FeedFilter>("TODOS");
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const feedItems = useMemo(() => {
    const wholesalerById = new Map<string, string>();
    for (const w of wholesalers) wholesalerById.set(w.id, w.name);

    const orderById = new Map<string, PanelOrderRow>();
    for (const o of orders) orderById.set(o.id, o);

    const items: FeedItem[] = [];

    // Agrupar abonos generales (FIFO) por cliente + segundo de pago + método + referencia
    const paymentGroups = new Map<
      string,
      {
        id: string;
        clientName: string;
        methodLabel: string;
        reference: string | null;
        dateIso: string;
        totalUsd: number;
        lines: FeedBreakdownLine[];
      }
    >();

    for (const o of orders) {
      if (!isB2BOrderBillable(o)) continue;
      const clientName = o.client?.business_name ?? "Comercio";
      const orderNum = formatB2BOrderNumber(o.order_number);

      items.push({
        id: `ord-${o.id}`,
        category: "FACTURAS",
        typeLabel: "Factura agregada",
        title: `Factura #${orderNum} · ${clientName}`,
        subtitle: `${o.items.length} ${o.items.length === 1 ? "producto" : "productos"} · Por cobrar`,
        amountUsd: Number(o.total_usd || 0),
        tone: "receivable",
        dateIso: o.created_at,
        icon: "invoice",
      });

      for (const p of o.payments ?? []) {
        const secondKey = (p.paid_at || "").slice(0, 19);
        const groupKey = `${o.client_id}|${secondKey}|${p.payment_method}|${p.reference ?? ""}`;
        const existing = paymentGroups.get(groupKey);
        const amt = Number(p.amount_usd || 0);
        const line: FeedBreakdownLine = {
          label: `Factura #${orderNum}`,
          amountUsd: amt,
        };

        if (existing) {
          existing.totalUsd = roundMoney(existing.totalUsd + amt);
          existing.lines.push(line);
        } else {
          paymentGroups.set(groupKey, {
            id: `cpay-${p.id}`,
            clientName,
            methodLabel:
              B2B_PAYMENT_METHOD_LABELS[p.payment_method] ?? p.payment_method,
            reference: p.reference ?? null,
            dateIso: p.paid_at,
            totalUsd: amt,
            lines: [line],
          });
        }
      }
    }

    for (const grp of paymentGroups.values()) {
      const isMulti = grp.lines.length > 1;
      items.push({
        id: grp.id,
        category: "ABONOS",
        typeLabel: isMulti ? "Abono general recibido" : "Abono recibido",
        title: `Abono · ${grp.clientName}`,
        subtitle: `${
          isMulti
            ? `${grp.lines.length} facturas (toca para ver detalle)`
            : grp.lines[0]?.label ?? "Factura"
        } · ${grp.methodLabel}${grp.reference ? ` · Ref: ${grp.reference}` : ""}`,
        amountUsd: grp.totalUsd,
        tone: "income",
        dateIso: grp.dateIso,
        icon: "payment_in",
        breakdown: isMulti ? grp.lines : undefined,
      });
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
        tone: "expense",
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
        tone: "expense",
        dateIso: wp.paid_at,
        icon: "payment_out",
      });
    }

    for (const exp of expenses) {
      const catLabel =
        B2B_EXPENSE_CATEGORY_LABELS[exp.category] ?? exp.category;
      items.push({
        id: `exp-${exp.id}`,
        category: "MAYORISTAS",
        typeLabel: "Gasto operativo",
        title: `${catLabel} · ${exp.description}`,
        subtitle: "Gasto operativo",
        amountUsd: Number(exp.amount_usd || 0),
        tone: "expense",
        dateIso: exp.incurred_at,
        icon: "expense",
      });
    }

    items.sort(
      (a, b) => new Date(b.dateIso).getTime() - new Date(a.dateIso).getTime()
    );
    return items;
  }, [orders, wholesalers, purchases, wholesalerPayments, expenses]);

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
            {filteredFeed.length}{" "}
            {filteredFeed.length === 1 ? "movimiento" : "movimientos"}
          </span>
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              { id: "TODOS", label: "Todos" },
              { id: "FACTURAS", label: "Facturas" },
              { id: "ABONOS", label: "Abonos" },
              { id: "MAYORISTAS", label: "Mayoristas y gastos" },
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
            {filteredFeed.map((item) => {
              const hasBreakdown = Boolean(item.breakdown && item.breakdown.length > 1);
              const isExpanded = Boolean(expandedIds[item.id]);

              return (
                <Card key={item.id} padding="sm" className="space-y-2">
                  <div
                    role={hasBreakdown ? "button" : undefined}
                    tabIndex={hasBreakdown ? 0 : undefined}
                    onClick={() => {
                      if (!hasBreakdown) return;
                      setExpandedIds((prev) => ({
                        ...prev,
                        [item.id]: !prev[item.id],
                      }));
                    }}
                    onKeyDown={(e) => {
                      if (!hasBreakdown) return;
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setExpandedIds((prev) => ({
                          ...prev,
                          [item.id]: !prev[item.id],
                        }));
                      }
                    }}
                    className={`flex items-center justify-between gap-2.5 ${
                      hasBreakdown ? "cursor-pointer" : ""
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                          item.tone === "income"
                            ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400"
                            : item.tone === "receivable"
                            ? "bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400"
                            : "bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400"
                        }`}
                      >
                        {item.icon === "invoice" && <FileText className="h-4 w-4" />}
                        {item.icon === "payment_in" && (
                          <ArrowDownLeft className="h-4 w-4" />
                        )}
                        {item.icon === "purchase" && (
                          <ShoppingBag className="h-4 w-4" />
                        )}
                        {item.icon === "payment_out" && (
                          <ArrowUpRight className="h-4 w-4" />
                        )}
                        {item.icon === "expense" && <Receipt className="h-4 w-4" />}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-ocean dark:text-slate-100">
                          {item.title}
                        </p>
                        <p className="truncate text-[11px] text-secondary">
                          {item.typeLabel} · {formatDateShort(item.dateIso)} ·{" "}
                          {item.subtitle}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <span
                        className={`price text-xs font-extrabold ${
                          item.tone === "income"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : item.tone === "receivable"
                            ? "text-amber-600 dark:text-amber-400"
                            : "text-red-600 dark:text-red-400"
                        }`}
                      >
                        {item.tone === "income"
                          ? "+"
                          : item.tone === "expense"
                          ? "-"
                          : ""}
                        {formatUsd(item.amountUsd)}
                      </span>
                      {hasBreakdown &&
                        (isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5 text-secondary" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-secondary" />
                        ))}
                    </div>
                  </div>

                  {hasBreakdown && isExpanded && item.breakdown && (
                    <div className="space-y-1 border-t border-slate-200/70 pt-2 pl-10 dark:border-slate-800">
                      {item.breakdown.map((line, idx) => (
                        <div
                          key={`${item.id}-b-${idx}`}
                          className="flex items-center justify-between text-[11px] text-secondary"
                        >
                          <span>{line.label}</span>
                          <span className="price font-semibold text-ocean dark:text-slate-200">
                            {formatUsd(line.amountUsd)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
