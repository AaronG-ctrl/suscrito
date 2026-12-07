"use client";

import React from "react";
import { Calendar } from "lucide-react";
import { addDaysToIsoDate, getCaracasTodayIso } from "@/lib/b2bFollowups";

interface BusinessDeliveryDateSelectorProps {
  value: string;
  onChange: (isoDate: string) => void;
  label?: string;
}

/**
 * Reusable delivery date picker with 1-tap Hoy / Mañana pills and custom date input.
 */
export function BusinessDeliveryDateSelector({
  value,
  onChange,
  label = "Fecha de entrega",
}: BusinessDeliveryDateSelectorProps) {
  const todayIso = getCaracasTodayIso();
  const tomorrowIso = addDaysToIsoDate(todayIso, 1);
  const currentIso = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : todayIso;
  const isToday = currentIso === todayIso;
  const isTomorrow = currentIso === tomorrowIso;

  return (
    <div className="space-y-1.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-900/50">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-secondary">
          <Calendar className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
          {label}
        </span>
        <span className="text-[11px] font-semibold text-ocean dark:text-mint">
          {isToday ? "Hoy" : isTomorrow ? "Mañana" : currentIso}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => onChange(todayIso)}
          className={`touch-manipulation rounded-full border px-3 py-1 text-[11px] transition-colors ${
            isToday
              ? "border-mint bg-mint font-bold text-ink"
              : "border-slate-200 bg-white font-medium text-secondary hover:border-slate-300 hover:text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-white"
          }`}
        >
          Hoy
        </button>
        <button
          type="button"
          onClick={() => onChange(tomorrowIso)}
          className={`touch-manipulation rounded-full border px-3 py-1 text-[11px] transition-colors ${
            isTomorrow
              ? "border-mint bg-mint font-bold text-ink"
              : "border-slate-200 bg-white font-medium text-secondary hover:border-slate-300 hover:text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-white"
          }`}
        >
          Mañana
        </button>
        <input
          type="date"
          value={currentIso}
          min={todayIso}
          aria-label={label}
          onChange={(e) => {
            if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) {
              onChange(e.target.value);
            }
          }}
          className="ml-auto h-7 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
      </div>
    </div>
  );
}
