"use client";

import React, { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Camera,
  Edit3,
  Package,
  Plus,
  Search,
  SlidersHorizontal,
  ZoomIn,
} from "lucide-react";
import {
  createB2BProductAction,
  updateB2BProductAction,
} from "@/app/business/panel/actions";
import type { ProductPreviewItem } from "@/components/business/ProductImageLightbox";
import { Badge } from "@/components/ui/Badge";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { formatUsd, roundMoney } from "@/lib/pricing";
import type { B2BBusinessType } from "@/types/business";
import {
  CATEGORIES,
  SPECIFIC_BUSINESS_TYPES,
  normalizeText,
  type PanelProductRow,
} from "./panelShared";

function HiddenBusinessTypesPicker({
  selected,
  onToggle,
}: {
  selected: B2BBusinessType[];
  onToggle: (type: B2BBusinessType) => void;
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-semibold text-secondary">
        Ocultar para rubros específicos (opcional)
      </p>
      <div className="flex flex-wrap gap-1.5">
        {SPECIFIC_BUSINESS_TYPES.map((opt) => {
          const isHidden = selected.includes(opt.value);
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onToggle(opt.value)}
              className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                isHidden
                  ? "border-amber-300 bg-amber-50 font-bold text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                  : "border-slate-200 bg-white font-medium text-secondary hover:text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              {isHidden ? `Oculto: ${opt.shortLabel}` : opt.shortLabel}
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface BusinessCatalogTabProps {
  supplierId: string;
  products: PanelProductRow[];
  onOpenAdvancedRates: () => void;
  onPreviewProduct: (item: ProductPreviewItem) => void;
}

export function BusinessCatalogTab({
  supplierId,
  products,
  onOpenAdvancedRates,
  onPreviewProduct,
}: BusinessCatalogTabProps) {
  const router = useRouter();
  const [catQuery, setCatQuery] = useState("");
  const [catFilter, setCatFilter] = useState<string>("TODOS");

  const [editingProduct, setEditingProduct] = useState<PanelProductRow | null>(
    null
  );
  const [pName, setPName] = useState("");
  const [pPres, setPPres] = useState("");
  const [pSale, setPSale] = useState("");
  const [pCost, setPCost] = useState("");
  const [pInStock, setPInStock] = useState(true);
  const [pActive, setPActive] = useState(true);
  const [pHiddenTypes, setPHiddenTypes] = useState<B2BBusinessType[]>([]);
  const [prodBusy, setProdBusy] = useState(false);
  const [prodError, setProdError] = useState<string | null>(null);

  const [newProdOpen, setNewProdOpen] = useState(false);
  const [npSku, setNpSku] = useState("");
  const [npName, setNpName] = useState("");
  const [npCategory, setNpCategory] = useState<string>(CATEGORIES[0]);
  const [npPres, setNpPres] = useState("");
  const [npSale, setNpSale] = useState("");
  const [npCost, setNpCost] = useState("");
  const [npDesc, setNpDesc] = useState("");
  const [npHiddenTypes, setNpHiddenTypes] = useState<B2BBusinessType[]>([]);
  const [npBusy, setNpBusy] = useState(false);
  const [npError, setNpError] = useState<string | null>(null);

  const [uploadingProductId, setUploadingProductId] = useState<string | null>(
    null
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingUploadProductId = useRef<string | null>(null);

  const filteredCatalogProducts = useMemo(() => {
    const q = normalizeText(catQuery);
    return products.filter((p) => {
      if (catFilter !== "TODOS" && p.category !== catFilter) return false;
      if (!q) return true;
      const hay = normalizeText(
        `${p.name} ${p.presentation} ${p.sku ?? ""} ${p.category}`
      );
      return hay.includes(q);
    });
  }, [products, catQuery, catFilter]);

  function openEditProduct(product: PanelProductRow) {
    setEditingProduct(product);
    setPName(product.name);
    setPPres(product.presentation);
    setPSale(String(product.sale_price_usd));
    setPCost(String(product.cost_price_usd));
    setPInStock(product.in_stock);
    setPActive(product.active);
    setPHiddenTypes(product.hidden_for_types ?? []);
    setProdError(null);
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!editingProduct || prodBusy) return;
    setProdError(null);
    setProdBusy(true);

    const res = await updateB2BProductAction({
      supplierId,
      productId: editingProduct.id,
      name: pName,
      presentation: pPres,
      salePriceUsd: Number(pSale),
      costPriceUsd: Number(pCost),
      inStock: pInStock,
      active: pActive,
      hiddenForTypes: pHiddenTypes,
    });

    setProdBusy(false);
    if (!res.ok) {
      setProdError(res.error || "No se pudo guardar el producto.");
      return;
    }

    setEditingProduct(null);
    router.refresh();
  }

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    if (npBusy) return;
    setNpError(null);
    setNpBusy(true);

    const res = await createB2BProductAction({
      supplierId,
      sku: npSku,
      name: npName,
      category: npCategory,
      presentation: npPres,
      salePriceUsd: Number(npSale),
      costPriceUsd: Number(npCost || 0),
      description: npDesc,
      hiddenForTypes: npHiddenTypes,
    });

    setNpBusy(false);
    if (!res.ok) {
      setNpError(res.error || "No se pudo crear el producto.");
      return;
    }

    setNewProdOpen(false);
    setNpSku("");
    setNpName("");
    setNpPres("");
    setNpSale("");
    setNpCost("");
    setNpDesc("");
    setNpHiddenTypes([]);
    router.refresh();
  }

  function triggerPhotoUpload(productId: string) {
    pendingUploadProductId.current = productId;
    fileInputRef.current?.click();
  }

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    const productId = pendingUploadProductId.current;
    e.target.value = "";
    if (!file || !productId) return;

    setUploadingProductId(productId);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("productId", productId);
      fd.append("supplierId", supplierId);

      const res = await fetch("/api/business/product-image", {
        method: "POST",
        body: fd,
      });
      if (res.ok) {
        router.refresh();
      }
    } finally {
      setUploadingProductId(null);
    }
  }

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={handleFileSelected}
      />

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-secondary" />
            <input
              type="search"
              value={catQuery}
              onChange={(e) => setCatQuery(e.target.value)}
              placeholder="Buscar producto o SKU para editar precio/costo/foto..."
              className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          <select
            aria-label="Filtrar categoría"
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="h-10 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="TODOS">Todas las categorías</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onOpenAdvancedRates}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
            Opciones de tasa
          </button>

          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setNpError(null);
              setNpHiddenTypes([]);
              setNewProdOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            Nuevo producto
          </Button>
        </div>

        <div className="space-y-2">
          {filteredCatalogProducts.map((product) => {
            const sale = Number(product.sale_price_usd || 0);
            const cost = Number(product.cost_price_usd || 0);
            const marginUsd = roundMoney(sale - cost);
            const marginPct =
              sale > 0 && cost > 0 ? Math.round((marginUsd / sale) * 100) : null;

            return (
              <Card
                key={product.id}
                padding="sm"
                className="flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  {product.image_url ? (
                    <button
                      type="button"
                      onClick={() =>
                        onPreviewProduct({
                          id: product.id,
                          name: product.name,
                          presentation: product.presentation,
                          category: product.category,
                          description: product.description,
                          image_url: product.image_url!,
                          priceUsd: sale,
                        })
                      }
                      aria-label={`Ver foto ampliada de ${product.name}`}
                      className="touch-manipulation group relative h-12 w-12 shrink-0 cursor-zoom-in overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700"
                    >
                      <img
                        src={product.image_url}
                        alt={product.name}
                        className="h-full w-full object-contain p-0.5 transition-transform duration-200 group-hover:scale-105"
                      />
                      <span
                        aria-hidden="true"
                        className="absolute bottom-0.5 right-0.5 flex h-4 w-4 items-center justify-center rounded bg-slate-900/65 text-white"
                      >
                        <ZoomIn className="h-2.5 w-2.5" />
                      </span>
                    </button>
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-secondary dark:border-slate-700 dark:bg-slate-800">
                      <Package className="h-5 w-5" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-xs font-bold text-ocean dark:text-slate-100">
                        {product.name}
                      </p>
                      {!product.in_stock && (
                        <Badge variant="danger">Agotado</Badge>
                      )}
                    </div>
                    <p className="text-[11px] text-secondary">
                      {product.presentation}
                      {product.sku ? ` · ${product.sku}` : ""}
                      {(product.hidden_for_types ?? []).length > 0
                        ? ` · Oculto en ${product.hidden_for_types.length} ${
                            product.hidden_for_types.length === 1
                              ? "rubro"
                              : "rubros"
                          }`
                        : ""}
                    </p>
                    <div className="flex flex-wrap gap-2 text-[11px]">
                      <span>
                        Venta:{" "}
                        <strong className="price text-ocean dark:text-slate-100">
                          {formatUsd(sale)}
                        </strong>
                      </span>
                      <span className="text-secondary">
                        Costo:{" "}
                        <strong className="price text-ocean dark:text-slate-200">
                          {cost > 0 ? formatUsd(cost) : "Sin cargar"}
                        </strong>
                      </span>
                      {cost > 0 && (
                        <span
                          className={`price font-bold ${
                            marginUsd >= 0 ? "text-emerald-600" : "text-red-600"
                          }`}
                        >
                          Margen: {formatUsd(marginUsd)}
                          {marginPct !== null ? ` (${marginPct}%)` : ""}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={uploadingProductId === product.id}
                    onClick={() => triggerPhotoUpload(product.id)}
                    title="Subir foto"
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2 text-[11px] font-semibold text-ocean hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    {uploadingProductId === product.id ? "..." : "Foto"}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditProduct(product)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-mint px-2.5 text-[11px] font-bold text-ink hover:bg-mint-hover"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Editar
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      </div>

      {/* MODAL: EDITAR PRODUCTO Y COSTO PRIVADO */}
      <BottomSheet
        open={Boolean(editingProduct)}
        onClose={() => setEditingProduct(null)}
        title="Editar producto y costo privado"
        subtitle={editingProduct?.sku ?? undefined}
      >
        {editingProduct && (
          <form onSubmit={handleSaveProduct} className="space-y-3">
            <input
              type="text"
              required
              value={pName}
              onChange={(e) => setPName(e.target.value)}
              placeholder="Nombre del producto"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              required
              value={pPres}
              onChange={(e) => setPPres(e.target.value)}
              placeholder="Presentación (ej. 200 unidades)"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-secondary">
                  Precio venta (USD)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={pSale}
                  onChange={(e) => setPSale(e.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-secondary">
                  Costo mayorista (privado)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={pCost}
                  onChange={(e) => setPCost(e.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex gap-4 text-xs text-ocean dark:text-slate-200">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={pInStock}
                  onChange={(e) => setPInStock(e.target.checked)}
                  className="h-4 w-4 accent-mint"
                />
                Disponible (en stock)
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={pActive}
                  onChange={(e) => setPActive(e.target.checked)}
                  className="h-4 w-4 accent-mint"
                />
                Visible en catálogo
              </label>
            </div>

            <HiddenBusinessTypesPicker
              selected={pHiddenTypes}
              onToggle={(type) =>
                setPHiddenTypes((prev) =>
                  prev.includes(type)
                    ? prev.filter((t) => t !== type)
                    : [...prev, type]
                )
              }
            />

            {prodError && (
              <p className="text-xs font-medium text-red-600">{prodError}</p>
            )}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              disabled={prodBusy}
            >
              {prodBusy ? "Guardando..." : "Guardar cambios"}
            </Button>
          </form>
        )}
      </BottomSheet>

      {/* MODAL: NUEVO PRODUCTO */}
      <BottomSheet
        open={newProdOpen}
        onClose={() => setNewProdOpen(false)}
        title="Agregar nuevo producto"
      >
        <form onSubmit={handleCreateProduct} className="space-y-2.5">
          <div className="grid grid-cols-3 gap-2">
            <input
              type="text"
              value={npSku}
              onChange={(e) => setNpSku(e.target.value)}
              placeholder="SKU (opc.)"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              required
              value={npName}
              onChange={(e) => setNpName(e.target.value)}
              placeholder="Nombre producto *"
              className="col-span-2 h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          <select
            value={npCategory}
            onChange={(e) => setNpCategory(e.target.value)}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            value={npPres}
            onChange={(e) => setNpPres(e.target.value)}
            placeholder="Presentación (ej. Bulto 200 unidades) *"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              step="0.01"
              min="0"
              required
              value={npSale}
              onChange={(e) => setNpSale(e.target.value)}
              placeholder="Precio venta USD *"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <input
              type="number"
              step="0.01"
              min="0"
              value={npCost}
              onChange={(e) => setNpCost(e.target.value)}
              placeholder="Costo mayorista USD"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          <input
            type="text"
            value={npDesc}
            onChange={(e) => setNpDesc(e.target.value)}
            placeholder="Nota o descripción (opcional)"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <HiddenBusinessTypesPicker
            selected={npHiddenTypes}
            onToggle={(type) =>
              setNpHiddenTypes((prev) =>
                prev.includes(type)
                  ? prev.filter((t) => t !== type)
                  : [...prev, type]
              )
            }
          />
          {npError && <p className="text-xs font-medium text-red-600">{npError}</p>}
          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            disabled={npBusy}
          >
            {npBusy ? "Creando..." : "Crear producto"}
          </Button>
        </form>
      </BottomSheet>
    </>
  );
}
