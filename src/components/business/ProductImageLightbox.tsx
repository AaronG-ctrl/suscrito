"use client";

import React, { useEffect } from "react";
import { Minus, Plus, X } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { formatBs, formatUsd } from "@/lib/pricing";

export interface ProductPreviewItem {
  id: string;
  name: string;
  presentation: string;
  category?: string;
  description?: string | null;
  image_url: string;
  priceUsd?: number;
  priceBs?: number;
}

interface ProductImageLightboxProps {
  product: ProductPreviewItem | null;
  onClose: () => void;
  qtyInCart?: number;
  onAdd?: () => void;
  onRemove?: () => void;
}

export function ProductImageLightbox({
  product,
  onClose,
  qtyInCart = 0,
  onAdd,
  onRemove,
}: ProductImageLightboxProps) {
  useEffect(() => {
    if (!product) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Vista ampliada de ${product.name}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="relative flex w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200/70 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar vista previa"
          className="touch-manipulation absolute right-3 top-3 z-10 inline-flex h-9 w-9 items-center justify-center rounded-full bg-slate-900/70 text-white backdrop-blur transition-colors hover:bg-slate-900"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex aspect-square max-h-[60vh] w-full items-center justify-center bg-white p-4">
          <img
            src={product.image_url}
            alt={product.name}
            className="max-h-full max-w-full rounded-xl object-contain"
          />
        </div>

        <div className="space-y-2.5 border-t border-slate-200/80 bg-slate-50/90 p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="space-y-1">
            <h3 className="text-base font-bold leading-snug text-ocean dark:text-slate-100">
              {product.name}
            </h3>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="info">{product.presentation}</Badge>
              {product.category && (
                <span className="text-xs font-medium text-secondary">
                  {product.category}
                </span>
              )}
            </div>
            {product.description && (
              <p className="text-xs leading-relaxed text-secondary">
                {product.description}
              </p>
            )}
          </div>

          {(typeof product.priceUsd === "number" || onAdd) && (
            <div className="flex items-center justify-between gap-3 pt-1">
              {typeof product.priceUsd === "number" ? (
                <div>
                  <span className="price text-lg font-extrabold text-ocean dark:text-slate-50">
                    {formatUsd(product.priceUsd)}
                  </span>
                  {typeof product.priceBs === "number" && (
                    <p className="price text-xs font-medium text-secondary">
                      {formatBs(product.priceBs)}
                    </p>
                  )}
                </div>
              ) : (
                <div />
              )}

              {onAdd &&
                (qtyInCart === 0 ? (
                  <button
                    type="button"
                    onClick={onAdd}
                    className="touch-manipulation inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-mint px-4 text-xs font-bold text-ink transition-colors hover:bg-mint-hover"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Agregar al pedido
                  </button>
                ) : (
                  <div className="inline-flex h-10 items-center gap-1 rounded-xl border border-mint/40 bg-mint/10 px-1.5 dark:bg-mint/15">
                    {onRemove && (
                      <button
                        type="button"
                        onClick={onRemove}
                        aria-label={`Quitar una unidad de ${product.name}`}
                        className="touch-manipulation inline-flex h-7 w-7 items-center justify-center rounded-lg text-ocean hover:bg-white dark:text-slate-100 dark:hover:bg-slate-800"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <span className="min-w-[1.5rem] text-center text-xs font-extrabold text-ocean dark:text-slate-100">
                      {qtyInCart}
                    </span>
                    <button
                      type="button"
                      onClick={onAdd}
                      aria-label={`Agregar otra unidad de ${product.name}`}
                      className="touch-manipulation inline-flex h-7 w-7 items-center justify-center rounded-lg bg-mint text-ink hover:bg-mint-hover"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
