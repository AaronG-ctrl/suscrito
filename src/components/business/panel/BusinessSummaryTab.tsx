"use client";

import React from "react";
import { Card } from "@/components/ui/Card";
import { formatUsd } from "@/lib/pricing";
import type { PanelKpis } from "./panelShared";

interface BusinessSummaryTabProps {
  kpis: PanelKpis;
}

export function BusinessSummaryTab({ kpis }: BusinessSummaryTabProps) {
  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-base font-bold text-ocean dark:text-slate-100">
          Resumen financiero
        </h2>
        <p className="text-xs text-secondary">
          Balance general de cuentas por cobrar, mayoristas, ganancia del mes y caja libre.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <Card padding="sm" className="space-y-1">
          <p className="text-xs font-medium text-secondary">Por cobrar</p>
          <p className="price text-lg font-extrabold text-amber-600 sm:text-xl dark:text-amber-400">
            {formatUsd(kpis.receivableUsd)}
          </p>
        </Card>

        <Card padding="sm" className="space-y-1">
          <p className="text-xs font-medium text-secondary">
            Por pagar mayoristas
          </p>
          <p className="price text-lg font-extrabold text-ocean sm:text-xl dark:text-slate-100">
            {formatUsd(kpis.payableWholesalersUsd)}
          </p>
        </Card>

        <Card padding="sm" className="space-y-1">
          <p className="text-xs font-medium text-secondary">Ganancia mes</p>
          <p
            className={`price text-lg font-extrabold sm:text-xl ${
              kpis.monthEstimatedProfitUsd >= 0
                ? "text-emerald-600"
                : "text-red-600"
            }`}
          >
            {formatUsd(kpis.monthEstimatedProfitUsd)}
          </p>
        </Card>

        <Card padding="sm" className="space-y-1">
          <p className="text-xs font-medium text-secondary">Caja libre</p>
          <p
            className={`price text-lg font-extrabold sm:text-xl ${
              kpis.realFreeCashUsd >= 0
                ? "text-emerald-600"
                : "text-amber-600 dark:text-amber-400"
            }`}
          >
            {formatUsd(kpis.realFreeCashUsd)}
          </p>
        </Card>
      </div>
    </div>
  );
}
