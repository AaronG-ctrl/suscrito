"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, MessageCircle, Minus, Pencil, Plus, Trash2 } from "lucide-react";
import { confirmB2BOrderQuoteAction } from "@/app/business/panel/actions";
import { BusinessCreditDaysSelector } from "@/components/business/BusinessCreditDaysSelector";
import { BusinessDeliveryDateSelector } from "@/components/business/BusinessDeliveryDateSelector";
import { BusinessIvaSummaryCard } from "@/components/business/BusinessIvaSummaryCard";
import { BusinessRateSelector } from "@/components/business/BusinessRateSelector";
import { getCaracasTodayIso } from "@/lib/b2bFollowups";
import type {
  PanelOrderRow,
  PanelProductRow,
} from "@/components/business/BusinessPanelClient";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import {
  normalizeB2BRateType,
  resolveB2BRateValue,
  type B2BRateSnapshot,
  type B2BRateType,
} from "@/lib/b2bRates";
import {
  buildB2BQuoteWhatsappText,
  buildB2BWhatsappUrl,
  resolveClientBusinessUrl,
} from "@/lib/b2bWhatsapp";
import { formatBs, formatUsd, roundMoney, usdToBs } from "@/lib/pricing";
import {
  B2B_PAYMENT_MODALITY_LABELS,
  formatB2BOrderNumber,
} from "@/types/business";

interface QuoteDraftLine {
  itemId: string;
  productId: string | null;
  productName: string;
  presentation: string;
  qty: number;
  unitPriceInput: string;
  costUsd: number;
}

interface SavedQuoteSummary {
  orderNumber: number;
  subtotalUsd: number;
  ivaAmountUsd: number;
  totalUsd: number;
  exchangeRateBs: number;
  exchangeRateLabel: string;
  includesIva: boolean;
  quoteNotes: string;
  items: Array<{
    productName: string;
    presentation: string;
    qty: number;
    unitPriceUsd: number;
    lineTotalUsd: number;
  }>;
}

interface BusinessQuoteEditorSheetProps {
  order: PanelOrderRow | null;
  supplierId: string;
  supplierName: string;
  products: PanelProductRow[];
  ivaPct: number;
  rateSnapshot: B2BRateSnapshot;
  onClose: () => void;
  onSaved: () => void;
}

export function BusinessQuoteEditorSheet({
  order,
  supplierId,
  supplierName,
  products,
  ivaPct,
  rateSnapshot,
  onClose,
  onSaved,
}: BusinessQuoteEditorSheetProps) {
  const [lines, setLines] = useState<QuoteDraftLine[]>([]);
  const [includesIva, setIncludesIva] = useState(false);
  const [creditDays, setCreditDays] = useState(14);
  const [scheduledDeliveryDate, setScheduledDeliveryDate] = useState(() =>
    getCaracasTodayIso()
  );
  const [rateType, setRateType] = useState<B2BRateType>("USD");
  const [customRateInput, setCustomRateInput] = useState("");
  const [quoteNotes, setQuoteNotes] = useState("");
  const [updateCatalogPrices, setUpdateCatalogPrices] = useState(false);
  const [editingConditions, setEditingConditions] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedSummary, setSavedSummary] = useState<SavedQuoteSummary | null>(
    null
  );
  const lastOrderIdRef = useRef<string | null>(null);

  const productsById = useMemo(() => {
    const map = new Map<string, PanelProductRow>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  useEffect(() => {
    if (!order) {
      lastOrderIdRef.current = null;
      setSavedSummary(null);
      setEditingConditions(false);
      setError(null);
      return;
    }

    if (lastOrderIdRef.current === order.id) {
      return;
    }
    lastOrderIdRef.current = order.id;

    const initialLines: QuoteDraftLine[] = order.items.map((item) => {
      const catProd = item.product_id
        ? productsById.get(item.product_id)
        : undefined;
      const prefilledPrice =
        Number(item.unit_price_usd || 0) > 0
          ? Number(item.unit_price_usd)
          : Number(catProd?.sale_price_usd ?? 0);

      return {
        itemId: item.id,
        productId: item.product_id,
        productName: item.product_name,
        presentation: item.presentation,
        qty: item.qty,
        unitPriceInput: String(roundMoney(prefilledPrice)),
        costUsd: Number(catProd?.cost_price_usd ?? 0),
      };
    });

    setLines(initialLines);
    setIncludesIva(Boolean(order.includes_iva));
    setCreditDays(
      Math.max(
        1,
        Number(order.credit_days || order.client?.payment_terms_days || 14)
      )
    );
    setScheduledDeliveryDate(
      order.scheduled_delivery_date || getCaracasTodayIso()
    );
    const initialRateType = normalizeB2BRateType(
      order.exchange_rate_type || order.client?.preferred_rate_type || "USD"
    );
    setRateType(initialRateType);
    setCustomRateInput(
      order.client?.custom_rate_bs
        ? String(order.client.custom_rate_bs)
        : initialRateType === "CUSTOM" && order.exchange_rate_bs
        ? String(order.exchange_rate_bs)
        : ""
    );
    setQuoteNotes(order.quote_notes ?? "");
    setUpdateCatalogPrices(false);
    setEditingConditions(false);
    setError(null);
    setSavedSummary(null);
  }, [order, productsById]);

  const parsedCustom = Number(customRateInput);
  const resolvedRate = resolveB2BRateValue(
    rateType,
    rateSnapshot,
    Number.isFinite(parsedCustom) && parsedCustom > 0 ? parsedCustom : null
  );
  const activeRateBs = resolvedRate.rateBs;
  const effectiveIvaPct = Number(order?.iva_pct ?? ivaPct ?? 16);

  const liveTotals = useMemo(() => {
    const kept = lines.filter((l) => l.qty > 0);
    const subtotalUsd = roundMoney(
      kept.reduce((acc, l) => {
        const price = Math.max(0, Number(l.unitPriceInput || 0));
        return acc + roundMoney(price * l.qty);
      }, 0)
    );
    const subtotalBs = usdToBs(subtotalUsd, activeRateBs);
    const ivaUsd = includesIva
      ? roundMoney(subtotalUsd * (effectiveIvaPct / 100))
      : 0;
    const ivaBs = includesIva ? usdToBs(ivaUsd, activeRateBs) : 0;
    const totalUsd = roundMoney(subtotalUsd + ivaUsd);
    const totalBs = usdToBs(totalUsd, activeRateBs);
    return {
      keptCount: kept.length,
      subtotalUsd,
      subtotalBs,
      ivaUsd,
      ivaBs,
      totalUsd,
      totalBs,
    };
  }, [lines, includesIva, effectiveIvaPct, activeRateBs]);

  function updateLineQty(itemId: string, nextQty: number) {
    const clamped = Math.min(500, Math.max(0, Math.round(nextQty)));
    setLines((prev) =>
      prev.map((l) => (l.itemId === itemId ? { ...l, qty: clamped } : l))
    );
  }

  function updateLinePrice(itemId: string, value: string) {
    setLines((prev) =>
      prev.map((l) => (l.itemId === itemId ? { ...l, unitPriceInput: value } : l))
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!order || busy) return;

    const keptLines = lines.filter((l) => l.qty > 0);
    if (keptLines.length === 0) {
      setError("Deja al menos 1 producto con cantidad mayor a 0.");
      return;
    }

    for (const l of keptLines) {
      const price = Number(l.unitPriceInput);
      if (!Number.isFinite(price) || price < 0) {
        setError(`Ingresa un precio válido para ${l.productName}.`);
        return;
      }
    }

    setError(null);
    setBusy(true);

    const res = await confirmB2BOrderQuoteAction({
      supplierId,
      orderId: order.id,
      includesIva,
      creditDays: order.payment_modality === "CREDITO" ? creditDays : undefined,
      scheduledDeliveryDate,
      rateType,
      customRateBs:
        rateType === "CUSTOM" && Number.isFinite(parsedCustom) && parsedCustom > 0
          ? parsedCustom
          : null,
      quoteNotes,
      updateCatalogPrices,
      items: lines.map((l) => ({
        itemId: l.itemId,
        productId: l.productId,
        qty: l.qty,
        unitPriceUsd: roundMoney(Math.max(0, Number(l.unitPriceInput || 0))),
      })),
    });

    setBusy(false);

    if (!res.ok || !res.orderNumber) {
      setError(res.error || "No se pudo guardar el presupuesto.");
      return;
    }

    setSavedSummary({
      orderNumber: res.orderNumber,
      subtotalUsd: res.subtotalUsd ?? liveTotals.subtotalUsd,
      ivaAmountUsd: res.ivaAmountUsd ?? liveTotals.ivaUsd,
      totalUsd: res.totalUsd ?? liveTotals.totalUsd,
      exchangeRateBs: res.exchangeRateBs ?? activeRateBs,
      exchangeRateLabel: res.exchangeRateLabel ?? resolvedRate.shortLabel,
      includesIva,
      quoteNotes,
      items: keptLines.map((l) => {
        const unitPriceUsd = roundMoney(
          Math.max(0, Number(l.unitPriceInput || 0))
        );
        return {
          productName: l.productName,
          presentation: l.presentation,
          qty: l.qty,
          unitPriceUsd,
          lineTotalUsd: roundMoney(unitPriceUsd * l.qty),
        };
      }),
    });

    onSaved();
  }

  const clientWhatsappUrl = useMemo(() => {
    if (!order || !savedSummary || !order.client?.phone) return null;
    const origin =
      typeof window !== "undefined" && window.location.origin
        ? window.location.origin
        : undefined;
    const accountUrl = resolveClientBusinessUrl({
      origin,
      client: order.client,
      to: "cuenta",
    });

    const msg = buildB2BQuoteWhatsappText({
      supplierName,
      businessName: order.client.business_name,
      orderNumber: savedSummary.orderNumber,
      items: savedSummary.items,
      includesIva: savedSummary.includesIva,
      ivaPct: effectiveIvaPct,
      subtotalUsd: savedSummary.subtotalUsd,
      ivaAmountUsd: savedSummary.ivaAmountUsd,
      totalUsd: savedSummary.totalUsd,
      exchangeRateBs: savedSummary.exchangeRateBs,
      quoteNotes: savedSummary.quoteNotes,
      accountUrl,
    });

    return buildB2BWhatsappUrl(order.client.phone, msg);
  }, [order, savedSummary, supplierName, effectiveIvaPct]);

  return (
    <BottomSheet
      open={Boolean(order)}
      onClose={onClose}
      title={
        savedSummary
          ? `Presupuesto #${savedSummary.orderNumber} enviado`
          : `Cotizar Pedido ${formatB2BOrderNumber(order?.order_number)}`
      }
      subtitle={
        order?.client?.business_name
          ? `${order.client.business_name} · ${
              savedSummary
                ? "Listo para aprobación del cliente"
                : "Confirma o ajusta precios por ítem"
            }`
          : undefined
      }
    >
      {savedSummary ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center dark:border-emerald-800 dark:bg-emerald-950/40">
            <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-600" />
            <p className="mt-2 text-sm font-bold text-ocean dark:text-slate-100">
              ¡Presupuesto #{savedSummary.orderNumber} listo!
            </p>
            <p className="mt-1 text-xs text-secondary">
              Total cotizado:{" "}
              <strong className="price text-ocean dark:text-slate-100">
                {formatUsd(savedSummary.totalUsd)}
              </strong>{" "}
              ({formatBs(usdToBs(savedSummary.totalUsd, savedSummary.exchangeRateBs))})
            </p>
            <p className="mt-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Tasa aplicada: {savedSummary.exchangeRateLabel} · Bs.{" "}
              {savedSummary.exchangeRateBs.toFixed(2)}
            </p>
            <p className="mt-1 text-[11px] text-secondary">
              El comercio ya puede verlo en su sección Mi Cuenta para aprobarlo o rechazarlo.
            </p>
          </div>

          <div className="space-y-2">
            {clientWhatsappUrl ? (
              <a
                href={clientWhatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-mint px-4 text-sm font-bold text-ink transition-colors hover:bg-mint-hover"
              >
                <MessageCircle className="h-4 w-4" />
                Avisar por WhatsApp al cliente
              </a>
            ) : (
              <p className="text-center text-xs text-secondary">
                Este comercio no tiene teléfono WhatsApp registrado.
              </p>
            )}

            <Button type="button" variant="outline" fullWidth onClick={onClose}>
              Cerrar
            </Button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="max-h-[74dvh] space-y-3.5 overflow-y-auto pr-0.5"
        >
          {/* Selector de tasa */}
          <BusinessRateSelector
            value={rateType}
            onChange={setRateType}
            customRateBs={customRateInput}
            onCustomRateBsChange={setCustomRateInput}
            rateSnapshot={rateSnapshot}
            label="Tasa del presupuesto"
          />

          {/* Lista editable de productos */}
          <div className="space-y-2">
            {lines.map((line) => {
              const unitPrice = Math.max(0, Number(line.unitPriceInput || 0));
              const lineTotal = roundMoney(unitPrice * line.qty);
              const marginUsd = roundMoney(unitPrice - line.costUsd);
              const marginPct =
                unitPrice > 0 ? Math.round((marginUsd / unitPrice) * 100) : 0;
              const isRemoved = line.qty <= 0;

              return (
                <div
                  key={line.itemId}
                  className={`rounded-xl border p-2.5 text-xs transition-opacity ${
                    isRemoved
                      ? "border-slate-200/60 bg-slate-100/70 opacity-60 dark:border-slate-800 dark:bg-slate-900/40"
                      : "border-slate-200/80 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/60"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-ocean dark:text-slate-100">
                        {line.productName}
                      </p>
                      <p className="text-[11px] text-secondary">
                        {line.presentation}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => updateLineQty(line.itemId, isRemoved ? 1 : 0)}
                      title={isRemoved ? "Restaurar producto" : "Quitar del presupuesto"}
                      aria-label={
                        isRemoved
                          ? `Restaurar ${line.productName}`
                          : `Quitar ${line.productName}`
                      }
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-secondary hover:bg-slate-200/70 hover:text-red-600 dark:hover:bg-slate-800"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {!isRemoved ? (
                    <div className="mt-2 grid grid-cols-12 items-center gap-2">
                      <div className="col-span-4">
                        <div className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-0.5 dark:border-slate-700 dark:bg-slate-800">
                          <button
                            type="button"
                            onClick={() => updateLineQty(line.itemId, line.qty - 1)}
                            aria-label={`Reducir ${line.productName}`}
                            className="flex h-7 w-7 items-center justify-center rounded text-ocean dark:text-slate-100"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="price min-w-[22px] text-center font-bold text-ocean dark:text-slate-100">
                            {line.qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateLineQty(line.itemId, line.qty + 1)}
                            aria-label={`Aumentar ${line.productName}`}
                            className="flex h-7 w-7 items-center justify-center rounded text-ocean dark:text-slate-100"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </div>

                      <div className="col-span-5">
                        <label className="relative block">
                          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-secondary">
                            $
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            required
                            aria-label={`Precio unitario USD de ${line.productName}`}
                            value={line.unitPriceInput}
                            onChange={(e) =>
                              updateLinePrice(line.itemId, e.target.value)
                            }
                            className="price h-9 w-full rounded-lg border border-slate-200 bg-white pl-5 pr-2 text-xs font-bold text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          />
                        </label>
                      </div>

                      <div className="col-span-3 text-right">
                        <span className="price font-extrabold text-ocean dark:text-slate-100">
                          {formatUsd(lineTotal)}
                        </span>
                      </div>

                      <p className="col-span-12 text-[10px] text-secondary">
                        Costo ref: {formatUsd(line.costUsd)} · Margen:{" "}
                        <span
                          className={
                            marginUsd >= 0
                              ? "font-semibold text-emerald-600"
                              : "font-semibold text-red-600"
                          }
                        >
                          {formatUsd(marginUsd)} ({marginPct}%)
                        </span>
                      </p>
                    </div>
                  ) : (
                    <p className="mt-1 text-[11px] font-medium text-red-600">
                      Se quitará del presupuesto (pulsa el ícono para restaurar).
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {/* Condiciones elegidas por el cliente (solo lectura por defecto) */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-900/60">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1 text-xs">
                <p className="text-[11px] font-bold uppercase tracking-wide text-secondary">
                  Condiciones elegidas por el cliente
                </p>
                <p className="font-semibold text-ocean dark:text-slate-100">
                  {includesIva
                    ? `Factura fiscal (+${effectiveIvaPct.toFixed(0)}% IVA)`
                    : "Nota de entrega (sin IVA)"}{" "}
                  ·{" "}
                  {order
                    ? B2B_PAYMENT_MODALITY_LABELS[order.payment_modality]
                    : ""}
                  {order?.payment_modality === "CREDITO"
                    ? ` (${creditDays} días)`
                    : ""}
                </p>
                <p className="text-[11px] text-secondary">
                  Entrega solicitada:{" "}
                  <strong className="text-ocean dark:text-slate-200">
                    {scheduledDeliveryDate}
                  </strong>
                  {order?.delivery_address
                    ? ` · ${order.delivery_address}`
                    : ""}
                </p>
                {order?.notes && (
                  <p className="text-[11px] text-secondary">
                    Nota del cliente: {order.notes}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => setEditingConditions((v) => !v)}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
              >
                <Pencil className="h-3 w-3" />
                {editingConditions ? "Listo" : "Editar"}
              </button>
            </div>

            {editingConditions && (
              <div className="mt-3 space-y-2.5 border-t border-slate-200/80 pt-3 dark:border-slate-800">
                <BusinessIvaSummaryCard
                  includesIva={includesIva}
                  onChangeIncludesIva={setIncludesIva}
                  ivaPct={effectiveIvaPct}
                  subtotalUsd={liveTotals.subtotalUsd}
                  subtotalBs={liveTotals.subtotalBs}
                  ivaUsd={liveTotals.ivaUsd}
                  ivaBs={liveTotals.ivaBs}
                  totalUsd={liveTotals.totalUsd}
                  totalBs={liveTotals.totalBs}
                  totalLabel="Total presupuesto"
                />

                {order?.payment_modality === "CREDITO" && (
                  <BusinessCreditDaysSelector
                    creditDays={creditDays}
                    onChangeCreditDays={setCreditDays}
                    label="Plazo de crédito"
                  />
                )}

                <BusinessDeliveryDateSelector
                  value={scheduledDeliveryDate}
                  onChange={setScheduledDeliveryDate}
                />
              </div>
            )}
          </div>

          {!editingConditions && (
            <div className="rounded-xl border border-mint/40 bg-mint/10 px-3.5 py-2.5 text-xs dark:border-mint/30 dark:bg-mint/10">
              <div className="flex items-center justify-between text-secondary">
                <span>Subtotal</span>
                <span className="price font-semibold text-ocean dark:text-slate-100">
                  {formatUsd(liveTotals.subtotalUsd)} ·{" "}
                  {formatBs(liveTotals.subtotalBs)}
                </span>
              </div>
              {includesIva && (
                <div className="mt-0.5 flex items-center justify-between text-secondary">
                  <span>IVA ({effectiveIvaPct.toFixed(0)}%)</span>
                  <span className="price font-semibold text-ocean dark:text-slate-100">
                    {formatUsd(liveTotals.ivaUsd)} · {formatBs(liveTotals.ivaBs)}
                  </span>
                </div>
              )}
              <div className="mt-1 flex items-center justify-between border-t border-mint/30 pt-1">
                <span className="font-bold text-ocean dark:text-slate-100">
                  Total presupuesto
                </span>
                <span className="price text-sm font-extrabold text-ocean dark:text-mint">
                  {formatUsd(liveTotals.totalUsd)} ·{" "}
                  {formatBs(liveTotals.totalBs)}
                </span>
              </div>
            </div>
          )}

          <input
            type="text"
            value={quoteNotes}
            onChange={(e) => setQuoteNotes(e.target.value)}
            placeholder="Nota del presupuesto para el cliente (opcional)"
            aria-label="Nota del presupuesto"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />

          <label className="flex items-center gap-2 text-xs text-ocean dark:text-slate-200">
            <input
              type="checkbox"
              checked={updateCatalogPrices}
              onChange={(e) => setUpdateCatalogPrices(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-mint focus:ring-mint"
            />
            Actualizar también el precio base en el catálogo
          </label>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-600">
              {error}
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            disabled={busy || liveTotals.keptCount === 0}
          >
            {busy
              ? "Guardando presupuesto..."
              : `Confirmar y enviar presupuesto · ${formatUsd(liveTotals.totalUsd)}`}
          </Button>
        </form>
      )}
    </BottomSheet>
  );
}
