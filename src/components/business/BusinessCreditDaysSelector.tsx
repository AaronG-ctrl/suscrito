"use client";

import React from "react";
import { addDaysToIsoDate, getCaracasTodayIso } from "@/lib/b2bFollowups";

const CREDIT_PRESETS: ReadonlyArray<{ days: number; label: string }> = [
  { days: 7, label: "7 días" },
  { days: 14, label: "14 días (2 sem)" },
  { days: 21, label: "21 días" },
  { days: 30, label: "30 días" },
];

function formatShortIsoDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-");
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}/${y}`;
}

interface BusinessCreditDaysSelectorProps {
  creditDays: number;
  onChangeCreditDays: (days: number) => void;
  label?: string;
}

/**
 * Reusable credit term selector (preset pills + custom days input) for B2B credit orders.
 */
export function BusinessCreditDaysSelector({
  creditDays,
  onChangeCreditDays,
  label = "Días de crédito",
}: BusinessCreditDaysSelectorProps) {
  const safeDays = Math.min(180, Math.max(1, Math.round(creditDays || 14)));
  const estimatedDueIso = addDaysToIsoDate(getCaracasTodayIso(), safeDays);

  return (
    <div className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-900/50">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wide text-secondary">
          {label}
        </span>
        <span className="text-[11px] font-semibold text-ocean dark:text-mint">
          Vence: {formatShortIsoDate(estimatedDueIso)}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {CREDIT_PRESETS.map((preset) => {
          const active = safeDays === preset.days;
          return (
            <button
              key={preset.days}
              type="button"
              onClick={() => onChangeCreditDays(preset.days)}
              className={`touch-manipulation rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                active
                  ? "border-mint bg-mint font-bold text-ink"
                  : "border-slate-200 bg-white font-medium text-secondary hover:border-slate-300 hover:text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              {preset.label}
            </button>
          );
        })}

        <label className="ml-auto inline-flex items-center gap-1 text-[11px] text-secondary">
          <span>Otro:</span>
          <input
            type="number"
            min={1}
            max={180}
            value={safeDays}
            aria-label="Días de crédito personalizados"
            onChange={(e) => {
              const parsed = Math.round(Number(e.target.value));
              if (Number.isFinite(parsed) && parsed >= 1) {
                onChangeCreditDays(Math.min(180, parsed));
              }
            }}
            className="price h-7 w-14 rounded-lg border border-slate-200 bg-white px-2 text-center text-xs font-bold text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <span>d</span>
        </label>
      </div>
    </div>
  );
}
