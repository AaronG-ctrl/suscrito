"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Minus, Plus, Trash2 } from "lucide-react";
import { createB2BOrderForClientAction } from "@/app/business/panel/actions";
import { BusinessCreditDaysSelector } from "@/components/business/BusinessCreditDaysSelector";
import { BusinessDeliveryDateSelector } from "@/components/business/BusinessDeliveryDateSelector";
import { BusinessIvaSummaryCard } from "@/components/business/BusinessIvaSummaryCard";
import { BusinessRateSelector } from "@/components/business/BusinessRateSelector";
import { getCaracasTodayIso } from "@/lib/b2bFollowups";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import {
  normalizeB2BRateType,
  resolveB2BRateValue,
  type B2BRateSnapshot,
  type B2BRateType,
} from "@/lib/b2bRates";
import { formatUsd, roundMoney, usdToBs } from "@/lib/pricing";
import {
  B2B_PAYMENT_MODALITY_LABELS,
  type B2BClient,
  type B2BPaymentModality,
  type B2BSupplier,
} from "@/types/business";
import { normalizeText, type PanelProductRow } from "./panelShared";

interface BusinessCreateOrderSheetProps {
  open: boolean;
  preselectedClientId?: string;
  lockedClient?: boolean;
  supplier: B2BSupplier;
  clients: B2BClient[];
  products: PanelProductRow[];
  rateSnapshot: B2BRateSnapshot;
  onClose: () => void;
  onCreated: () => void;
}

export function BusinessCreateOrderSheet({
  open,
  preselectedClientId,
  lockedClient = false,
  supplier,
  clients,
  products,
  rateSnapshot,
  onClose,
  onCreated,
}: BusinessCreateOrderSheetProps) {
  const [orderClientId, setOrderClientId] = useState("");
  const [orderProdQuery, setOrderProdQuery] = useState("");
  const [orderCart, setOrderCart] = useState<Record<string, number>>({});
  const [orderIva, setOrderIva] = useState(false);
  const [orderModality, setOrderModality] =
    useState<B2BPaymentModality>("CONTRA_ENTREGA");
  const [orderCreditDays, setOrderCreditDays] = useState(14);
  const [orderDeliveryDate, setOrderDeliveryDate] = useState(() =>
    getCaracasTodayIso()
  );
  const [orderRateType, setOrderRateType] = useState<B2BRateType>("USD");
  const [orderCustomRate, setOrderCustomRate] = useState("");
  const [orderNotes, setOrderNotes] = useState("");
  const [createOrderBusy, setCreateOrderBusy] = useState(false);
  const [createOrderError, setCreateOrderError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const targetClient =
      clients.find((c) => c.id === preselectedClientId) ?? clients[0] ?? null;
    setOrderClientId(targetClient?.id ?? "");
    setOrderIva(Boolean(targetClient?.default_requires_iva));
    setOrderModality("CONTRA_ENTREGA");
    setOrderCreditDays(
      Math.max(1, Number(targetClient?.payment_terms_days || 14))
    );
    setOrderDeliveryDate(getCaracasTodayIso());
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
  }, [open, preselectedClientId, clients]);

  const orderModalProducts = useMemo(() => {
    const q = normalizeText(orderProdQuery);
    return products
      .filter((p) => p.active)
      .filter((p) => {
        if (!q) return true;
        return normalizeText(
          `${p.name} ${p.presentation} ${p.sku ?? ""}`
        ).includes(q);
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
    };
  }, [
    orderDraftLines,
    orderIva,
    supplier.default_iva_pct,
    orderRateType,
    orderCustomRate,
    rateSnapshot,
  ]);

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
      creditDays: orderModality === "CREDITO" ? orderCreditDays : undefined,
      scheduledDeliveryDate: orderDeliveryDate,
      rateType: orderRateType,
      customRateBs:
        orderRateType === "CUSTOM" &&
        Number.isFinite(parsedCustom) &&
        parsedCustom > 0
          ? parsedCustom
          : null,
      notes: orderNotes,
    });

    setCreateOrderBusy(false);
    if (!res.ok) {
      setCreateOrderError(res.error || "No se pudo crear el pedido.");
      return;
    }

    onCreated();
  }

  const lockedTargetClient = useMemo(
    () =>
      lockedClient && preselectedClientId
        ? clients.find((c) => c.id === preselectedClientId) ?? null
        : null,
    [lockedClient, preselectedClientId, clients]
  );

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={
        lockedTargetClient
          ? `Crear pedido · ${lockedTargetClient.business_name}`
          : "Crear pedido para comercio"
      }
    >
      <form
        onSubmit={handleCreateOrderForClient}
        className="max-h-[74dvh] space-y-3 overflow-y-auto pr-0.5"
      >
        {lockedTargetClient ? (
          <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900/50">
            <span className="text-secondary">Pedido para:</span>
            <span className="font-bold text-ocean dark:text-slate-100">
              {lockedTargetClient.business_name}
            </span>
          </div>
        ) : (
          <select
            value={orderClientId}
            onChange={(e) => {
              const id = e.target.value;
              setOrderClientId(id);
              const cl = clients.find((c) => c.id === id);
              if (cl) {
                setOrderIva(Boolean(cl.default_requires_iva));
                setOrderCreditDays(Math.max(1, Number(cl.payment_terms_days || 14)));
                setOrderRateType(
                  normalizeB2BRateType(cl.preferred_rate_type || "USD")
                );
                setOrderCustomRate(
                  cl.custom_rate_bs ? String(cl.custom_rate_bs) : ""
                );
              }
            }}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.business_name}
              </option>
            ))}
          </select>
        )}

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
                      {product.presentation} ·{" "}
                      {formatUsd(product.sale_price_usd)} c/u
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

          {orderModality === "CREDITO" && (
            <BusinessCreditDaysSelector
              creditDays={orderCreditDays}
              onChangeCreditDays={setOrderCreditDays}
            />
          )}

          <BusinessDeliveryDateSelector
            value={orderDeliveryDate}
            onChange={setOrderDeliveryDate}
          />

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
  );
}
