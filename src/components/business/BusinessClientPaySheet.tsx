"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  FileImage,
  Loader2,
  Sparkles,
  Upload,
} from "lucide-react";
import { submitB2BClientPaymentAction } from "@/app/business/actions";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import type { B2BRateType } from "@/lib/b2bRates";
import { formatBs, formatUsd, roundMoney, usdToBs } from "@/lib/pricing";
import { formatB2BOrderNumber } from "@/types/business";
import type { PaymentProofPrecheckResult } from "@/types/domain";

export interface ClientOpenOrderOption {
  id: string;
  order_number: number;
  total_usd: number;
  paid_usd: number;
  balance_usd: number;
  created_at: string;
}

export interface SupplierPagoMovilInfo {
  bank: string;
  phone: string;
  document: string;
  qrUrl?: string | null;
}

interface BusinessClientPaySheetProps {
  open: boolean;
  onClose: () => void;
  openOrders: ClientOpenOrderOption[];
  initialOrderId?: string | null;
  rateBs: number;
  rateLabel: string;
  rateType: B2BRateType;
  customRateBs?: number | null;
  pagoMovil: SupplierPagoMovilInfo;
}

function formatPhoneDisplay(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 11) {
    return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  }
  return raw;
}

export function BusinessClientPaySheet({
  open,
  onClose,
  openOrders,
  initialOrderId,
  rateBs,
  rateLabel,
  rateType,
  customRateBs,
  pagoMovil,
}: BusinessClientPaySheetProps) {
  const router = useRouter();
  const [mode, setMode] = useState<"FIFO" | "SPECIFIC">("FIFO");
  const [selectedOrderId, setSelectedOrderId] = useState("");
  const [amountUsdInput, setAmountUsdInput] = useState("");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submittedInfo, setSubmittedInfo] = useState<{
    amountUsd: number;
    amountBs: number;
    precheck: PaymentProofPrecheckResult | null;
  } | null>(null);

  const totalPendingUsd = useMemo(
    () => roundMoney(openOrders.reduce((acc, o) => acc + o.balance_usd, 0)),
    [openOrders]
  );

  useEffect(() => {
    if (!open) return;
    const match = initialOrderId
      ? openOrders.find((o) => o.id === initialOrderId)
      : undefined;

    if (match) {
      setMode("SPECIFIC");
      setSelectedOrderId(match.id);
      setAmountUsdInput(match.balance_usd.toFixed(2));
    } else {
      setMode("FIFO");
      setSelectedOrderId(openOrders[0]?.id ?? "");
      setAmountUsdInput(totalPendingUsd > 0 ? totalPendingUsd.toFixed(2) : "");
    }

    setReference("");
    setNotes("");
    setSelectedFile(null);
    setPreviewUrl(null);
    setError(null);
    setStatusText(null);
    setSubmittedInfo(null);
  }, [open, initialOrderId, openOrders, totalPendingUsd]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const selectedOrder = useMemo(
    () => openOrders.find((o) => o.id === selectedOrderId) ?? openOrders[0],
    [openOrders, selectedOrderId]
  );

  const maxAmountUsd =
    mode === "SPECIFIC" ? selectedOrder?.balance_usd ?? 0 : totalPendingUsd;
  const parsedAmountUsd = roundMoney(Number(amountUsdInput || 0));
  const amountBs =
    parsedAmountUsd > 0 && rateBs > 0 ? usdToBs(parsedAmountUsd, rateBs) : 0;

  const fifoPreview = useMemo(() => {
    if (
      mode !== "FIFO" ||
      !Number.isFinite(parsedAmountUsd) ||
      parsedAmountUsd <= 0 ||
      parsedAmountUsd > totalPendingUsd + 0.01
    ) {
      return [];
    }
    let remaining = Math.min(parsedAmountUsd, totalPendingUsd);
    const rows: Array<{
      orderId: string;
      orderNumber: number;
      applyUsd: number;
      closesInvoice: boolean;
    }> = [];
    for (const item of openOrders) {
      if (remaining <= 0.009) break;
      const applyUsd = roundMoney(Math.min(remaining, item.balance_usd));
      if (applyUsd <= 0) continue;
      rows.push({
        orderId: item.id,
        orderNumber: item.order_number,
        applyUsd,
        closesInvoice: applyUsd >= item.balance_usd - 0.01,
      });
      remaining = roundMoney(remaining - applyUsd);
    }
    return rows;
  }, [mode, parsedAmountUsd, totalPendingUsd, openOrders]);

  async function copyText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Clipboard fallback ignored
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setError(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);

    if (!file) {
      setSelectedFile(null);
      setPreviewUrl(null);
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError("El comprobante supera los 8 MB permitidos.");
      return;
    }
    setSelectedFile(file);
    setPreviewUrl(file.type.startsWith("image/") ? URL.createObjectURL(file) : null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!Number.isFinite(parsedAmountUsd) || parsedAmountUsd <= 0) {
      setError("Ingresa un monto válido en USD.");
      return;
    }
    if (parsedAmountUsd > maxAmountUsd + 0.01) {
      setError(
        `El monto no puede superar ${formatUsd(maxAmountUsd)} (${
          mode === "SPECIFIC" ? "saldo de la factura" : "saldo pendiente total"
        }).`
      );
      return;
    }
    if (!selectedFile) {
      setError("Sube la captura o comprobante de tu Pago Móvil.");
      return;
    }

    setError(null);
    setSubmitting(true);
    setStatusText("Subiendo comprobante...");

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("amountUsd", String(parsedAmountUsd));
      formData.append("rateType", rateType);
      if (customRateBs && customRateBs > 0) {
        formData.append("customRateBs", String(customRateBs));
      }

      const uploadRes = await fetch("/api/business/payment-proof", {
        method: "POST",
        body: formData,
      });

      const uploadJson = (await uploadRes.json()) as {
        ok?: boolean;
        proofPath?: string;
        precheck?: PaymentProofPrecheckResult | null;
        error?: string;
      };

      if (!uploadRes.ok || !uploadJson.ok || !uploadJson.proofPath) {
        setError(uploadJson.error || "No se pudo subir el comprobante.");
        setSubmitting(false);
        setStatusText(null);
        return;
      }

      setStatusText("Registrando pago por aplicar...");
      const saveRes = await submitB2BClientPaymentAction({
        orderId: mode === "SPECIFIC" ? selectedOrder?.id ?? null : null,
        amountUsd: parsedAmountUsd,
        proofPath: uploadJson.proofPath,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
        precheck: uploadJson.precheck ?? null,
      });

      if (!saveRes.ok) {
        setError(saveRes.error || "No se pudo registrar el abono.");
        setSubmitting(false);
        setStatusText(null);
        return;
      }

      setSubmittedInfo({
        amountUsd: parsedAmountUsd,
        amountBs,
        precheck: uploadJson.precheck ?? null,
      });
      setSubmitting(false);
      setStatusText(null);
      router.refresh();
    } catch {
      setError("Ocurrió un error de conexión al enviar el comprobante.");
      setSubmitting(false);
      setStatusText(null);
    }
  }

  const phoneDigits = pagoMovil.phone.replace(/\D/g, "") || "04123036279";
  const docDigits = pagoMovil.document.replace(/\D/g, "") || "14518040";
  const allCopyText = `${pagoMovil.bank}\nTeléfono: ${phoneDigits}\nCédula: ${docDigits}${
    amountBs > 0 ? `\nMonto: ${amountBs.toFixed(2)} Bs` : ""
  }`;

  return (
    <BottomSheet
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title="Reportar Pago Móvil"
    >
      {submittedInfo ? (
        <div className="space-y-4 py-1">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4 text-center dark:border-emerald-800/70 dark:bg-emerald-950/30">
            <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-600 dark:text-emerald-400" />
            <h3 className="mt-2 text-base font-extrabold text-ocean dark:text-slate-100">
              ¡Comprobante recibido!
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-secondary">
              Tu abono de{" "}
              <strong className="text-ocean dark:text-slate-100">
                {formatUsd(submittedInfo.amountUsd)}
              </strong>{" "}
              ({formatBs(submittedInfo.amountBs)}) quedó registrado como{" "}
              <strong className="text-amber-700 dark:text-amber-300">
                pago por aplicar
              </strong>{" "}
              mientras una propietaria de Insumos Fasano lo verifica.
            </p>
          </div>

          {submittedInfo.precheck && (
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-900/50">
              <p className="flex items-center gap-1.5 font-bold text-ocean dark:text-slate-100">
                <Sparkles className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
                Pre-verificación automática
              </p>
              <p className="mt-1 text-secondary">
                {submittedInfo.precheck.summary}
                {submittedInfo.precheck.reference_number
                  ? ` · Ref. ${submittedInfo.precheck.reference_number}`
                  : ""}
              </p>
            </div>
          )}

          <Button type="button" className="w-full" onClick={onClose}>
            Listo
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {openOrders.length > 0 && (
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => {
                  setMode("FIFO");
                  setAmountUsdInput(
                    totalPendingUsd > 0 ? totalPendingUsd.toFixed(2) : ""
                  );
                }}
                className={`rounded-lg px-2.5 py-2 text-xs font-bold transition-colors ${
                  mode === "FIFO"
                    ? "bg-white text-ocean shadow-sm dark:bg-slate-800 dark:text-slate-100"
                    : "text-secondary hover:text-ocean dark:hover:text-slate-200"
                }`}
              >
                Abono general
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("SPECIFIC");
                  const target = selectedOrder ?? openOrders[0];
                  if (target) {
                    setSelectedOrderId(target.id);
                    setAmountUsdInput(target.balance_usd.toFixed(2));
                  }
                }}
                className={`rounded-lg px-2.5 py-2 text-xs font-bold transition-colors ${
                  mode === "SPECIFIC"
                    ? "bg-white text-ocean shadow-sm dark:bg-slate-800 dark:text-slate-100"
                    : "text-secondary hover:text-ocean dark:hover:text-slate-200"
                }`}
              >
                A una factura
              </button>
            </div>
          )}

          {mode === "SPECIFIC" && openOrders.length > 0 && (
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-secondary">
                Factura a abonar
              </label>
              <select
                value={selectedOrder?.id ?? ""}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedOrderId(nextId);
                  const found = openOrders.find((o) => o.id === nextId);
                  if (found) setAmountUsdInput(found.balance_usd.toFixed(2));
                }}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-ocean outline-none focus:border-mint dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                {openOrders.map((o) => (
                  <option key={o.id} value={o.id}>
                    Factura {formatB2BOrderNumber(o.order_number)} · Pendiente{" "}
                    {formatUsd(o.balance_usd)}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-secondary">
                Monto a pagar (USD)
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                max={maxAmountUsd > 0 ? maxAmountUsd : undefined}
                value={amountUsdInput}
                onChange={(e) => setAmountUsdInput(e.target.value)}
                className="price h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-ocean outline-none focus:border-mint dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-secondary">
                Equivalente ({rateLabel})
              </label>
              <div className="flex h-10 items-center justify-between gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 dark:border-slate-700 dark:bg-slate-900/70">
                <span className="price truncate text-xs font-extrabold text-ocean dark:text-slate-100">
                  {amountBs > 0 ? formatBs(amountBs) : "0,00 Bs"}
                </span>
                {amountBs > 0 && (
                  <button
                    type="button"
                    onClick={() => copyText("amountBs", amountBs.toFixed(2))}
                    className="shrink-0 text-[10px] font-bold text-mint-hover hover:underline dark:text-mint"
                  >
                    {copiedKey === "amountBs" ? "Copiado" : "Copiar"}
                  </button>
                )}
              </div>
            </div>
          </div>

          {mode === "FIFO" && fifoPreview.length > 0 && (
            <div className="rounded-xl border border-mint/40 bg-mint/10 px-3 py-2 text-[11px]">
              <p className="font-bold text-ocean dark:text-slate-100">
                Se aplicará por antigüedad al aprobarse:
              </p>
              <ul className="mt-1 space-y-0.5 text-secondary">
                {fifoPreview.map((row) => (
                  <li key={row.orderId} className="flex justify-between gap-2">
                    <span>
                      Factura {formatB2BOrderNumber(row.orderNumber)}
                      {row.closesInvoice ? " (salda)" : " (abono)"}
                    </span>
                    <span className="price font-semibold text-ocean dark:text-slate-100">
                      {formatUsd(row.applyUsd)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Datos Pago Móvil */}
          <div className="space-y-2 rounded-2xl border border-slate-200/90 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-extrabold text-ocean dark:text-slate-100">
                <CreditCard className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
                Datos Pago Móvil
              </p>
              <button
                type="button"
                onClick={() => copyText("all", allCopyText)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {copiedKey === "all" ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-600" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    Copiar todo
                  </>
                )}
              </button>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between rounded-xl bg-white px-3 py-2 dark:bg-slate-800/80">
                <div>
                  <span className="text-[10px] text-secondary">Banco</span>
                  <p className="font-bold text-ocean dark:text-slate-100">
                    {pagoMovil.bank}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => copyText("bank", pagoMovil.bank)}
                  className="text-[11px] font-bold text-mint-hover hover:underline dark:text-mint"
                >
                  {copiedKey === "bank" ? "Copiado" : "Copiar"}
                </button>
              </div>

              <div className="flex items-center justify-between rounded-xl bg-white px-3 py-2 dark:bg-slate-800/80">
                <div>
                  <span className="text-[10px] text-secondary">Teléfono</span>
                  <p className="price font-bold text-ocean dark:text-slate-100">
                    {formatPhoneDisplay(phoneDigits)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => copyText("phone", phoneDigits)}
                  className="text-[11px] font-bold text-mint-hover hover:underline dark:text-mint"
                >
                  {copiedKey === "phone" ? "Copiado" : "Copiar"}
                </button>
              </div>

              <div className="flex items-center justify-between rounded-xl bg-white px-3 py-2 dark:bg-slate-800/80">
                <div>
                  <span className="text-[10px] text-secondary">
                    Cédula de identidad
                  </span>
                  <p className="price font-bold text-ocean dark:text-slate-100">
                    {docDigits}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => copyText("doc", docDigits)}
                  className="text-[11px] font-bold text-mint-hover hover:underline dark:text-mint"
                >
                  {copiedKey === "doc" ? "Copiado" : "Copiar"}
                </button>
              </div>
            </div>

            {pagoMovil.qrUrl && (
              <div className="pt-1 text-center">
                <img
                  src={pagoMovil.qrUrl}
                  alt="QR Pago Móvil Insumos Fasano"
                  className="mx-auto max-h-44 rounded-xl border border-slate-200 bg-white p-1.5 dark:border-slate-700"
                />
              </div>
            )}
          </div>

          {/* Comprobante */}
          <div className="space-y-2">
            <label className="block text-[11px] font-semibold text-secondary">
              Comprobante de pago (captura o PDF)
            </label>
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-3 py-3 text-xs font-semibold text-ocean transition-colors hover:border-mint hover:bg-mint/5 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-100">
              {selectedFile ? (
                <>
                  <FileImage className="h-4 w-4 text-mint-hover dark:text-mint" />
                  <span className="truncate">{selectedFile.name}</span>
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4 text-mint-hover dark:text-mint" />
                  <span>Subir captura del Pago Móvil</span>
                </>
              )}
              <input
                type="file"
                accept="image/*,application/pdf"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>

            {previewUrl && (
              <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
                <img
                  src={previewUrl}
                  alt="Vista previa del comprobante"
                  className="max-h-44 w-full object-contain bg-slate-100 dark:bg-slate-900"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="Nro. referencia (opcional)"
              className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean outline-none focus:border-mint dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Nota breve (opcional)"
              className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean outline-none focus:border-mint dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          {error && (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={submitting}
            >
              Cancelar
            </Button>
            <Button type="submit" size="sm" disabled={submitting || !selectedFile}>
              {submitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {statusText || "Enviando..."}
                </>
              ) : (
                "Enviar comprobante"
              )}
            </Button>
          </div>
        </form>
      )}
    </BottomSheet>
  );
}

interface BusinessClientPayTriggerProps {
  label: string;
  variant?: "primary" | "outline" | "ghost";
  size?: "sm" | "md";
  className?: string;
  openOrders: ClientOpenOrderOption[];
  initialOrderId?: string | null;
  rateBs: number;
  rateLabel: string;
  rateType: B2BRateType;
  customRateBs?: number | null;
  pagoMovil: SupplierPagoMovilInfo;
}

export function BusinessClientPayTrigger({
  label,
  variant = "primary",
  size = "sm",
  className,
  openOrders,
  initialOrderId = null,
  rateBs,
  rateLabel,
  rateType,
  customRateBs,
  pagoMovil,
}: BusinessClientPayTriggerProps) {
  const [open, setOpen] = useState(false);

  if (openOrders.length === 0) return null;

  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        className={className}
        onClick={() => setOpen(true)}
      >
        <CreditCard className="h-3.5 w-3.5" />
        {label}
      </Button>
      {open && (
        <BusinessClientPaySheet
          open={open}
          onClose={() => setOpen(false)}
          openOrders={openOrders}
          initialOrderId={initialOrderId}
          rateBs={rateBs}
          rateLabel={rateLabel}
          rateType={rateType}
          customRateBs={customRateBs}
          pagoMovil={pagoMovil}
        />
      )}
    </>
  );
}
