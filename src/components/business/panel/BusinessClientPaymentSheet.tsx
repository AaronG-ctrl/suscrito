"use client";

import React, { useEffect, useMemo, useState } from "react";
import { recordB2BClientPaymentAction } from "@/app/business/panel/actions";
import { BusinessRateSelector } from "@/components/business/BusinessRateSelector";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import {
  normalizeB2BRateType,
  resolveB2BRateValue,
  type B2BRateSnapshot,
  type B2BRateType,
} from "@/lib/b2bRates";
import { formatBs, formatUsd, roundMoney, usdToBs } from "@/lib/pricing";
import {
  B2B_PAYMENT_METHOD_LABELS,
  formatB2BOrderNumber,
  isB2BOrderBillable,
  type B2BClient,
  type B2BPaymentMethod,
} from "@/types/business";
import type { PanelOrderRow } from "./panelShared";

interface BusinessClientPaymentSheetProps {
  open: boolean;
  supplierId: string;
  client: B2BClient | null;
  clientOrders: PanelOrderRow[];
  initialOrderId?: string | null;
  rateSnapshot: B2BRateSnapshot;
  onClose: () => void;
  onSaved: () => void;
}

type PaymentAllocationMode = "FIFO" | "SPECIFIC";

export function BusinessClientPaymentSheet({
  open,
  supplierId,
  client,
  clientOrders,
  initialOrderId,
  rateSnapshot,
  onClose,
  onSaved,
}: BusinessClientPaymentSheetProps) {
  const [mode, setMode] = useState<PaymentAllocationMode>("FIFO");
  const [selectedOrderId, setSelectedOrderId] = useState("");
  const [amountUsdInput, setAmountUsdInput] = useState("");
  const [method, setMethod] = useState<B2BPaymentMethod>("PAGO_MOVIL");
  const [rateType, setRateType] = useState<B2BRateType>("USD");
  const [customRateBs, setCustomRateBs] = useState("");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openOrders = useMemo(() => {
    return clientOrders
      .filter((o) => isB2BOrderBillable(o))
      .map((o) => ({
        order: o,
        balanceUsd: Math.max(
          0,
          roundMoney(Number(o.total_usd || 0) - Number(o.paid_usd || 0))
        ),
      }))
      .filter((item) => item.balanceUsd > 0.009)
      .sort((a, b) => a.order.order_number - b.order.order_number);
  }, [clientOrders]);

  const totalPendingUsd = useMemo(
    () =>
      roundMoney(openOrders.reduce((acc, item) => acc + item.balanceUsd, 0)),
    [openOrders]
  );

  useEffect(() => {
    if (!open || !client) return;

    const matchingInitial = initialOrderId
      ? openOrders.find((item) => item.order.id === initialOrderId)
      : undefined;

    if (matchingInitial) {
      setMode("SPECIFIC");
      setSelectedOrderId(matchingInitial.order.id);
      setAmountUsdInput(matchingInitial.balanceUsd.toFixed(2));
      setRateType(
        normalizeB2BRateType(
          matchingInitial.order.exchange_rate_type ||
            client.preferred_rate_type ||
            "USD"
        )
      );
      setCustomRateBs(
        matchingInitial.order.exchange_rate_type === "CUSTOM" &&
          matchingInitial.order.exchange_rate_bs
          ? String(matchingInitial.order.exchange_rate_bs)
          : client.custom_rate_bs
          ? String(client.custom_rate_bs)
          : ""
      );
    } else {
      setMode("FIFO");
      setSelectedOrderId(openOrders[0]?.order.id ?? "");
      setAmountUsdInput(totalPendingUsd > 0 ? totalPendingUsd.toFixed(2) : "");
      setRateType(normalizeB2BRateType(client.preferred_rate_type || "USD"));
      setCustomRateBs(
        client.custom_rate_bs ? String(client.custom_rate_bs) : ""
      );
    }

    setMethod("PAGO_MOVIL");
    setReference("");
    setNotes("");
    setError(null);
  }, [open, client, initialOrderId, openOrders, totalPendingUsd]);

  const selectedSpecificItem = useMemo(
    () => openOrders.find((item) => item.order.id === selectedOrderId) ?? openOrders[0],
    [openOrders, selectedOrderId]
  );

  const maxAmountUsd =
    mode === "SPECIFIC"
      ? selectedSpecificItem?.balanceUsd ?? 0
      : totalPendingUsd;

  const parsedAmount = roundMoney(Number(amountUsdInput || 0));
  const parsedCustomRate = Number(customRateBs);
  const resolvedRate = resolveB2BRateValue(
    rateType,
    rateSnapshot,
    Number.isFinite(parsedCustomRate) && parsedCustomRate > 0
      ? parsedCustomRate
      : null
  );

  const fifoPreview = useMemo(() => {
    if (
      mode !== "FIFO" ||
      !Number.isFinite(parsedAmount) ||
      parsedAmount <= 0 ||
      parsedAmount > totalPendingUsd + 0.01
    ) {
      return [];
    }

    let remaining = Math.min(parsedAmount, totalPendingUsd);
    const rows: Array<{
      orderId: string;
      orderNumber: number;
      applyUsd: number;
      closesInvoice: boolean;
    }> = [];

    for (const item of openOrders) {
      if (remaining <= 0.009) break;
      const applyUsd = roundMoney(Math.min(remaining, item.balanceUsd));
      if (applyUsd <= 0) continue;
      rows.push({
        orderId: item.order.id,
        orderNumber: item.order.order_number,
        applyUsd,
        closesInvoice: applyUsd >= item.balanceUsd - 0.01,
      });
      remaining = roundMoney(remaining - applyUsd);
    }

    return rows;
  }, [mode, parsedAmount, totalPendingUsd, openOrders]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!client || busy) return;

    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError("Ingresa un monto válido en USD.");
      return;
    }

    if (parsedAmount > maxAmountUsd + 0.01) {
      setError(
        `El abono no puede superar el saldo pendiente (${formatUsd(maxAmountUsd)}).`
      );
      return;
    }

    if (mode === "SPECIFIC" && !selectedSpecificItem) {
      setError("Selecciona una factura abierta.");
      return;
    }

    setError(null);
    setBusy(true);

    const res = await recordB2BClientPaymentAction({
      supplierId,
      clientId: client.id,
      orderId: mode === "SPECIFIC" ? selectedSpecificItem?.order.id : null,
      amountUsd: parsedAmount,
      rateType,
      customRateBs:
        rateType === "CUSTOM" &&
        Number.isFinite(parsedCustomRate) &&
        parsedCustomRate > 0
          ? parsedCustomRate
          : null,
      paymentMethod: method,
      reference,
      notes,
    });

    setBusy(false);
    if (!res.ok) {
      setError(res.error || "No se pudo registrar el abono.");
      return;
    }

    onSaved();
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={
        client ? `Registrar abono · ${client.business_name}` : "Registrar abono"
      }
      subtitle={
        totalPendingUsd > 0
          ? `Saldo pendiente total: ${formatUsd(totalPendingUsd)}`
          : "Sin facturas pendientes"
      }
    >
      {openOrders.length === 0 ? (
        <p className="py-3 text-center text-xs text-secondary">
          Este comercio no tiene facturas pendientes por cobrar.
        </p>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="max-h-[74dvh] space-y-3 overflow-y-auto pr-0.5"
        >
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setMode("FIFO");
                setError(null);
                setAmountUsdInput(totalPendingUsd.toFixed(2));
              }}
              className={`touch-manipulation rounded-xl border px-2.5 py-2 text-xs transition-colors ${
                mode === "FIFO"
                  ? "border-mint bg-mint font-bold text-ink"
                  : "border-slate-200 bg-white font-medium text-secondary hover:text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              Por antigüedad (auto)
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("SPECIFIC");
                setError(null);
                const fallbackItem = selectedSpecificItem ?? openOrders[0];
                if (fallbackItem) {
                  setSelectedOrderId(fallbackItem.order.id);
                  setAmountUsdInput(fallbackItem.balanceUsd.toFixed(2));
                }
              }}
              className={`touch-manipulation rounded-xl border px-2.5 py-2 text-xs transition-colors ${
                mode === "SPECIFIC"
                  ? "border-mint bg-mint font-bold text-ink"
                  : "border-slate-200 bg-white font-medium text-secondary hover:text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              Factura específica
            </button>
          </div>

          {mode === "SPECIFIC" && (
            <select
              value={selectedSpecificItem?.order.id ?? ""}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedOrderId(nextId);
                const item = openOrders.find((o) => o.order.id === nextId);
                if (item) {
                  setAmountUsdInput(item.balanceUsd.toFixed(2));
                }
              }}
              aria-label="Seleccionar factura específica"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              {openOrders.map((item) => (
                <option key={item.order.id} value={item.order.id}>
                  Factura {formatB2BOrderNumber(item.order.order_number)} · Pend.{" "}
                  {formatUsd(item.balanceUsd)}
                </option>
              ))}
            </select>
          )}

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-secondary">
                Monto del abono (máx. {formatUsd(maxAmountUsd)})
              </span>
              <button
                type="button"
                onClick={() => setAmountUsdInput(maxAmountUsd.toFixed(2))}
                className="font-bold text-mint-hover hover:underline dark:text-mint"
              >
                Saldo completo
              </button>
            </div>
            <input
              type="number"
              step="0.01"
              min="0.01"
              max={maxAmountUsd}
              required
              value={amountUsdInput}
              onChange={(e) => setAmountUsdInput(e.target.value)}
              placeholder="Monto USD"
              className="price h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          {fifoPreview.length > 0 && (
            <div className="space-y-1 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 text-[11px] dark:border-slate-800 dark:bg-slate-900/50">
              <p className="font-bold text-ocean dark:text-slate-100">
                Aplicación automática por antigüedad:
              </p>
              <ul className="space-y-0.5 text-secondary">
                {fifoPreview.map((row) => (
                  <li
                    key={row.orderId}
                    className="flex items-center justify-between gap-2"
                  >
                    <span>
                      Factura {formatB2BOrderNumber(row.orderNumber)}
                    </span>
                    <span className="price font-semibold text-ocean dark:text-slate-200">
                      {formatUsd(row.applyUsd)} ·{" "}
                      <span
                        className={
                          row.closesInvoice
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-amber-600 dark:text-amber-400"
                        }
                      >
                        {row.closesInvoice ? "Pagado" : "Abonado"}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <select
            value={method}
            onChange={(e) => setMethod(e.target.value as B2BPaymentMethod)}
            aria-label="Método de pago"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {(
              Object.keys(B2B_PAYMENT_METHOD_LABELS) as B2BPaymentMethod[]
            ).map((m) => (
              <option key={m} value={m}>
                {B2B_PAYMENT_METHOD_LABELS[m]}
              </option>
            ))}
          </select>

          <BusinessRateSelector
            value={rateType}
            onChange={setRateType}
            customRateBs={customRateBs}
            onCustomRateBsChange={setCustomRateBs}
            rateSnapshot={rateSnapshot}
            label="Tasa aplicada al abono"
            compact
          />

          <p className="price text-xs text-secondary">
            Equivalente:{" "}
            <strong className="text-ocean dark:text-slate-100">
              {formatBs(usdToBs(Math.max(0, parsedAmount || 0), resolvedRate.rateBs))}
            </strong>{" "}
            ({resolvedRate.shortLabel}: {resolvedRate.rateBs.toFixed(2)} Bs/$)
          </p>

          <input
            type="text"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="Referencia (opcional)"
            className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />

          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Nota del abono (opcional)"
            className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />

          {error && <p className="text-xs font-medium text-red-600">{error}</p>}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            disabled={busy}
          >
            {busy ? "Registrando..." : "Confirmar abono"}
          </Button>
        </form>
      )}
    </BottomSheet>
  );
}
