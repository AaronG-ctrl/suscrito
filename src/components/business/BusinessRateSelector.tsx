"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import {
  B2B_RATE_OPTIONS,
  resolveB2BRateValue,
  type B2BRateSnapshot,
  type B2BRateType,
} from "@/lib/b2bRates";

export function BusinessRateSelector({
  value,
  onChange,
  customRateBs,
  onCustomRateBsChange,
  rateSnapshot,
  label = "Tasa de cambio",
  compact = false,
}: {
  value: B2BRateType;
  onChange: (next: B2BRateType) => void;
  customRateBs?: string;
  onCustomRateBsChange?: (next: string) => void;
  rateSnapshot: B2BRateSnapshot;
  label?: string;
  compact?: boolean;
}) {
  const isAdvancedValue =
    value === "AVG_USD_USDT" ||
    value === "AVG_EUR_USDT" ||
    value === "AVG_USD_EUR" ||
    value === "CUSTOM";

  const [showAdvanced, setShowAdvanced] = useState(isAdvancedValue);

  const standardOptions = B2B_RATE_OPTIONS.filter((o) => o.group === "standard");
  const advancedOptions = B2B_RATE_OPTIONS.filter((o) => o.group !== "standard");

  const parsedCustom = Number(customRateBs);
  const resolved = resolveB2BRateValue(
    value,
    rateSnapshot,
    Number.isFinite(parsedCustom) && parsedCustom > 0 ? parsedCustom : null
  );

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
          {label}
        </span>
        <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
          {resolved.shortLabel} · Bs. {resolved.rateBs.toFixed(2)}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        {standardOptions.map((opt) => {
          const preview = resolveB2BRateValue(opt.value, rateSnapshot);
          const active = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChange(opt.value)}
              className={`rounded-xl border px-2 py-2 text-center transition ${
                active
                  ? "border-slate-900 bg-slate-900 text-white dark:border-mint dark:bg-mint dark:text-slate-950"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              }`}
            >
              <span className="block text-xs font-bold">{opt.shortLabel}</span>
              {!compact && (
                <span className="mt-0.5 block text-[10px] opacity-80">
                  Bs. {preview.rateBs.toFixed(2)}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => setShowAdvanced((v) => !v)}
        className="inline-flex items-center gap-1 text-[11px] font-semibold text-ocean hover:underline dark:text-mint"
      >
        {showAdvanced ? (
          <>
            <ChevronUp className="h-3.5 w-3.5" />
            Ocultar promedios y tasa personalizada
          </>
        ) : (
          <>
            <ChevronDown className="h-3.5 w-3.5" />
            Tasas promedio o personalizada
          </>
        )}
      </button>

      {showAdvanced && (
        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-800/60">
          <div className="grid grid-cols-2 gap-1.5">
            {advancedOptions.map((opt) => {
              const preview = resolveB2BRateValue(
                opt.value,
                rateSnapshot,
                Number.isFinite(parsedCustom) && parsedCustom > 0
                  ? parsedCustom
                  : null
              );
              const active = value === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChange(opt.value)}
                  className={`rounded-lg border px-2.5 py-2 text-left transition ${
                    active
                      ? "border-slate-900 bg-slate-900 text-white dark:border-mint dark:bg-mint dark:text-slate-950"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  }`}
                >
                  <span className="block text-[11px] font-bold">
                    {opt.shortLabel}
                  </span>
                  <span className="block text-[10px] opacity-80">
                    Bs. {preview.rateBs.toFixed(2)}
                  </span>
                </button>
              );
            })}
          </div>

          {value === "CUSTOM" && onCustomRateBsChange && (
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Monto personalizado (Bs. por $1)
              </label>
              <input
                type="number"
                step="0.01"
                min="1"
                value={customRateBs ?? ""}
                onChange={(e) => onCustomRateBsChange(e.target.value)}
                placeholder={
                  rateSnapshot.customRateBs
                    ? rateSnapshot.customRateBs.toFixed(2)
                    : rateSnapshot.tasaBcv.toFixed(2)
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
