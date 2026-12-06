"use client";

import React, { useState } from "react";
import { ChevronDown } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";

const TARIFF_ITEMS = [
  { label: "Tu agua purificada 20 L", amount: "$1.00" },
  { label: "Llevarlo hasta tu puerta", amount: "$1.50" },
] as const;

export function TransparentTariffToggle({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <div
        className={`border border-slate-200/85 bg-white/90 shadow-[0_1px_2px_rgba(10,37,64,0.04)] backdrop-blur-sm transition-colors hover:border-slate-300/90 dark:border-slate-800 dark:bg-slate-900/75 dark:hover:border-slate-700 ${
          compact ? "rounded-xl" : "rounded-2xl"
        }`}
      >
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          className={`flex w-full items-center justify-between gap-3 text-left ${
            compact ? "min-h-[46px] px-3.5 py-2.5" : "min-h-[56px] px-4 py-4"
          }`}
        >
          <span className="flex items-center gap-2.5">
            <span className="h-2 w-2 rounded-full bg-mint" />
            <span
              className={`font-semibold text-ocean dark:text-slate-100 ${
                compact ? "text-xs sm:text-sm" : "text-sm"
              }`}
            >
              Tarifa transparente
            </span>
          </span>
          <span className="flex items-center gap-2">
            <span
              className={`price font-bold text-ocean dark:text-mint ${
                compact ? "text-xs sm:text-sm" : "text-[15px]"
              }`}
            >
              $2.50{" "}
              <span className="text-xs font-medium text-secondary dark:text-slate-400">
                / botellón
              </span>
            </span>
            <ChevronDown
              className={`h-4 w-4 text-secondary transition-transform duration-200 dark:text-slate-400 ${
                open ? "sm:rotate-180" : ""
              }`}
            />
          </span>
        </button>

        {/* Acordeón inline solo en desktop */}
        {open && (
          <div className="hidden space-y-3 border-t border-slate-200/80 px-4 py-4 sm:block dark:border-slate-800">
            {TARIFF_ITEMS.map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between gap-3 py-0.5 text-[15px]"
              >
                <span className="text-secondary dark:text-slate-300">{item.label}</span>
                <span className="price shrink-0 font-semibold text-ocean dark:text-slate-100">
                  {item.amount}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Sheet nativo solo en móvil */}
      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title="Tarifa transparente"
        subtitle="$2.50 / botellón"
        mobileOnly
      >
        <div className="space-y-3 border-t border-slate-200/80 pt-3.5 dark:border-slate-800">
          {TARIFF_ITEMS.map((item) => (
            <div
              key={item.label}
              className="flex items-center justify-between gap-3 py-0.5 text-[15px]"
            >
              <span className="text-secondary dark:text-slate-300">{item.label}</span>
              <span className="price shrink-0 font-semibold text-ocean dark:text-slate-100">
                {item.amount}
              </span>
            </div>
          ))}
        </div>
      </BottomSheet>
    </>
  );
}
