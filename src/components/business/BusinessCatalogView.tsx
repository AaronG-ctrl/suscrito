"use client";

import React, { useMemo, useState } from "react";
import {
  Box,
  CupSoda,
  MessageCircle,
  Package,
  ScrollText,
  Search,
  Shield,
  ShoppingBag,
  Sparkles,
  Utensils,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { formatBs, formatUsd, roundMoney, usdToBs } from "@/lib/pricing";
import type { B2BProduct } from "@/types/business";

const CATEGORY_ORDER = [
  "Envases y contenedores",
  "Tinas, vasos y copas",
  "Bolsas",
  "Cubiertos, pitillos y complementos",
  "Servilletas, toallas y papel",
  "Empaque, envoltura y protección",
  "Cajas y presentación",
  "Limpieza",
] as const;

type CategoryIconComponent = React.ComponentType<{ className?: string }>;

const CATEGORY_ICON_MAP: Record<string, CategoryIconComponent> = {
  "Envases y contenedores": Box,
  "Tinas, vasos y copas": CupSoda,
  Bolsas: ShoppingBag,
  "Cubiertos, pitillos y complementos": Utensils,
  "Servilletas, toallas y papel": ScrollText,
  "Empaque, envoltura y protección": Shield,
  "Cajas y presentación": Package,
  Limpieza: Sparkles,
};

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

interface BusinessCatalogViewProps {
  products: B2BProduct[];
  tasaBcv: number;
  ivaPct: number;
  whatsappPrimary: string | null;
  supplierName: string;
}

export function BusinessCatalogView({
  products,
  tasaBcv,
  ivaPct,
  whatsappPrimary,
  supplierName,
}: BusinessCatalogViewProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("TODOS");
  const [includesIva, setIncludesIva] = useState(false);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const product of products) {
      counts.set(product.category, (counts.get(product.category) ?? 0) + 1);
    }

    const orderedCategories = [
      ...CATEGORY_ORDER.filter((cat) => counts.has(cat)),
      ...Array.from(counts.keys()).filter(
        (cat) => !(CATEGORY_ORDER as readonly string[]).includes(cat)
      ),
    ];

    return orderedCategories.map((category) => ({
      category,
      count: counts.get(category) ?? 0,
    }));
  }, [products]);

  const filteredProducts = useMemo(() => {
    const query = normalizeText(searchQuery);

    return products.filter((product) => {
      if (selectedCategory !== "TODOS" && product.category !== selectedCategory) {
        return false;
      }

      if (!query) return true;

      const haystack = normalizeText(
        [
          product.name,
          product.presentation,
          product.sku ?? "",
          product.category,
          product.description ?? "",
        ].join(" ")
      );

      return haystack.includes(query);
    });
  }, [products, searchQuery, selectedCategory]);

  const whatsappDigits = useMemo(() => {
    if (!whatsappPrimary) return null;
    const digits = whatsappPrimary.replace(/[^0-9]/g, "");
    if (!digits) return null;
    return digits.startsWith("58") ? digits : `58${digits.replace(/^0/, "")}`;
  }, [whatsappPrimary]);

  function getWhatsappUrl(product: B2BProduct, displayUsd: number): string | null {
    if (!whatsappDigits) return null;
    const fiscalLabel = includesIva
      ? `Factura fiscal (+${ivaPct.toFixed(0)}% IVA)`
      : "Nota de entrega (sin IVA)";
    const skuPart = product.sku ? `[${product.sku}] ` : "";
    const text = `Hola ${supplierName}, quiero consultar/pedir: ${skuPart}${product.name} (${product.presentation}) — Ref. ${formatUsd(displayUsd)} (${fiscalLabel}).`;
    return `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(text)}`;
  }

  return (
    <section aria-label="Explorador de catálogo B2B" className="space-y-4">
      {/* Buscador + Selector de IVA y tasa BCV */}
      <Card padding="sm" className="space-y-3">
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-secondary"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar envase, tina, bolsa, caja, limpieza o SKU..."
            aria-label="Buscar producto en catálogo"
            className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-9 text-sm text-ocean placeholder:text-slate-400 focus:border-mint focus:bg-white focus:outline-none focus:ring-2 focus:ring-mint/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-900"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Limpiar búsqueda"
              className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-secondary hover:bg-slate-200/70 hover:text-ocean dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="group"
            aria-label="Modalidad fiscal de precios"
            className="inline-flex w-full rounded-xl border border-slate-200/90 bg-slate-100/90 p-0.5 sm:w-auto dark:border-slate-700 dark:bg-slate-800/90"
          >
            <button
              type="button"
              onClick={() => setIncludesIva(false)}
              className={`touch-manipulation flex-1 rounded-[10px] px-3 py-1.5 text-xs transition-colors sm:flex-initial ${
                !includesIva
                  ? "bg-mint font-bold text-ink shadow-sm"
                  : "font-medium text-secondary hover:text-ocean dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              Nota de entrega (sin IVA)
            </button>
            <button
              type="button"
              onClick={() => setIncludesIva(true)}
              className={`touch-manipulation flex-1 rounded-[10px] px-3 py-1.5 text-xs transition-colors sm:flex-initial ${
                includesIva
                  ? "bg-mint font-bold text-ink shadow-sm"
                  : "font-medium text-secondary hover:text-ocean dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              Factura fiscal (+{ivaPct.toFixed(0)}% IVA)
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] text-secondary sm:justify-end">
            <span>
              Tasa BCV:{" "}
              <strong className="price text-ocean dark:text-slate-100">
                Bs. {tasaBcv.toFixed(2)}
              </strong>
            </span>
            <span>·</span>
            <span>
              Mostrando{" "}
              <strong className="text-ocean dark:text-slate-100">
                {filteredProducts.length}
              </strong>{" "}
              de {products.length}
            </span>
          </div>
        </div>
      </Card>

      {/* Pills horizontales de categorías */}
      <div
        role="tablist"
        aria-label="Categorías del catálogo"
        className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <button
          type="button"
          role="tab"
          aria-selected={selectedCategory === "TODOS"}
          onClick={() => setSelectedCategory("TODOS")}
          className={`touch-manipulation shrink-0 rounded-full border px-3.5 py-1.5 text-xs transition-colors ${
            selectedCategory === "TODOS"
              ? "border-mint bg-mint font-bold text-ink shadow-sm"
              : "border-slate-200 bg-white font-medium text-secondary hover:border-slate-300 hover:text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-white"
          }`}
        >
          Todos ({products.length})
        </button>

        {categoryCounts.map(({ category, count }) => {
          const isActive = selectedCategory === category;
          return (
            <button
              key={category}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setSelectedCategory(category)}
              className={`touch-manipulation shrink-0 rounded-full border px-3.5 py-1.5 text-xs transition-colors ${
                isActive
                  ? "border-mint bg-mint font-bold text-ink shadow-sm"
                  : "border-slate-200 bg-white font-medium text-secondary hover:border-slate-300 hover:text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              {category} ({count})
            </button>
          );
        })}
      </div>

      {/* Listado de productos */}
      {filteredProducts.length === 0 ? (
        <Card padding="lg" className="space-y-3 text-center">
          <p className="text-sm font-bold text-ocean dark:text-slate-100">
            No encontramos productos con esos filtros
          </p>
          <p className="text-xs text-secondary">
            Prueba buscando por otra palabra clave (ej. &quot;pizza&quot;, &quot;cierreplus&quot;, &quot;galón&quot;) o vuelve a ver todas las categorías.
          </p>
          <div>
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setSelectedCategory("TODOS");
              }}
              className="inline-flex h-10 items-center justify-center rounded-xl bg-mint px-4 text-xs font-bold text-ink hover:bg-mint-hover"
            >
              Limpiar filtros
            </button>
          </div>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {filteredProducts.map((product) => {
            const Icon = CATEGORY_ICON_MAP[product.category] ?? Package;
            const baseUsd = Number(product.sale_price_usd || 0);
            const displayUsd = includesIva
              ? roundMoney(baseUsd * (1 + ivaPct / 100))
              : roundMoney(baseUsd);
            const displayBs = usdToBs(displayUsd, tasaBcv);
            const waUrl = getWhatsappUrl(product, displayUsd);

            return (
              <Card
                key={product.id}
                padding="sm"
                className="flex flex-col justify-between gap-3"
              >
                <div className="flex items-start gap-3">
                  {product.image_url ? (
                    <img
                      src={product.image_url}
                      alt={product.name}
                      loading="lazy"
                      className="h-16 w-16 shrink-0 rounded-xl border border-slate-200/80 bg-white object-cover dark:border-slate-700"
                    />
                  ) : (
                    <div
                      aria-hidden="true"
                      className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-slate-200/80 bg-slate-50 text-mint-hover dark:border-slate-700 dark:bg-slate-800/80 dark:text-mint"
                    >
                      <Icon className="h-7 w-7" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-bold leading-snug text-ocean dark:text-slate-100">
                        {product.name}
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="info">{product.presentation}</Badge>
                      {product.sku && (
                        <span className="font-mono text-[10px] text-secondary">
                          {product.sku}
                        </span>
                      )}
                    </div>

                    <p className="text-[11px] font-medium text-secondary">
                      {product.category}
                    </p>

                    {product.description && (
                      <p className="text-[11px] leading-snug text-secondary">
                        {product.description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-end justify-between gap-2 border-t border-slate-200/70 pt-2.5 dark:border-slate-800">
                  <div>
                    <div className="flex items-baseline gap-1.5">
                      <span className="price text-lg font-extrabold text-ocean dark:text-slate-50">
                        {formatUsd(displayUsd)}
                      </span>
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-secondary">
                        {includesIva ? "c/ IVA" : "s/ IVA"}
                      </span>
                    </div>
                    <p className="price text-xs font-medium text-secondary">
                      {formatBs(displayBs)}
                    </p>
                  </div>

                  {waUrl && (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="touch-manipulation inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-mint/40 bg-mint/15 px-3 text-xs font-bold text-ocean transition-colors hover:bg-mint/25 dark:text-mint"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Consultar
                    </a>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
}
