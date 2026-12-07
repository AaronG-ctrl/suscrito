"use client";

import { useState } from "react";
import { RefreshCw, SlidersHorizontal } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { updateB2BAdvancedRatesAction } from "@/app/business/panel/actions";
import {
  B2B_RATE_OPTIONS,
  resolveB2BRateValue,
  type B2BRateSnapshot,
} from "@/lib/b2bRates";

export function BusinessAdvancedRatesSheet({
  open,
  onClose,
  supplierId,
  snapshot,
  onSnapshotUpdated,
}: {
  open: boolean;
  onClose: () => void;
  supplierId: string;
  snapshot: B2BRateSnapshot;
  onSnapshotUpdated: (next: B2BRateSnapshot) => void;
}) {
  const [usdtInput, setUsdtInput] = useState(snapshot.tasaUsdt.toFixed(2));
  const [usdtManual, setUsdtManual] = useState(snapshot.tasaUsdtIsManual);
  const [customInput, setCustomInput] = useState(
    snapshot.customRateBs ? snapshot.customRateBs.toFixed(2) : ""
  );
  const [showCatalogPrices, setShowCatalogPrices] = useState(
    snapshot.showCatalogPrices
  );
  const [saving, setSaving] = useState(false);
  const [refreshingApi, setRefreshingApi] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const parsedUsdt = Number(usdtInput);
  const parsedCustom = Number(customInput);

  const previewSnapshot: B2BRateSnapshot = {
    ...snapshot,
    tasaUsdt:
      usdtManual && Number.isFinite(parsedUsdt) && parsedUsdt > 0
        ? parsedUsdt
        : snapshot.tasaUsdt,
    tasaUsdtIsManual: usdtManual,
    customRateBs:
      Number.isFinite(parsedCustom) && parsedCustom > 0 ? parsedCustom : null,
    showCatalogPrices,
  };

  async function handleRefreshApi() {
    setRefreshingApi(true);
    setFeedback(null);
    const res = await updateB2BAdvancedRatesAction({
      supplierId,
      refreshApi: true,
      syncUsdtFromApi: !usdtManual,
    });
    setRefreshingApi(false);

    if (!res.ok || !res.snapshot) {
      setFeedback(res.error || "No se pudieron actualizar las tasas.");
      return;
    }

    onSnapshotUpdated(res.snapshot);
    setUsdtInput(res.snapshot.tasaUsdt.toFixed(2));
    setUsdtManual(res.snapshot.tasaUsdtIsManual);
    setFeedback("Tasas actualizadas desde la API pública.");
  }

  async function handleSyncUsdtFromApiNow() {
    setRefreshingApi(true);
    setFeedback(null);
    const res = await updateB2BAdvancedRatesAction({
      supplierId,
      refreshApi: true,
      syncUsdtFromApi: true,
    });
    setRefreshingApi(false);

    if (!res.ok || !res.snapshot) {
      setFeedback(res.error || "No se pudo consultar la tasa USDT.");
      return;
    }

    onSnapshotUpdated(res.snapshot);
    setUsdtInput(res.snapshot.tasaUsdt.toFixed(2));
    setUsdtManual(false);
    setFeedback("USDT sincronizado con referencia automática.");
  }

  async function handleSave() {
    setSaving(true);
    setFeedback(null);
    const res = await updateB2BAdvancedRatesAction({
      supplierId,
      tasaUsdtIsManual: usdtManual,
      tasaUsdt:
        usdtManual && Number.isFinite(parsedUsdt) && parsedUsdt > 0
          ? parsedUsdt
          : undefined,
      customRateBs:
        Number.isFinite(parsedCustom) && parsedCustom > 0 ? parsedCustom : null,
      showCatalogPrices,
    });
    setSaving(false);

    if (!res.ok || !res.snapshot) {
      setFeedback(res.error || "No se pudo guardar la configuración.");
      return;
    }

    onSnapshotUpdated(res.snapshot);
    setFeedback("Configuración de tasas guardada.");
  }

  const averageOptions = B2B_RATE_OPTIONS.filter((o) => o.group === "average");

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Opciones avanzadas de tasa"
      subtitle="Referencia BCV, USDT Binance, promedios y visibilidad de precios"
    >
      <div className="space-y-4">
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                Tasas base del día
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Se aplican según el parámetro de cada cliente al cotizar o facturar.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRefreshApi}
              disabled={refreshingApi}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshingApi ? "animate-spin" : ""}`}
              />
              Actualizar API
            </button>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                BCV Dólar ($)
              </p>
              <p className="text-base font-extrabold text-slate-900 dark:text-white">
                Bs. {snapshot.tasaBcv.toFixed(2)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                BCV Euro (€)
              </p>
              <p className="text-base font-extrabold text-slate-900 dark:text-white">
                Bs. {snapshot.tasaBcvEur.toFixed(2)}
              </p>
            </div>
          </div>

          <div className="mt-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  USDT (Binance)
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {usdtManual
                    ? "Modo manual activo"
                    : "Sincronizado automáticamente vía API pública"}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setUsdtManual((v) => !v)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                    usdtManual
                      ? "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200"
                      : "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200"
                  }`}
                >
                  {usdtManual ? "Manual" : "Auto API"}
                </button>
                {usdtManual && (
                  <button
                    type="button"
                    onClick={handleSyncUsdtFromApiNow}
                    disabled={refreshingApi}
                    className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                  >
                    Usar API
                  </button>
                )}
              </div>
            </div>

            <div className="mt-2 flex items-center gap-2">
              <span className="text-xs font-bold text-slate-500">Bs.</span>
              <input
                type="number"
                step="0.01"
                min="1"
                disabled={!usdtManual}
                value={usdtInput}
                onChange={(e) => setUsdtInput(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-bold text-slate-900 disabled:opacity-70 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
          <div className="mb-2 flex items-center gap-1.5">
            <SlidersHorizontal className="h-4 w-4 text-ocean dark:text-mint" />
            <p className="text-xs font-bold text-slate-900 dark:text-white">
              Tasas promedio automáticas (combinaciones de 2)
            </p>
          </div>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
            {averageOptions.map((opt) => {
              const resolved = resolveB2BRateValue(opt.value, previewSnapshot);
              return (
                <div
                  key={opt.value}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-slate-700 dark:bg-slate-800/60"
                >
                  <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    {opt.shortLabel}
                  </p>
                  <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Bs. {resolved.rateBs.toFixed(2)}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="mt-3">
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Tasa personalizada fija por defecto (opcional, Bs.)
            </label>
            <input
              type="number"
              step="0.01"
              min="1"
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              placeholder="Ej. 62.50"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
        </div>

        <label className="flex cursor-pointer items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
          <div>
            <p className="text-xs font-bold text-slate-900 dark:text-white">
              Mostrar precios en el catálogo (/business)
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Desactivado por defecto (flujo por cotización). Si lo activas, cada comercio verá los precios según su tasa asignada.
            </p>
          </div>
          <input
            type="checkbox"
            checked={showCatalogPrices}
            onChange={(e) => setShowCatalogPrices(e.target.checked)}
            className="mt-1 h-4 w-4 accent-ocean"
          />
        </label>

        {feedback && (
          <p className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            {feedback}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
          >
            Cerrar
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-mint dark:text-slate-950"
          >
            {saving ? "Guardando..." : "Guardar opciones"}
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}
