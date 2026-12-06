"use client";

import React from "react";
import Link from "next/link";
import { Building2, Home } from "lucide-react";

interface ModeSwitcherProps {
  activeMode: "hogar" | "business";
  hogarHref?: string;
  businessHref?: string;
  compact?: boolean;
}

/**
 * Dual mode pill switcher allowing instant navigation between Suscrito (Hogar) and Suscrito Business.
 */
export function ModeSwitcher({
  activeMode,
  hogarHref = "/",
  businessHref = "/business",
  compact = false,
}: ModeSwitcherProps) {
  const paddingClass = compact ? "px-2.5 py-1 text-[11px]" : "px-2.5 py-1 text-xs";
  const iconVisibility = compact ? "hidden sm:block" : "";

  return (
    <div
      role="navigation"
      aria-label="Cambiar modalidad de Suscrito"
      className="inline-flex shrink-0 items-center rounded-xl border border-slate-200/90 bg-slate-100/90 p-0.5 dark:border-slate-700 dark:bg-slate-800/90"
    >
      <Link
        href={hogarHref}
        className={`touch-manipulation inline-flex items-center gap-1 rounded-[10px] transition-colors ${paddingClass} ${
          activeMode === "hogar"
            ? "bg-mint font-bold text-ink shadow-sm"
            : "font-medium text-secondary hover:text-ocean dark:text-slate-300 dark:hover:text-white"
        }`}
      >
        <Home className={`h-3 w-3 shrink-0 ${iconVisibility}`} />
        <span>Hogar</span>
      </Link>

      <Link
        href={businessHref}
        className={`touch-manipulation inline-flex items-center gap-1 rounded-[10px] transition-colors ${paddingClass} ${
          activeMode === "business"
            ? "bg-mint font-bold text-ink shadow-sm"
            : "font-medium text-secondary hover:text-ocean dark:text-slate-300 dark:hover:text-white"
        }`}
      >
        <Building2 className={`h-3 w-3 shrink-0 ${iconVisibility}`} />
        <span>Business</span>
      </Link>
    </div>
  );
}
