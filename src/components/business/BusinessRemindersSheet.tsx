"use client";

import React, { useMemo, useState } from "react";
import { BellRing, Clock, DollarSign, MessageCircle, RotateCcw } from "lucide-react";
import type { PanelOrderRow } from "@/components/business/BusinessPanelClient";
import { Badge } from "@/components/ui/Badge";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Card } from "@/components/ui/Card";
import type { B2BRateCurrency } from "@/lib/bcv";
import { formatBs, formatUsd, roundMoney, usdToBs } from "@/lib/pricing";
import type { B2BClient, B2BSupplier } from "@/types/business";

const PUBLIC_BUSINESS_URL = "https://suscrito-omega.vercel.app/business";
const PUBLIC_ACCOUNT_URL = "https://suscrito-omega.vercel.app/business/cuenta";

interface BusinessRemindersSheetProps {
  open: boolean;
  onClose: () => void;
  supplier: B2BSupplier;
  orders: PanelOrderRow[];
  clients: B2BClient[];
  tasaBcvUsd: number;
  tasaBcvEur: number;
  rateMode: B2BRateCurrency;
}

type ReminderTab = "cobranza" | "reposicion";

function daysSince(iso: string | null | undefined): number {
  if (!iso) return 0;
  const diffMs = Date.now() - new Date(iso).getTime();
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}

function buildWaUrl(phone: string | null | undefined, message: string): string | null {
  if (!phone) return null;
  const digits = phone.replace(/[^0-9]/g, "");
  if (!digits) return null;
  const normalized = digits.startsWith("58")
    ? digits
    : `58${digits.replace(/^0/, "")}`;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export function BusinessRemindersSheet({
  open,
  onClose,
  supplier,
  orders,
  clients,
  tasaBcvUsd,
  tasaBcvEur,
  rateMode,
}: BusinessRemindersSheetProps) {
  const [tab, setTab] = useState<ReminderTab>("cobranza");
  const activeRate = rateMode === "EUR" ? tasaBcvEur : tasaBcvUsd;
  const rateLabel = rateMode === "EUR" ? "BCV €" : "BCV $";

  const { collectionAlerts, restockAlerts } = useMemo(() => {
    const todayIso = new Date(Date.now() - 4 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    const activeOrders = orders.filter(
      (o) => o.delivery_status !== "CANCELADO" && o.payment_status !== "ANULADO"
    );

    const clientsById = new Map<string, B2BClient>();
    for (const c of clients) clientsById.set(c.id, c);

    // 1. Alertas de cobranza agrupadas por comercio
    const debtByClient = new Map<
      string,
      {
        client: B2BClient;
        pendingUsd: number;
        openOrders: PanelOrderRow[];
        isOverdue: boolean;
        maxDaysDelivered: number;
      }
    >();

    for (const o of activeOrders) {
      const bal = Math.max(
        0,
        roundMoney(Number(o.total_usd || 0) - Number(o.paid_usd || 0))
      );
      if (bal <= 0.01) continue;
      const client = clientsById.get(o.client_id);
      if (!client) continue;

      const entry = debtByClient.get(client.id) ?? {
        client,
        pendingUsd: 0,
        openOrders: [],
        isOverdue: false,
        maxDaysDelivered: 0,
      };

      entry.pendingUsd = roundMoney(entry.pendingUsd + bal);
      entry.openOrders.push(o);
      if (o.due_date && o.due_date < todayIso) {
        entry.isOverdue = true;
      }
      if (o.delivered_at) {
        entry.maxDaysDelivered = Math.max(
          entry.maxDaysDelivered,
          daysSince(o.delivered_at)
        );
      }
      debtByClient.set(client.id, entry);
    }

    const collectionAlerts = Array.from(debtByClient.values()).sort((a, b) => {
      if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
      if (a.maxDaysDelivered !== b.maxDaysDelivered) {
        return b.maxDaysDelivered - a.maxDaysDelivered;
      }
      return b.pendingUsd - a.pendingUsd;
    });

    // 2. Alertas de reposición (último pedido >= 10 días)
    const latestOrderByClient = new Map<string, PanelOrderRow>();
    for (const o of activeOrders) {
      const prev = latestOrderByClient.get(o.client_id);
      if (!prev || o.created_at > prev.created_at) {
        latestOrderByClient.set(o.client_id, o);
      }
    }

    const restockAlerts: Array<{
      client: B2BClient;
      lastOrder: PanelOrderRow;
      daysAgo: number;
    }> = [];

    for (const [clientId, lastOrder] of latestOrderByClient.entries()) {
      const client = clientsById.get(clientId);
      if (!client) continue;
      const daysAgo = daysSince(lastOrder.created_at);
      if (daysAgo >= 10) {
        restockAlerts.push({ client, lastOrder, daysAgo });
      }
    }

    restockAlerts.sort((a, b) => b.daysAgo - a.daysAgo);

    return { collectionAlerts, restockAlerts };
  }, [orders, clients]);

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Recordatorios WhatsApp"
      subtitle={`${supplier.name} · ${rateLabel} Bs. ${activeRate.toFixed(2)}`}
    >
      <div className="max-h-[74dvh] space-y-3 overflow-y-auto pr-0.5">
        <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200/90 bg-slate-100/90 p-0.5 dark:border-slate-700 dark:bg-slate-800/90">
          <button
            type="button"
            onClick={() => setTab("cobranza")}
            className={`flex h-8 items-center justify-center gap-1.5 rounded-lg text-xs transition-colors ${
              tab === "cobranza"
                ? "bg-mint font-bold text-ink shadow-sm"
                : "font-medium text-secondary dark:text-slate-300"
            }`}
          >
            <DollarSign className="h-3.5 w-3.5" />
            Cobranza ({collectionAlerts.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("reposicion")}
            className={`flex h-8 items-center justify-center gap-1.5 rounded-lg text-xs transition-colors ${
              tab === "reposicion"
                ? "bg-mint font-bold text-ink shadow-sm"
                : "font-medium text-secondary dark:text-slate-300"
            }`}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reposición ({restockAlerts.length})
          </button>
        </div>

        {tab === "cobranza" && (
          <div className="space-y-2">
            {collectionAlerts.length === 0 ? (
              <Card padding="md" className="text-center text-xs text-secondary">
                No hay comercios con saldos pendientes en este momento.
              </Card>
            ) : (
              collectionAlerts.map((alert) => {
                const pendingBs = usdToBs(alert.pendingUsd, activeRate);
                const ordersLine = alert.openOrders
                  .slice(0, 3)
                  .map((o) => {
                    const bal = roundMoney(
                      Number(o.total_usd) - Number(o.paid_usd)
                    );
                    return `• Pedido #${o.order_number}: ${formatUsd(bal)}`;
                  })
                  .join("\n");

                const msg = [
                  `Hola ${alert.client.business_name}, te saluda ${supplier.name}.`,
                  `Te compartimos el recordatorio de tu saldo pendiente:`,
                  ordersLine,
                  `Total pendiente: ${formatUsd(alert.pendingUsd)} (${formatBs(pendingBs)} a ${rateLabel})`,
                  `Puedes ver el detalle exacto de productos y abonos aquí: ${PUBLIC_ACCOUNT_URL}`,
                ].join("\n");

                const waUrl = buildWaUrl(alert.client.phone, msg);

                return (
                  <Card
                    key={alert.client.id}
                    padding="sm"
                    className="flex flex-wrap items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-xs font-bold text-ocean dark:text-slate-100">
                          {alert.client.business_name}
                        </p>
                        {alert.isOverdue ? (
                          <Badge variant="danger">Vencido</Badge>
                        ) : alert.maxDaysDelivered >= 5 ? (
                          <Badge variant="warning">
                            {alert.maxDaysDelivered}d entregado
                          </Badge>
                        ) : (
                          <Badge variant="info">
                            {alert.openOrders.length}{" "}
                            {alert.openOrders.length === 1 ? "pedido" : "pedidos"}
                          </Badge>
                        )}
                      </div>
                      <p className="price text-xs font-extrabold text-amber-600 dark:text-amber-400">
                        {formatUsd(alert.pendingUsd)}{" "}
                        <span className="font-normal text-secondary">
                          · {formatBs(pendingBs)}
                        </span>
                      </p>
                    </div>

                    {waUrl ? (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-mint px-2.5 text-[11px] font-bold text-ink hover:bg-mint-hover"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        Cobrar
                      </a>
                    ) : (
                      <span className="text-[11px] text-secondary">Sin telf.</span>
                    )}
                  </Card>
                );
              })
            )}
          </div>
        )}

        {tab === "reposicion" && (
          <div className="space-y-2">
            {restockAlerts.length === 0 ? (
              <Card padding="md" className="space-y-1.5 text-center text-xs text-secondary">
                <BellRing className="mx-auto h-5 w-5 text-mint-hover dark:text-mint" />
                <p>
                  Cuando un comercio tenga 10 días o más sin pedir aparecerá aquí para recordarle reponer en 1 toque.
                </p>
              </Card>
            ) : (
              restockAlerts.map(({ client, lastOrder, daysAgo }) => {
                const topItems = lastOrder.items
                  .slice(0, 3)
                  .map((i) => `${i.qty}× ${i.product_name}`)
                  .join(", ");

                const msg = [
                  `Hola ${client.business_name}, ¿cómo estás? Te escribimos de ${supplier.name}.`,
                  `Hace ${daysAgo} días fue tu último pedido (#${lastOrder.order_number}: ${topItems}).`,
                  `¿Necesitas reponer insumos esta semana? Puedes repetir tu pedido en 1 toque aquí: ${PUBLIC_BUSINESS_URL}`,
                ].join("\n");

                const waUrl = buildWaUrl(client.phone, msg);

                return (
                  <Card
                    key={client.id}
                    padding="sm"
                    className="flex flex-wrap items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-xs font-bold text-ocean dark:text-slate-100">
                          {client.business_name}
                        </p>
                        <Badge variant="neutral">
                          <Clock className="h-3 w-3" />
                          {daysAgo}d
                        </Badge>
                      </div>
                      <p className="truncate text-[11px] text-secondary">
                        Último: {topItems || `Pedido #${lastOrder.order_number}`}
                      </p>
                    </div>

                    {waUrl ? (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-mint px-2.5 text-[11px] font-bold text-ink hover:bg-mint-hover"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        Recordar
                      </a>
                    ) : (
                      <span className="text-[11px] text-secondary">Sin telf.</span>
                    )}
                  </Card>
                );
              })
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
