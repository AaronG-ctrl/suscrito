"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Minus,
  Plus,
  QrCode,
  SkipForward,
  Upload,
} from "lucide-react";
import {
  skipNextDeliveryAction,
  submitPaymentProofAction,
  updatePendingOrderQtyAction,
} from "@/app/cliente/actions";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { WhatsAppSimBanner } from "@/components/whatsapp/WhatsAppSimBanner";
import {
  ORDER_STATUS_META,
  calculateOrderTotals,
  formatBs,
  formatUsd,
  usdToBs,
} from "@/lib/pricing";
import { uploadFileToStorage } from "@/lib/storageUpload";
import type { Order, Product } from "@/types/database";
import type {
  PaymentProofPrecheckResult,
  WhatsAppSendResult,
} from "@/types/domain";

interface PaymentCheckoutClientProps {
  userId: string;
  order: Order;
  tasaBcv: number;
  pagoMovilInfo: string;
  binancePayInfo: string | null;
  binanceQrSignedUrl: string | null;
  refillProduct: Product | null;
  containerProduct: Product | null;
  existingProofSignedUrl: string | null;
  waPreview: WhatsAppSendResult;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
    reader.readAsDataURL(file);
  });
}

export function PaymentCheckoutClient({
  userId,
  order,
  tasaBcv,
  pagoMovilInfo,
  binancePayInfo,
  binanceQrSignedUrl,
  refillProduct,
  containerProduct,
  existingProofSignedUrl,
  waPreview,
}: PaymentCheckoutClientProps) {
  const router = useRouter();

  const unitRefillTotal = refillProduct
    ? Number(refillProduct.base_price_usd) +
      Number(refillProduct.service_fee_shopper_usd) +
      Number(refillProduct.platform_fee_usd)
    : 2.5;
  const containerPrice = Number(containerProduct?.base_price_usd ?? 8);

  const initialBottles = Math.max(2, order.bottles_delivered ?? 2);
  const inferredContainers = useMemo(() => {
    const diff = Number(order.total_amount_usd) - initialBottles * unitRefillTotal;
    if (diff > 1 && containerPrice > 0) {
      return Math.max(0, Math.round(diff / containerPrice));
    }
    return 0;
  }, [order.total_amount_usd, initialBottles, unitRefillTotal, containerPrice]);

  const [bottlesQty, setBottlesQty] = useState<number>(initialBottles);
  const [syncState, setSyncState] = useState<"idle" | "saving" | "saved">("idle");
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const isFirstRender = useRef(true);

  const [paymentTab, setPaymentTab] = useState<"pago_movil" | "binance">("pago_movil");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const [precheckResult, setPrecheckResult] =
    useState<PaymentProofPrecheckResult | null>(null);

  const [uploading, setUploading] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const canEditQty = order.status === "PENDIENTE_CONFIRMACION";
  const canUploadProof =
    order.status === "PENDIENTE_CONFIRMACION" ||
    order.status === "PAGO_EN_REVISION";

  // Instantaneous client-side recalculation so UI updates at 60fps without waiting for DB
  const liveTotals = useMemo(() => {
    if (!canEditQty) {
      return {
        subtotal_products_usd: Number(order.subtotal_products_usd),
        shopper_fee_usd: Number(order.shopper_fee_usd),
        platform_fee_usd: Number(order.platform_fee_usd),
        total_amount_usd: Number(order.total_amount_usd),
      };
    }
    return calculateOrderTotals({
      bottlesQty,
      newContainersQty: inferredContainers,
      refillProduct,
      containerProduct,
    });
  }, [
    canEditQty,
    bottlesQty,
    inferredContainers,
    refillProduct,
    containerProduct,
    order.subtotal_products_usd,
    order.shopper_fee_usd,
    order.platform_fee_usd,
    order.total_amount_usd,
  ]);

  // Silent debounced sync with Supabase when quantity changes
  useEffect(() => {
    if (!canEditQty) return;
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    setSyncState("saving");
    const timer = setTimeout(async () => {
      const res = await updatePendingOrderQtyAction(
        order.id,
        bottlesQty,
        inferredContainers
      );
      if (res.ok) {
        setSyncState("saved");
      } else {
        setSyncState("idle");
        setError(res.error || "No se pudo actualizar el pedido.");
      }
    }, 450);

    return () => clearTimeout(timer);
  }, [bottlesQty, canEditQty, inferredContainers, order.id]);

  const effectiveRate = tasaBcv > 0 ? tasaBcv : Number(order.exchange_rate_bs || 50);
  const amountUsd = liveTotals.total_amount_usd;
  const amountBs = usdToBs(amountUsd, effectiveRate);

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setError(null);
    if (!file) {
      setSelectedFile(null);
      setLocalPreview(null);
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError("El archivo supera los 8 MB permitidos.");
      return;
    }
    setSelectedFile(file);
    if (file.type.startsWith("image/")) {
      setLocalPreview(URL.createObjectURL(file));
    } else {
      setLocalPreview(null);
    }
  }

  async function handleUploadProof(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile) {
      setError("Selecciona una captura o comprobante antes de enviar.");
      return;
    }

    setError(null);
    setSuccessMsg(null);
    setUploading(true);

    try {
      // Ensure latest quantity is persisted before submitting proof
      if (canEditQty && bottlesQty !== initialBottles) {
        await updatePendingOrderQtyAction(
          order.id,
          bottlesQty,
          inferredContainers
        );
      }

      const { path: storagePath } = await uploadFileToStorage({
        file: selectedFile,
        bucket: "payment_proofs",
        orderId: order.id,
      });

      const res = await submitPaymentProofAction(order.id, storagePath);
      if (!res.ok) {
        setError(res.error || "No se pudo registrar el comprobante.");
        setUploading(false);
        return;
      }

      // Automated pre-check for image proofs so admin sees instant verification summary
      if (selectedFile.type.startsWith("image/")) {
        try {
          const imageBase64 = await fileToBase64(selectedFile);
          const preRes = await fetch("/api/ai/precheck-payment", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              orderId: order.id,
              paymentProofPath: storagePath,
              imageBase64,
              mimeType: selectedFile.type,
              paymentMethod: paymentTab,
            }),
          });
          if (preRes.ok) {
            const preJson = (await preRes.json()) as {
              precheck?: PaymentProofPrecheckResult;
            };
            if (preJson.precheck) {
              setPrecheckResult(preJson.precheck);
            }
          }
        } catch {
          // Pre-check is non-blocking; human admin reviews regardless
        }
      }

      setSelectedFile(null);
      setSuccessMsg(
        "Comprobante recibido. Ya pasó la pre-revisión inicial y en breve lo confirmamos."
      );
      router.refresh();
    } catch {
      setError("Error inesperado subiendo tu comprobante.");
    } finally {
      setUploading(false);
    }
  }

  async function handleSkipDelivery() {
    if (!order.subscription_id) return;
    setSkipping(true);
    setError(null);
    const res = await skipNextDeliveryAction(order.subscription_id, order.id);
    setSkipping(false);
    if (!res.ok) {
      setError(res.error || "No se pudo saltar la entrega.");
      return;
    }
    router.push("/cliente/dashboard");
    router.refresh();
  }

  const proofPreviewUrl = localPreview || existingProofSignedUrl;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Link
          href="/cliente/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-secondary hover:text-ocean"
        >
          <ArrowLeft className="h-4 w-4" /> Volver al panel
        </Link>
        <Badge variant={ORDER_STATUS_META[order.status].variant}>
          {ORDER_STATUS_META[order.status].label}
        </Badge>
      </div>

      {/* Resumen del Pedido */}
      <Card padding="none" className="overflow-hidden">
        <div className="flex items-center justify-between gap-2 bg-ocean px-5 py-3.5 text-white">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-mint">
              Resumen del pedido
            </p>
            <p className="text-sm font-bold">Pedido #{order.id.slice(0, 8)}</p>
          </div>
          <span className="price rounded-lg bg-white/10 px-2.5 py-1 text-xs font-semibold text-mint">
            BCV {effectiveRate.toFixed(2)} Bs/$
          </span>
        </div>

        <div className="space-y-3 p-5 text-sm">
          {canEditQty && (
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-appbg px-3.5 py-2.5">
              <div>
                <p className="text-xs font-bold text-ocean">Cantidad de botellones</p>
                <p className="text-[11px] text-secondary">
                  {syncState === "saving"
                    ? "Guardando cambio..."
                    : syncState === "saved"
                    ? "Cantidad actualizada"
                    : "Mínimo 2 recargas"}
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  aria-label="Menos botellones"
                  onClick={() => setBottlesQty((q) => Math.max(2, q - 1))}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-ocean active:scale-95"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="price w-7 text-center text-base font-extrabold text-ocean">
                  {bottlesQty}
                </span>
                <button
                  type="button"
                  aria-label="Más botellones"
                  onClick={() => setBottlesQty((q) => Math.min(30, q + 1))}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-ocean active:scale-95"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          <div className="flex items-baseline justify-between pt-1">
            <div>
              <span className="font-bold text-ocean dark:text-slate-100">Total a pagar</span>
              <button
                type="button"
                onClick={() => setBreakdownOpen((prev) => !prev)}
                aria-expanded={breakdownOpen}
                className="mt-1 flex items-center gap-1 text-xs font-semibold text-secondary transition-colors hover:text-ocean dark:text-slate-400 dark:hover:text-slate-200"
              >
                <span>{breakdownOpen ? "Ocultar desglose" : "Ver desglose"}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-200 ${
                    breakdownOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
            </div>
            <div className="text-right">
              <p className="price text-2xl font-extrabold text-ocean dark:text-slate-100">
                {formatUsd(amountUsd)}
              </p>
              <p className="price text-sm font-bold text-mint-hover">
                {formatBs(amountBs)}
              </p>
            </div>
          </div>

          {breakdownOpen && (
            <div className="space-y-2 border-t border-dashed border-slate-200 pt-3 dark:border-slate-800">
              <div className="flex justify-between gap-3">
                <span className="text-secondary dark:text-slate-300">
                  Botellones 20 L ({bottlesQty}
                  {inferredContainers > 0 ? ` + ${inferredContainers} envases` : ""})
                </span>
                <span className="price font-semibold text-ocean transition-all dark:text-slate-100">
                  {formatUsd(liveTotals.subtotal_products_usd)}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-secondary dark:text-slate-300">
                  Llevarlos hasta tu puerta
                </span>
                <span className="price font-semibold text-ocean transition-all dark:text-slate-100">
                  {formatUsd(liveTotals.shopper_fee_usd + liveTotals.platform_fee_usd)}
                </span>
              </div>
            </div>
          )}
        </div>
      </Card>

      {/* Payment Method Details: Pago Móvil / Binance Pay */}
      {canUploadProof && (
        <Card className="space-y-4">
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-appbg p-1">
            <button
              type="button"
              onClick={() => setPaymentTab("pago_movil")}
              className={`h-9 rounded-lg text-xs font-bold transition-colors ${
                paymentTab === "pago_movil"
                  ? "bg-mint text-ink shadow-sm"
                  : "text-secondary hover:text-ocean dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              Pago Móvil (Bs.)
            </button>
            <button
              type="button"
              onClick={() => setPaymentTab("binance")}
              className={`h-9 rounded-lg text-xs font-bold transition-colors ${
                paymentTab === "binance"
                  ? "bg-mint text-ink shadow-sm"
                  : "text-secondary hover:text-ocean dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              Binance Pay (USDT)
            </button>
          </div>

          {paymentTab === "pago_movil" ? (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-appbg p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-secondary">
                Datos de Pago Móvil
              </p>
              <div className="flex flex-col items-center rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/pago-movil-qr.png"
                  alt="Código QR Pago Móvil"
                  className="h-48 w-48 rounded-lg object-contain"
                />
                <span className="mt-2 text-[11px] text-secondary">
                  Escanea este QR desde tu app bancaria
                </span>
              </div>
              <p className="text-sm font-bold text-ocean">{pagoMovilInfo}</p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => copyText("pm", pagoMovilInfo)}
                >
                  {copiedKey === "pm" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" /> ¡Datos copiados!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copiar datos
                    </>
                  )}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => copyText("bs", amountBs.toFixed(2))}
                >
                  {copiedKey === "bs" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" /> ¡Monto copiado!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copiar Bs. {amountBs.toFixed(2)}
                    </>
                  )}
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-appbg p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-secondary">
                Datos de Binance Pay (USDT)
              </p>

              {binanceQrSignedUrl ? (
                <div className="flex flex-col items-center rounded-xl border border-slate-200 bg-white p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={binanceQrSignedUrl}
                    alt="Código QR Binance Pay"
                    className="h-48 w-48 rounded-lg object-contain"
                  />
                  <span className="mt-2 text-[11px] text-secondary">
                    Escanea este QR desde tu app de Binance
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2.5 rounded-lg border border-dashed border-slate-300 bg-white p-3 text-xs text-secondary">
                  <QrCode className="h-5 w-5 shrink-0 text-ocean" />
                  <span>
                    QR de Binance pendiente por cargar en configuración. Puedes usar el Pay ID o correo abajo.
                  </span>
                </div>
              )}

              <p className="text-sm font-bold text-ocean">
                {binancePayInfo || "Pay ID / Correo por configurar"}
              </p>

              <div className="flex flex-wrap gap-2">
                {binancePayInfo && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => copyText("binance", binancePayInfo)}
                  >
                    {copiedKey === "binance" ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" /> ¡Pay ID copiado!
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Copiar Pay ID
                      </>
                    )}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => copyText("usdt", amountUsd.toFixed(2))}
                >
                  {copiedKey === "usdt" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" /> ¡Monto copiado!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copiar {amountUsd.toFixed(2)} USDT
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}

          {/* Proof Upload Form */}
          <form onSubmit={handleUploadProof} className="space-y-3">
            <label className="block space-y-1.5">
              <span className="block text-xs font-semibold uppercase tracking-wide text-secondary">
                {order.payment_proof_url
                  ? "Actualizar comprobante de pago"
                  : "Sube la captura de tu pago"}
              </span>
              <input
                type="file"
                accept="image/*,.pdf"
                onChange={handleFileChange}
                className="block w-full cursor-pointer rounded-lg border border-dashed border-slate-300 bg-appbg p-3 text-xs text-secondary file:mr-3 file:rounded-md file:border-0 file:bg-ocean file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:border-mint"
              />
            </label>

            {proofPreviewUrl && (
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-2">
                <p className="mb-1.5 text-[11px] font-semibold text-secondary">
                  Vista previa del comprobante
                </p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={proofPreviewUrl}
                  alt="Comprobante de pago"
                  className="max-h-64 w-full rounded-lg object-contain"
                />
              </div>
            )}

            {precheckResult && (
              <div
                className={`rounded-xl border p-3 text-xs ${
                  precheckResult.precheck_status === "aprobado"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                    : "border-amber-200 bg-amber-50 text-amber-900"
                }`}
              >
                <p className="font-bold">
                  {precheckResult.precheck_status === "aprobado"
                    ? "Pre-revisión automática aprobada"
                    : "Pre-revisión requiere verificación manual"}
                </p>
                <p className="mt-0.5">{precheckResult.summary}</p>
                {precheckResult.reference_number && (
                  <p className="mt-1 text-[11px] font-semibold">
                    Referencia leída: {precheckResult.reference_number}
                  </p>
                )}
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-600">
                {error}
              </div>
            )}

            {successMsg && (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                {successMsg}
              </div>
            )}

            <Button
              type="submit"
              fullWidth
              size="lg"
              disabled={uploading || !selectedFile}
            >
              <Upload className="h-4 w-4" />
              {uploading ? "Enviando y pre-revisando..." : "Enviar comprobante"}
            </Button>
          </form>
        </Card>
      )}

      {/* Read-only Proof Preview when already confirmed/delivered */}
      {!canUploadProof && existingProofSignedUrl && (
        <Card className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wide text-secondary">
            Comprobante registrado
          </p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={existingProofSignedUrl}
            alt="Comprobante aprobado"
            className="max-h-64 w-full rounded-lg object-contain"
          />
        </Card>
      )}

      {/* Skip 1-click */}
      {order.status === "PENDIENTE_CONFIRMACION" && order.subscription_id && (
        <Button
          type="button"
          variant="ghost"
          fullWidth
          disabled={skipping}
          onClick={handleSkipDelivery}
        >
          <SkipForward className="h-4 w-4" />
          {skipping ? "Saltando entrega..." : "Saltar esta semana en 1 clic (sin cargo)"}
        </Button>
      )}

      {/* WhatsApp Simulation Preview */}
      <WhatsAppSimBanner
        templateName={waPreview.templateName}
        recipientPhone={waPreview.to}
        messageText={waPreview.messageText}
        waMeUrl={waPreview.waMeUrl}
        simulated={waPreview.simulated}
      />
    </div>
  );
}
