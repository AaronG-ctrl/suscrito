"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  Check,
  DollarSign,
  Plus,
  Receipt,
  Trash2,
  TrendingUp,
} from "lucide-react";
import {
  createB2BExpenseAction,
  createB2BWholesalerAction,
  deleteB2BExpenseAction,
  recordB2BWholesalerPaymentAction,
  recordB2BWholesalerPurchaseAction,
} from "@/app/business/panel/actions";
import type { PanelOrderRow } from "@/components/business/BusinessPanelClient";
import { Badge } from "@/components/ui/Badge";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { B2BRateCurrency } from "@/lib/bcv";
import { formatBs, formatUsd, roundMoney, usdToBs } from "@/lib/pricing";
import {
  B2B_EXPENSE_CATEGORY_LABELS,
  B2B_PAYMENT_METHOD_LABELS,
  formatB2BOrderNumber,
  isB2BOrderBillable,
  type B2BExpense,
  type B2BExpenseCategory,
  type B2BPaymentMethod,
  type B2BWholesaler,
  type B2BWholesalerPayment,
  type B2BWholesalerPurchase,
  type B2BWholesalerPurchaseStatus,
} from "@/types/business";

interface BusinessFinancesTabProps {
  supplierId: string;
  orders: PanelOrderRow[];
  wholesalers: B2BWholesaler[];
  purchases: B2BWholesalerPurchase[];
  wholesalerPayments: B2BWholesalerPayment[];
  expenses: B2BExpense[];
  itemCosts: Array<{ order_id: string; line_cost_usd: number }>;
  tasaBcvUsd: number;
  tasaBcvEur: number;
  tasaUsdt: number;
  rateMode: B2BRateCurrency;
}

type FinanceSubView = "mayoristas" | "rentabilidad";

const PURCHASE_STATUS_META: Record<
  B2BWholesalerPurchaseStatus,
  { label: string; variant: "warning" | "info" | "success" }
> = {
  POR_PAGAR: { label: "Por pagar", variant: "warning" },
  ABONADO: { label: "Abonado", variant: "info" },
  PAGADO: { label: "Pagado", variant: "success" },
};

function getMonthKeyCaracas(isoDate: string): string {
  const ms = new Date(isoDate).getTime() - 4 * 60 * 60 * 1000;
  return new Date(ms).toISOString().slice(0, 7);
}

function getCurrentMonthKeyCaracas(): string {
  const ms = Date.now() - 4 * 60 * 60 * 1000;
  return new Date(ms).toISOString().slice(0, 7);
}

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return monthKey;
  return new Intl.DateTimeFormat("es-VE", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, 1)));
}

function formatDateShort(iso: string) {
  return new Intl.DateTimeFormat("es-VE", {
    day: "2-digit",
    month: "short",
  }).format(new Date(iso));
}

export function BusinessFinancesTab({
  supplierId,
  orders,
  wholesalers,
  purchases,
  wholesalerPayments,
  expenses,
  itemCosts,
  tasaBcvUsd,
  tasaBcvEur,
  tasaUsdt,
  rateMode,
}: BusinessFinancesTabProps) {
  const router = useRouter();
  const [subView, setSubView] = useState<FinanceSubView>("mayoristas");
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    getCurrentMonthKeyCaracas()
  );

  // Modal: Nuevo mayorista
  const [wholesalerOpen, setWholesalerOpen] = useState(false);
  const [wName, setWName] = useState("");
  const [wPhone, setWPhone] = useState("");
  const [wLocation, setWLocation] = useState("");
  const [wNotes, setWNotes] = useState("");
  const [wBusy, setWBusy] = useState(false);
  const [wError, setWError] = useState<string | null>(null);

  // Modal: Nueva compra en mayorista
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [pWholesalerId, setPWholesalerId] = useState("");
  const [pOrderId, setPOrderId] = useState("");
  const [pTotalUsd, setPTotalUsd] = useState("");
  const [pRef, setPRef] = useState("");
  const [pDueDate, setPDueDate] = useState("");
  const [pNotes, setPNotes] = useState("");
  const [pBusy, setPBusy] = useState(false);
  const [pError, setPError] = useState<string | null>(null);

  // Modal: Abono a mayorista
  const [payOpen, setPayOpen] = useState(false);
  const [wpWholesalerId, setWpWholesalerId] = useState("");
  const [wpPurchaseId, setWpPurchaseId] = useState("");
  const [wpAmountUsd, setWpAmountUsd] = useState("");
  const [wpRateType, setWpRateType] = useState<"USD" | "EUR" | "USDT">(rateMode);
  const [wpMethod, setWpMethod] = useState<B2BPaymentMethod>("PAGO_MOVIL");
  const [wpRef, setWpRef] = useState("");
  const [wpNotes, setWpNotes] = useState("");
  const [wpBusy, setWpBusy] = useState(false);
  const [wpError, setWpError] = useState<string | null>(null);

  // Modal: Gasto operativo
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [exCat, setExCat] = useState<B2BExpenseCategory>("TRANSPORTE");
  const [exDesc, setExDesc] = useState("");
  const [exAmountUsd, setExAmountUsd] = useState("");
  const [exBusy, setExBusy] = useState(false);
  const [exError, setExError] = useState<string | null>(null);
  const [deletingExpenseId, setDeletingExpenseId] = useState<string | null>(
    null
  );

  const wholesalersById = useMemo(() => {
    const map = new Map<string, B2BWholesaler>();
    for (const w of wholesalers) map.set(w.id, w);
    return map;
  }, [wholesalers]);

  const wholesalerSummaries = useMemo(() => {
    return wholesalers.map((w) => {
      const purchasedUsd = roundMoney(
        purchases
          .filter((p) => p.wholesaler_id === w.id)
          .reduce((acc, p) => acc + Number(p.total_usd || 0), 0)
      );
      const paidUsd = roundMoney(
        wholesalerPayments
          .filter((p) => p.wholesaler_id === w.id)
          .reduce((acc, p) => acc + Number(p.amount_usd || 0), 0)
      );
      const pendingUsd = Math.max(0, roundMoney(purchasedUsd - paidUsd));
      return { wholesaler: w, purchasedUsd, paidUsd, pendingUsd };
    });
  }, [wholesalers, purchases, wholesalerPayments]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>([getCurrentMonthKeyCaracas()]);
    const now = new Date();
    for (let i = 1; i < 6; i++) {
      const dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      set.add(dt.toISOString().slice(0, 7));
    }
    for (const o of orders) set.add(getMonthKeyCaracas(o.created_at));
    for (const p of purchases) set.add(getMonthKeyCaracas(p.purchased_at));
    for (const e of expenses) set.add(getMonthKeyCaracas(e.incurred_at));
    return Array.from(set).sort((a, b) => (a < b ? 1 : -1));
  }, [orders, purchases, expenses]);

  const monthlyStats = useMemo(() => {
    const activeOrders = orders.filter((o) => isB2BOrderBillable(o));
    const monthOrders = activeOrders.filter(
      (o) => getMonthKeyCaracas(o.created_at) === selectedMonth
    );
    const monthOrderIds = new Set(monthOrders.map((o) => o.id));

    const salesUsd = roundMoney(
      monthOrders.reduce((acc, o) => acc + Number(o.total_usd || 0), 0)
    );
    const collectedMonthOrdersUsd = roundMoney(
      monthOrders.reduce((acc, o) => acc + Number(o.paid_usd || 0), 0)
    );

    const monthPurchasesUsd = roundMoney(
      purchases
        .filter((p) => getMonthKeyCaracas(p.purchased_at) === selectedMonth)
        .reduce((acc, p) => acc + Number(p.total_usd || 0), 0)
    );

    const monthItemCostsUsd = roundMoney(
      itemCosts
        .filter((c) => monthOrderIds.has(c.order_id))
        .reduce((acc, c) => acc + Number(c.line_cost_usd || 0), 0)
    );

    const monthExpenses = expenses.filter(
      (e) => getMonthKeyCaracas(e.incurred_at) === selectedMonth
    );
    const monthExpensesUsd = roundMoney(
      monthExpenses.reduce((acc, e) => acc + Number(e.amount_usd || 0), 0)
    );

    const effectiveCostUsd =
      monthPurchasesUsd > 0 ? monthPurchasesUsd : monthItemCostsUsd;
    const netProfitUsd = roundMoney(
      salesUsd - effectiveCostUsd - monthExpensesUsd
    );
    const marginPct =
      salesUsd > 0 ? Math.round((netProfitUsd / salesUsd) * 100) : 0;

    const totalCollectedAllUsd = roundMoney(
      activeOrders.reduce((acc, o) => acc + Number(o.paid_usd || 0), 0)
    );
    const totalPendingWholesalersUsd = roundMoney(
      wholesalerSummaries.reduce((acc, s) => acc + s.pendingUsd, 0)
    );
    const realFreeCashUsd = roundMoney(
      totalCollectedAllUsd - totalPendingWholesalersUsd
    );

    const byClient = new Map<
      string,
      { name: string; salesUsd: number; paidUsd: number }
    >();
    const byProduct = new Map<
      string,
      { name: string; qty: number; salesUsd: number }
    >();

    for (const o of monthOrders) {
      const cName = o.client?.business_name ?? "Comercio";
      const prevClient = byClient.get(o.client_id) ?? {
        name: cName,
        salesUsd: 0,
        paidUsd: 0,
      };
      prevClient.salesUsd = roundMoney(
        prevClient.salesUsd + Number(o.total_usd || 0)
      );
      prevClient.paidUsd = roundMoney(
        prevClient.paidUsd + Number(o.paid_usd || 0)
      );
      byClient.set(o.client_id, prevClient);

      for (const item of o.items) {
        const key = item.product_id ?? item.product_name;
        const prevProd = byProduct.get(key) ?? {
          name: item.product_name,
          qty: 0,
          salesUsd: 0,
        };
        prevProd.qty += Number(item.qty || 0);
        prevProd.salesUsd = roundMoney(
          prevProd.salesUsd + Number(item.line_total_usd || 0)
        );
        byProduct.set(key, prevProd);
      }
    }

    const topClients = Array.from(byClient.values())
      .sort((a, b) => b.salesUsd - a.salesUsd)
      .slice(0, 5);
    const topProducts = Array.from(byProduct.values())
      .sort((a, b) => b.salesUsd - a.salesUsd)
      .slice(0, 5);

    return {
      ordersCount: monthOrders.length,
      salesUsd,
      collectedMonthOrdersUsd,
      monthPurchasesUsd,
      monthItemCostsUsd,
      monthExpenses,
      monthExpensesUsd,
      netProfitUsd,
      marginPct,
      realFreeCashUsd,
      topClients,
      topProducts,
    };
  }, [orders, purchases, itemCosts, expenses, selectedMonth, wholesalerSummaries]);

  const openPurchasesForSelectedWholesaler = useMemo(() => {
    return purchases.filter(
      (p) => p.wholesaler_id === wpWholesalerId && p.status !== "PAGADO"
    );
  }, [purchases, wpWholesalerId]);

  function openPurchaseModal(preselectedWholesalerId?: string) {
    setPWholesalerId(preselectedWholesalerId ?? wholesalers[0]?.id ?? "");
    setPTotalUsd("");
    setPRef("");
    setPDueDate("");
    setPNotes("");
    setPError(null);
    setPurchaseOpen(true);
  }

  function openPaymentModal(
    preselectedWholesalerId?: string,
    preselectedPurchase?: B2BWholesalerPurchase
  ) {
    const wId =
      preselectedPurchase?.wholesaler_id ??
      preselectedWholesalerId ??
      wholesalers[0]?.id ??
      "";
    setWpWholesalerId(wId);
    setWpPurchaseId(preselectedPurchase?.id ?? "");
    if (preselectedPurchase) {
      const rem = Math.max(
        0,
        roundMoney(
          Number(preselectedPurchase.total_usd) -
            Number(preselectedPurchase.paid_usd)
        )
      );
      setWpAmountUsd(rem > 0 ? rem.toFixed(2) : "");
    } else {
      const summary = wholesalerSummaries.find((s) => s.wholesaler.id === wId);
      setWpAmountUsd(
        summary && summary.pendingUsd > 0 ? summary.pendingUsd.toFixed(2) : ""
      );
    }
    setWpRateType(rateMode);
    setWpMethod("PAGO_MOVIL");
    setWpRef("");
    setWpNotes("");
    setWpError(null);
    setPayOpen(true);
  }

  async function handleCreateWholesaler(e: React.FormEvent) {
    e.preventDefault();
    if (wBusy) return;
    setWError(null);
    setWBusy(true);

    const res = await createB2BWholesalerAction({
      supplierId,
      name: wName,
      phone: wPhone,
      location: wLocation,
      notes: wNotes,
    });

    setWBusy(false);
    if (!res.ok) {
      setWError(res.error || "No se pudo guardar el mayorista.");
      return;
    }

    setWholesalerOpen(false);
    setWName("");
    setWPhone("");
    setWLocation("");
    setWNotes("");
    router.refresh();
  }

  async function handleRecordPurchase(e: React.FormEvent) {
    e.preventDefault();
    if (pBusy) return;
    setPError(null);
    setPBusy(true);

    const res = await recordB2BWholesalerPurchaseAction({
      supplierId,
      wholesalerId: pWholesalerId,
      orderId: pOrderId || null,
      referenceCode: pRef,
      totalUsd: Number(pTotalUsd),
      dueDate: pDueDate,
      notes: pNotes,
    });

    setPBusy(false);
    if (!res.ok) {
      setPError(res.error || "No se pudo registrar la compra.");
      return;
    }

    setPurchaseOpen(false);
    setPOrderId("");
    router.refresh();
  }

  async function handleRecordWholesalerPayment(e: React.FormEvent) {
    e.preventDefault();
    if (wpBusy) return;
    setWpError(null);
    setWpBusy(true);

    const res = await recordB2BWholesalerPaymentAction({
      supplierId,
      wholesalerId: wpWholesalerId,
      purchaseId: wpPurchaseId || null,
      amountUsd: Number(wpAmountUsd),
      rateType: wpRateType,
      paymentMethod: wpMethod,
      reference: wpRef,
      notes: wpNotes,
    });

    setWpBusy(false);
    if (!res.ok) {
      setWpError(res.error || "No se pudo registrar el abono.");
      return;
    }

    setPayOpen(false);
    router.refresh();
  }

  async function handleCreateExpense(e: React.FormEvent) {
    e.preventDefault();
    if (exBusy) return;
    setExError(null);
    setExBusy(true);

    const res = await createB2BExpenseAction({
      supplierId,
      category: exCat,
      description: exDesc,
      amountUsd: Number(exAmountUsd),
    });

    setExBusy(false);
    if (!res.ok) {
      setExError(res.error || "No se pudo guardar el gasto.");
      return;
    }

    setExpenseOpen(false);
    setExDesc("");
    setExAmountUsd("");
    router.refresh();
  }

  async function handleDeleteExpense(expenseId: string) {
    setDeletingExpenseId(expenseId);
    await deleteB2BExpenseAction({ supplierId, expenseId });
    setDeletingExpenseId(null);
    router.refresh();
  }

  return (
    <div className="space-y-3">
      {/* Sub-selector minimalista */}
      <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200/90 bg-slate-100/90 p-0.5 dark:border-slate-700 dark:bg-slate-800/90">
        <button
          type="button"
          onClick={() => setSubView("mayoristas")}
          className={`flex h-8 items-center justify-center gap-1.5 rounded-lg text-xs transition-colors ${
            subView === "mayoristas"
              ? "bg-mint font-bold text-ink shadow-sm"
              : "font-medium text-secondary dark:text-slate-300"
          }`}
        >
          <Building2 className="h-3.5 w-3.5" />
          Mayoristas ({wholesalers.length})
        </button>
        <button
          type="button"
          onClick={() => setSubView("rentabilidad")}
          className={`flex h-8 items-center justify-center gap-1.5 rounded-lg text-xs transition-colors ${
            subView === "rentabilidad"
              ? "bg-mint font-bold text-ink shadow-sm"
              : "font-medium text-secondary dark:text-slate-300"
          }`}
        >
          <TrendingUp className="h-3.5 w-3.5" />
          Rentabilidad mensual
        </button>
      </div>

      {/* SUB-VISTA 1: MAYORISTAS Y CUENTAS POR PAGAR */}
      {subView === "mayoristas" && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setWError(null);
                setWholesalerOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              Mayorista
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={wholesalers.length === 0}
              onClick={() => openPurchaseModal()}
            >
              <Receipt className="h-3.5 w-3.5" />
              Registrar compra
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={wholesalers.length === 0}
              onClick={() => openPaymentModal()}
            >
              <DollarSign className="h-3.5 w-3.5" />
              Abonar mayorista
            </Button>
          </div>

          {wholesalers.length === 0 ? (
            <Card padding="md" className="text-center text-xs text-secondary">
              Registra tus distribuidores/mayoristas para llevar sus cuentas por pagar y abonos.
            </Card>
          ) : (
            <div className="space-y-2">
              {wholesalerSummaries.map(
                ({ wholesaler, purchasedUsd, paidUsd, pendingUsd }) => (
                  <Card
                    key={wholesaler.id}
                    padding="sm"
                    className="flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-sm font-bold text-ocean dark:text-slate-100">
                        {wholesaler.name}
                      </p>
                      <p className="text-[11px] text-secondary">
                        Comprado: <strong className="price">{formatUsd(purchasedUsd)}</strong> ·
                        Pagado: <strong className="price">{formatUsd(paidUsd)}</strong>
                      </p>
                      {wholesaler.location && (
                        <p className="text-[11px] text-secondary">
                          {wholesaler.location}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="mr-1 text-right">
                        <p className="text-[10px] text-secondary">Por pagar</p>
                        <p
                          className={`price text-sm font-extrabold ${
                            pendingUsd > 0
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-emerald-600"
                          }`}
                        >
                          {formatUsd(pendingUsd)}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => openPurchaseModal(wholesaler.id)}
                        className="inline-flex h-8 items-center rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
                      >
                        + Compra
                      </button>
                      <button
                        type="button"
                        onClick={() => openPaymentModal(wholesaler.id)}
                        className="inline-flex h-8 items-center rounded-lg bg-mint px-2.5 text-[11px] font-bold text-ink hover:bg-mint-hover"
                      >
                        Abonar
                      </button>
                    </div>
                  </Card>
                )
              )}
            </div>
          )}

          {purchases.length > 0 && (
            <div className="space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wide text-secondary">
                Notas / compras recientes ({purchases.length})
              </h2>
              <Card
                padding="none"
                className="divide-y divide-slate-200/70 dark:divide-slate-800"
              >
                {purchases.slice(0, 10).map((purchase) => {
                  const wNameLabel =
                    wholesalersById.get(purchase.wholesaler_id)?.name ??
                    "Mayorista";
                  const meta = PURCHASE_STATUS_META[purchase.status];
                  const rem = Math.max(
                    0,
                    roundMoney(
                      Number(purchase.total_usd) - Number(purchase.paid_usd)
                    )
                  );
                  return (
                    <div
                      key={purchase.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-ocean dark:text-slate-100">
                            {wNameLabel}
                          </span>
                          <Badge variant={meta.variant}>{meta.label}</Badge>
                        </div>
                        <p className="text-[11px] text-secondary">
                          {formatDateShort(purchase.purchased_at)}
                          {purchase.reference_code
                            ? ` · Nota ${purchase.reference_code}`
                            : ""}
                          {purchase.notes ? ` · ${purchase.notes}` : ""}
                        </p>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <div className="text-right">
                          <p className="price font-bold text-ocean dark:text-slate-100">
                            {formatUsd(purchase.total_usd)}
                          </p>
                          {rem > 0 && (
                            <p className="price text-[10px] text-amber-600 dark:text-amber-400">
                              Resta {formatUsd(rem)}
                            </p>
                          )}
                        </div>
                        {purchase.status !== "PAGADO" && (
                          <button
                            type="button"
                            onClick={() =>
                              openPaymentModal(purchase.wholesaler_id, purchase)
                            }
                            className="inline-flex h-7 items-center rounded-lg bg-mint px-2 text-[11px] font-bold text-ink hover:bg-mint-hover"
                          >
                            Abonar nota
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </Card>
            </div>
          )}

          {wholesalerPayments.length > 0 && (
            <div className="space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wide text-secondary">
                Últimos abonos a mayoristas ({wholesalerPayments.length})
              </h2>
              <Card
                padding="none"
                className="divide-y divide-slate-200/70 dark:divide-slate-800"
              >
                {wholesalerPayments.slice(0, 10).map((pay) => {
                  const wNameLabel =
                    wholesalersById.get(pay.wholesaler_id)?.name ?? "Mayorista";
                  return (
                    <div
                      key={pay.id}
                      className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                    >
                      <div className="space-y-0.5">
                        <p className="font-semibold text-ocean dark:text-slate-100">
                          {wNameLabel} ·{" "}
                          {B2B_PAYMENT_METHOD_LABELS[pay.payment_method]}
                        </p>
                        <p className="text-[11px] text-secondary">
                          {formatDateShort(pay.paid_at)}
                          {pay.purchase_id ? " · Nota puntual" : " · Saldo acumulado"}
                          {pay.reference ? ` · Ref. ${pay.reference}` : ""}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="price font-bold text-emerald-600">
                          {formatUsd(pay.amount_usd)}
                        </p>
                        {pay.amount_bs && (
                          <p className="price text-[10px] text-secondary">
                            {formatBs(pay.amount_bs)}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </Card>
            </div>
          )}
        </div>
      )}

      {/* SUB-VISTA 2: RENTABILIDAD MENSUAL Y GASTOS */}
      {subView === "rentabilidad" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <select
              aria-label="Seleccionar mes de rentabilidad"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold capitalize text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabel(m)}
                </option>
              ))}
            </select>

            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setExError(null);
                setExpenseOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              Registrar gasto
            </Button>
          </div>

          <Card padding="md" className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold capitalize text-ocean dark:text-slate-100">
                Balance · {formatMonthLabel(selectedMonth)}
              </span>
              <Badge
                variant={monthlyStats.netProfitUsd >= 0 ? "success" : "danger"}
              >
                Margen {monthlyStats.marginPct}%
              </Badge>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-secondary">
                  Ventas ({monthlyStats.ordersCount} pedidos)
                </span>
                <span className="price font-bold text-ocean dark:text-slate-100">
                  {formatUsd(monthlyStats.salesUsd)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-secondary">Cobrado de esos pedidos</span>
                <span className="price font-semibold text-emerald-600">
                  {formatUsd(monthlyStats.collectedMonthOrdersUsd)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-secondary">
                  {monthlyStats.monthPurchasesUsd > 0
                    ? "Compras a mayoristas"
                    : "Costo estimado ítems"}
                </span>
                <span className="price font-semibold text-ocean dark:text-slate-200">
                  −
                  {formatUsd(
                    monthlyStats.monthPurchasesUsd > 0
                      ? monthlyStats.monthPurchasesUsd
                      : monthlyStats.monthItemCostsUsd
                  )}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-secondary">Gastos operativos</span>
                <span className="price font-semibold text-ocean dark:text-slate-200">
                  −{formatUsd(monthlyStats.monthExpensesUsd)}
                </span>
              </div>
              <div className="flex items-baseline justify-between border-t border-slate-200/80 pt-2 dark:border-slate-800">
                <span className="font-bold text-ocean dark:text-slate-100">
                  Utilidad neta del mes
                </span>
                <span
                  className={`price text-lg font-extrabold ${
                    monthlyStats.netProfitUsd >= 0
                      ? "text-emerald-600"
                      : "text-red-600"
                  }`}
                >
                  {formatUsd(monthlyStats.netProfitUsd)}
                </span>
              </div>
              <div className="flex justify-between text-[11px] text-secondary">
                <span>Caja libre real acumulada</span>
                <strong className="price text-ocean dark:text-slate-100">
                  {formatUsd(monthlyStats.realFreeCashUsd)}
                </strong>
              </div>
            </div>
          </Card>

          <div className="grid gap-3 sm:grid-cols-2">
            <Card padding="sm" className="space-y-2">
              <p className="text-xs font-bold text-ocean dark:text-slate-100">
                Top comercios del mes
              </p>
              {monthlyStats.topClients.length === 0 ? (
                <p className="text-[11px] text-secondary">Sin ventas en este mes.</p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {monthlyStats.topClients.map((c) => (
                    <li
                      key={c.name}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="truncate text-ocean dark:text-slate-200">
                        {c.name}
                      </span>
                      <span className="price shrink-0 font-bold text-ocean dark:text-slate-100">
                        {formatUsd(c.salesUsd)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card padding="sm" className="space-y-2">
              <p className="text-xs font-bold text-ocean dark:text-slate-100">
                Top productos del mes
              </p>
              {monthlyStats.topProducts.length === 0 ? (
                <p className="text-[11px] text-secondary">Sin ventas en este mes.</p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {monthlyStats.topProducts.map((p) => (
                    <li
                      key={p.name}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="truncate text-ocean dark:text-slate-200">
                        {p.qty}× {p.name}
                      </span>
                      <span className="price shrink-0 font-bold text-ocean dark:text-slate-100">
                        {formatUsd(p.salesUsd)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <div className="space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wide text-secondary">
              Gastos operativos del mes ({monthlyStats.monthExpenses.length})
            </h2>
            {monthlyStats.monthExpenses.length === 0 ? (
              <Card padding="sm" className="text-xs text-secondary">
                No hay gastos registrados en {formatMonthLabel(selectedMonth)}.
              </Card>
            ) : (
              <Card
                padding="none"
                className="divide-y divide-slate-200/70 dark:divide-slate-800"
              >
                {monthlyStats.monthExpenses.map((exp) => (
                  <div
                    key={exp.id}
                    className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="truncate font-semibold text-ocean dark:text-slate-100">
                        {exp.description}
                      </p>
                      <p className="text-[11px] text-secondary">
                        {B2B_EXPENSE_CATEGORY_LABELS[exp.category]} ·{" "}
                        {formatDateShort(exp.incurred_at)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="price font-bold text-ocean dark:text-slate-100">
                        {formatUsd(exp.amount_usd)}
                      </span>
                      <button
                        type="button"
                        disabled={deletingExpenseId === exp.id}
                        onClick={() => handleDeleteExpense(exp.id)}
                        aria-label={`Eliminar gasto ${exp.description}`}
                        className="rounded p-1 text-secondary hover:bg-red-50 hover:text-red-600 disabled:opacity-40 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </Card>
            )}
          </div>
        </div>
      )}

      {/* MODAL 1: NUEVO MAYORISTA */}
      <BottomSheet
        open={wholesalerOpen}
        onClose={() => setWholesalerOpen(false)}
        title="Registrar mayorista"
      >
        <form onSubmit={handleCreateWholesaler} className="space-y-2.5">
          <input
            type="text"
            required
            value={wName}
            onChange={(e) => setWName(e.target.value)}
            placeholder="Nombre del distribuidor / mayorista *"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="tel"
              value={wPhone}
              onChange={(e) => setWPhone(e.target.value)}
              placeholder="Teléfono (opcional)"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              value={wLocation}
              onChange={(e) => setWLocation(e.target.value)}
              placeholder="Zona (ej. Quinta Crespo)"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          <input
            type="text"
            value={wNotes}
            onChange={(e) => setWNotes(e.target.value)}
            placeholder="Notas o productos que vende (opcional)"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          {wError && <p className="text-xs font-medium text-red-600">{wError}</p>}
          <Button type="submit" variant="primary" size="lg" fullWidth disabled={wBusy}>
            {wBusy ? "Guardando..." : "Guardar mayorista"}
          </Button>
        </form>
      </BottomSheet>

      {/* MODAL 2: COMPRA EN MAYORISTA */}
      <BottomSheet
        open={purchaseOpen}
        onClose={() => setPurchaseOpen(false)}
        title="Registrar compra a mayorista"
      >
        <form onSubmit={handleRecordPurchase} className="space-y-2.5">
          <select
            value={pWholesalerId}
            onChange={(e) => setPWholesalerId(e.target.value)}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {wholesalers.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>

          <div>
            <label className="mb-1 block text-[11px] text-secondary">
              Enlazar a factura / pedido (opcional)
            </label>
            <select
              value={pOrderId}
              onChange={(e) => setPOrderId(e.target.value)}
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="">Compra general (sin enlazar a factura)</option>
              {orders
                .filter(isB2BOrderBillable)
                .sort((a, b) => b.order_number - a.order_number)
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    #{formatB2BOrderNumber(o.order_number)} ·{" "}
                    {o.client?.business_name ?? "Comercio"} ·{" "}
                    {formatUsd(o.total_usd)}
                  </option>
                ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={pTotalUsd}
              onChange={(e) => setPTotalUsd(e.target.value)}
              placeholder="Total USD *"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              value={pRef}
              onChange={(e) => setPRef(e.target.value)}
              placeholder="Nro. nota / factura"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-secondary">
              Fecha límite de pago (opcional)
            </label>
            <input
              type="date"
              value={pDueDate}
              onChange={(e) => setPDueDate(e.target.value)}
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          <input
            type="text"
            value={pNotes}
            onChange={(e) => setPNotes(e.target.value)}
            placeholder="Detalle rápido (opcional)"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />

          {pError && <p className="text-xs font-medium text-red-600">{pError}</p>}
          <Button type="submit" variant="primary" size="lg" fullWidth disabled={pBusy}>
            {pBusy ? "Guardando..." : "Registrar compra"}
          </Button>
        </form>
      </BottomSheet>

      {/* MODAL 3: ABONO A MAYORISTA */}
      <BottomSheet
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title="Registrar abono a mayorista"
      >
        <form
          onSubmit={handleRecordWholesalerPayment}
          className="max-h-[74dvh] space-y-2.5 overflow-y-auto pr-0.5"
        >
          <select
            value={wpWholesalerId}
            onChange={(e) => {
              setWpWholesalerId(e.target.value);
              setWpPurchaseId("");
            }}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {wholesalers.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>

          <div>
            <label className="mb-1 block text-[11px] text-secondary">
              Enlazar a factura / pedido (opcional)
            </label>
            <select
              value={pOrderId}
              onChange={(e) => setPOrderId(e.target.value)}
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="">Compra general (sin enlazar a factura)</option>
              {orders
                .filter(isB2BOrderBillable)
                .sort((a, b) => b.order_number - a.order_number)
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    #{formatB2BOrderNumber(o.order_number)} ·{" "}
                    {o.client?.business_name ?? "Comercio"} ·{" "}
                    {formatUsd(o.total_usd)}
                  </option>
                ))}
            </select>
          </div>

          <select
            value={wpPurchaseId}
            onChange={(e) => setWpPurchaseId(e.target.value)}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="">Abono al saldo acumulado del mayorista</option>
            {openPurchasesForSelectedWholesaler.map((p) => {
              const rem = Math.max(
                0,
                roundMoney(Number(p.total_usd) - Number(p.paid_usd))
              );
              return (
                <option key={p.id} value={p.id}>
                  Nota {p.reference_code || formatDateShort(p.purchased_at)} · Resta{" "}
                  {formatUsd(rem)}
                </option>
              );
            })}
          </select>

          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={wpAmountUsd}
              onChange={(e) => setWpAmountUsd(e.target.value)}
              placeholder="Monto USD *"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <div className="grid h-10 grid-cols-3 rounded-xl border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setWpRateType("USD")}
                className={`rounded-lg text-[11px] ${
                  wpRateType === "USD"
                    ? "bg-mint font-bold text-ink"
                    : "text-secondary dark:text-slate-300"
                }`}
              >
                BCV $
              </button>
              <button
                type="button"
                onClick={() => setWpRateType("EUR")}
                className={`rounded-lg text-[11px] ${
                  wpRateType === "EUR"
                    ? "bg-mint font-bold text-ink"
                    : "text-secondary dark:text-slate-300"
                }`}
              >
                BCV €
              </button>
              <button
                type="button"
                onClick={() => setWpRateType("USDT")}
                className={`rounded-lg text-[11px] ${
                  wpRateType === "USDT"
                    ? "bg-mint font-bold text-ink"
                    : "text-secondary dark:text-slate-300"
                }`}
              >
                USDT
              </button>
            </div>
          </div>

          <p className="price rounded-xl bg-slate-50 px-3 py-2 text-xs text-secondary dark:bg-slate-900">
            Equivalente:{" "}
            <strong className="text-ocean dark:text-slate-100">
              {formatBs(
                usdToBs(
                  Number(wpAmountUsd || 0),
                  wpRateType === "EUR"
                    ? tasaBcvEur
                    : wpRateType === "USDT"
                    ? tasaUsdt
                    : tasaBcvUsd
                )
              )}
            </strong>{" "}
            (tasa Bs.{" "}
            {(wpRateType === "EUR"
              ? tasaBcvEur
              : wpRateType === "USDT"
              ? tasaUsdt
              : tasaBcvUsd
            ).toFixed(2)}
            )
          </p>

          <div className="grid grid-cols-2 gap-2">
            <select
              value={wpMethod}
              onChange={(e) => setWpMethod(e.target.value as B2BPaymentMethod)}
              className="h-10 rounded-xl border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              {(Object.keys(B2B_PAYMENT_METHOD_LABELS) as B2BPaymentMethod[]).map(
                (m) => (
                  <option key={m} value={m}>
                    {B2B_PAYMENT_METHOD_LABELS[m]}
                  </option>
                )
              )}
            </select>
            <input
              type="text"
              value={wpRef}
              onChange={(e) => setWpRef(e.target.value)}
              placeholder="Referencia (opc.)"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          <input
            type="text"
            value={wpNotes}
            onChange={(e) => setWpNotes(e.target.value)}
            placeholder="Nota (opcional)"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />

          {wpError && <p className="text-xs font-medium text-red-600">{wpError}</p>}
          <Button type="submit" variant="primary" size="lg" fullWidth disabled={wpBusy}>
            <Check className="h-4 w-4" />
            {wpBusy ? "Guardando abono..." : "Confirmar abono"}
          </Button>
        </form>
      </BottomSheet>

      {/* MODAL 4: GASTO OPERATIVO */}
      <BottomSheet
        open={expenseOpen}
        onClose={() => setExpenseOpen(false)}
        title="Registrar gasto operativo"
      >
        <form onSubmit={handleCreateExpense} className="space-y-2.5">
          <select
            value={exCat}
            onChange={(e) => setExCat(e.target.value as B2BExpenseCategory)}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {(
              Object.keys(B2B_EXPENSE_CATEGORY_LABELS) as B2BExpenseCategory[]
            ).map((cat) => (
              <option key={cat} value={cat}>
                {B2B_EXPENSE_CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            value={exDesc}
            onChange={(e) => setExDesc(e.target.value)}
            placeholder="Descripción (ej. Gasolina reparto Chacao) *"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <input
            type="number"
            step="0.01"
            min="0.01"
            required
            value={exAmountUsd}
            onChange={(e) => setExAmountUsd(e.target.value)}
            placeholder="Monto USD *"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          {exError && <p className="text-xs font-medium text-red-600">{exError}</p>}
          <Button type="submit" variant="primary" size="lg" fullWidth disabled={exBusy}>
            {exBusy ? "Guardando..." : "Guardar gasto"}
          </Button>
        </form>
      </BottomSheet>
    </div>
  );
}
