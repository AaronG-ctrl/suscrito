"use client";

import { formatBs, formatUsd } from "@/lib/pricing";

interface BusinessIvaSummaryCardProps {
  includesIva: boolean;
  onChangeIncludesIva: (next: boolean) => void;
  ivaPct: number;
  subtotalUsd: number;
  subtotalBs: number;
  ivaUsd: number;
  ivaBs: number;
  totalUsd: number;
  totalBs: number;
  totalLabel?: string;
}

/**
 * Unified cart-level fiscal selector (Nota de entrega vs Factura fiscal)
 * with full Base + IVA + Total breakdown in USD and Bs.
 */
export function BusinessIvaSummaryCard({
  includesIva,
  onChangeIncludesIva,
  ivaPct,
  subtotalUsd,
  subtotalBs,
  ivaUsd,
  ivaBs,
  totalUsd,
  totalBs,
  totalLabel = "Total a pagar",
}: BusinessIvaSummaryCardProps) {
  const ivaPctLabel = ivaPct.toFixed(0);

  return (
    <div className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
      <div className="flex flex-wrap items-baseline justify-between gap-1">
        <p className="text-xs font-bold text-ocean dark:text-slate-100">
          Documento fiscal / IVA
        </p>
        <span className="text-[11px] text-secondary">
          Se aplica al total del carrito
        </span>
      </div>

      <div
        role="group"
        aria-label="Seleccionar IVA del pedido"
        className="grid grid-cols-2 gap-2"
      >
        <button
          type="button"
          aria-pressed={!includesIva}
          onClick={() => onChangeIncludesIva(false)}
          className={`touch-manipulation rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
            !includesIva
              ? "border-mint bg-mint font-bold text-ink"
              : "border-slate-200 bg-white text-secondary hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          }`}
        >
          Nota de entrega
          <span className="block text-[10px] font-normal opacity-80">
            Sin IVA
          </span>
        </button>

        <button
          type="button"
          aria-pressed={includesIva}
          onClick={() => onChangeIncludesIva(true)}
          className={`touch-manipulation rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
            includesIva
              ? "border-mint bg-mint font-bold text-ink"
              : "border-slate-200 bg-white text-secondary hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          }`}
        >
          Factura fiscal
          <span className="block text-[10px] font-normal opacity-80">
            +{ivaPctLabel}% IVA
          </span>
        </button>
      </div>

      <div className="space-y-1.5 border-t border-slate-200/80 pt-2.5 text-xs dark:border-slate-800">
        <div className="flex items-start justify-between gap-2">
          <span className="text-secondary">Base imponible</span>
          <div className="text-right">
            <span className="price font-semibold text-ocean dark:text-slate-100">
              {formatUsd(subtotalUsd)}
            </span>
            <span className="price block text-[11px] text-secondary">
              {formatBs(subtotalBs)}
            </span>
          </div>
        </div>

        <div className="flex items-start justify-between gap-2">
          <span className="text-secondary">
            {includesIva ? `IVA (${ivaPctLabel}%)` : "IVA (no aplicado)"}
          </span>
          <div className="text-right">
            <span
              className={`price font-semibold ${
                includesIva
                  ? "text-ocean dark:text-mint"
                  : "text-secondary"
              }`}
            >
              {includesIva ? `+${formatUsd(ivaUsd)}` : formatUsd(0)}
            </span>
            <span className="price block text-[11px] text-secondary">
              {includesIva ? `+${formatBs(ivaBs)}` : formatBs(0)}
            </span>
          </div>
        </div>

        <div className="flex items-baseline justify-between gap-2 border-t border-slate-200/80 pt-2 dark:border-slate-800">
          <div>
            <span className="font-bold text-ocean dark:text-slate-100">
              {totalLabel}
            </span>
            <span className="block text-[10px] text-secondary">
              {includesIva
                ? "Factura fiscal · IVA incluido"
                : "Nota de entrega · Sin IVA"}
            </span>
          </div>
          <div className="text-right">
            <span className="price text-base font-extrabold text-ocean dark:text-slate-50">
              {formatUsd(totalUsd)}
            </span>
            <span className="price block text-[11px] text-secondary">
              {formatBs(totalBs)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
