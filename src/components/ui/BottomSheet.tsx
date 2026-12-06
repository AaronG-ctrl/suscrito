"use client";

import React, { useEffect } from "react";
import { X } from "lucide-react";

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  mobileOnly?: boolean;
  children: React.ReactNode;
}

export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  mobileOnly = false,
  children,
}: BottomSheetProps) {
  useEffect(() => {
    if (!open) return;

    const isMobileViewport = window.matchMedia("(max-width: 639px)").matches;
    if (mobileOnly && !isMobileViewport) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, mobileOnly, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={`fixed inset-0 z-[1000] flex items-end justify-center bg-slate-950/50 backdrop-blur-[2px] sm:items-center sm:p-4 ${
        mobileOnly ? "sm:hidden" : ""
      }`}
    >
      <div className="animate-sheet-up w-full max-w-md rounded-t-2xl border-t border-slate-200 bg-white px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 shadow-2xl dark:border-slate-800 dark:bg-[#111b2e] sm:rounded-2xl sm:border sm:pb-5">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />

        <div className="flex items-start justify-between gap-3 pb-3">
          <div>
            <h2 className="text-base font-bold text-ocean dark:text-slate-100">{title}</h2>
            {subtitle && (
              <p className="price mt-0.5 text-xs font-semibold text-secondary dark:text-mint">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-lg p-1.5 text-secondary transition-colors hover:bg-slate-100 hover:text-ocean dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div>{children}</div>
      </div>
    </div>
  );
}
