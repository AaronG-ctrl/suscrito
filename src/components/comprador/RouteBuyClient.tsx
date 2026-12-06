"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Droplets,
  Sparkles,
  Truck,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { formatBs, formatUsd } from "@/lib/pricing";
import { uploadFileToStorage } from "@/lib/storageUpload";
import type { ReceiptValidation, Route } from "@/types/database";
import type { ReceiptOcrResult } from "@/types/domain";

interface ValidationWithSignedUrl extends ReceiptValidation {
  signedUrl: string | null;
}

interface RouteBuyClientProps {
  userId: string;
  route: Route;
  zoneLabel: string;
  expectedBottlesQty: number;
  expectedPlantCostUsd: number;
  expectedPlantCostBs: number;
  tasaBcv: number;
  initialValidations: ValidationWithSignedUrl[];
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
    reader.readAsDataURL(file);
  });
}

export function RouteBuyClient({
  userId,
  route,
  zoneLabel,
  expectedBottlesQty,
  expectedPlantCostUsd,
  expectedPlantCostBs,
  tasaBcv,
  initialValidations,
}: RouteBuyClientProps) {
  const router = useRouter();

  const [checkSealed, setCheckSealed] = useState(false);
  const [checkCount, setCheckCount] = useState(false);
  const [checkInvoice, setCheckInvoice] = useState(false);

  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [auditing, setAuditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latestOcr, setLatestOcr] = useState<ReceiptOcrResult | null>(null);

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const chosen = e.target.files?.[0] ?? null;
    setError(null);
    if (!chosen) {
      setFile(null);
      setPreviewUrl(null);
      return;
    }
    if (chosen.size > 8 * 1024 * 1024) {
      setError("La foto supera los 8 MB permitidos.");
      return;
    }
    setFile(chosen);
    setPreviewUrl(URL.createObjectURL(chosen));
  }

  async function handleAuditReceipt(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setError("Toma o selecciona la fotografía de la factura primero.");
      return;
    }

    setError(null);
    setAuditing(true);

    try {
      const { path: storagePath } = await uploadFileToStorage({
        file,
        bucket: "receipts",
        routeId: route.id,
      });

      const imageBase64 = await fileToBase64(file);

      const response = await fetch("/api/ai/validate-receipt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          routeId: route.id,
          receiptImagePath: storagePath,
          imageBase64,
          mimeType: file.type || "image/jpeg",
          expectedTotalUsd: expectedPlantCostUsd,
          expectedBottlesQty,
          category: "agua",
          exchangeRateBs: tasaBcv,
        }),
      });

      const data = (await response.json()) as {
        ok?: boolean;
        ocrResult?: ReceiptOcrResult;
        error?: string;
      };

      if (!response.ok || !data.ocrResult) {
        setError(data.error || "No pudimos auditar la factura con Gemini.");
        setAuditing(false);
        return;
      }

      setLatestOcr(data.ocrResult);
      setFile(null);
      router.refresh();
    } catch {
      setError("Error de conexión durante la auditoría OCR.");
    } finally {
      setAuditing(false);
    }
  }

  const allChecklistDone = checkSealed && checkCount && checkInvoice;
  const hasApprovedValidation =
    latestOcr?.validation_status === "aprobado" ||
    initialValidations.some((v) => v.validation_status === "aprobado");

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Link
          href="/comprador/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-secondary hover:text-ocean"
        >
          <ArrowLeft className="h-4 w-4" /> Mis Rutas
        </Link>
        <Badge variant="info">Compra en llenadero</Badge>
      </div>

      {/* Consolidated Checklist */}
      <Card className="space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
              {zoneLabel}
            </p>
            <h1 className="text-lg font-extrabold text-ocean">
              Checklist de Compra Consolidado
            </h1>
          </div>
          <Droplets className="h-6 w-6 text-mint-hover" />
        </div>

        <div className="grid grid-cols-2 gap-3 rounded-xl bg-ocean p-4 text-white">
          <div>
            <p className="text-[11px] text-white/75">Total a comprar</p>
            <p className="price mt-0.5 text-2xl font-extrabold text-mint">
              {expectedBottlesQty}{" "}
              <span className="text-xs font-semibold text-white">botellones</span>
            </p>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-white/75">Costo esperado planta</p>
            <p className="price mt-0.5 text-xl font-extrabold text-white">
              {formatUsd(expectedPlantCostUsd)}
            </p>
            <p className="price text-[11px] text-mint">
              {formatBs(expectedPlantCostBs)}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between rounded-lg bg-appbg px-3 py-2 text-xs">
          <span className="text-secondary">Presupuesto operativo asignado:</span>
          <span className="price font-bold text-ocean">
            {formatUsd(Number(route.operating_budget_assigned_usd ?? 0))}
          </span>
        </div>

        <div className="space-y-2">
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-secondary">
            <ClipboardCheck className="h-4 w-4" /> Verificación en planta
          </p>

          {[
            {
              checked: checkCount,
              toggle: () => setCheckCount((v) => !v),
              label: `Cargué exactamente ${expectedBottlesQty} botellones de 20L`,
            },
            {
              checked: checkSealed,
              toggle: () => setCheckSealed((v) => !v),
              label: "Todos tienen precinto térmico de seguridad intacto",
            },
            {
              checked: checkInvoice,
              toggle: () => setCheckInvoice((v) => !v),
              label: "Recibí factura o recibo legible del llenadero",
            },
          ].map((item, idx) => (
            <button
              key={idx}
              type="button"
              onClick={item.toggle}
              className={`flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition-colors ${
                item.checked
                  ? "border-mint bg-mint-soft/70 text-ocean"
                  : "border-slate-200 bg-white text-secondary"
              }`}
            >
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                  item.checked
                    ? "border-mint bg-mint text-ocean"
                    : "border-slate-300 bg-white"
                }`}
              >
                {item.checked && <CheckCircle2 className="h-3.5 w-3.5" />}
              </span>
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </Card>

      {/* Receipt Upload */}
      <Card className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <Badge variant="info">Verificación automática</Badge>
            <h2 className="mt-1.5 text-base font-extrabold text-ocean">
              Sube la foto de la factura
            </h2>
          </div>
          <span className="price text-xs font-semibold text-secondary">
            Tasa BCV {tasaBcv.toFixed(2)}
          </span>
        </div>

        <form onSubmit={handleAuditReceipt} className="space-y-3">
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-appbg p-5 text-center transition-colors hover:border-mint">
            <Camera className="h-6 w-6 text-ocean" />
            <span className="text-xs font-bold text-ocean">
              {file ? file.name : "Toca para tomar foto o subir factura"}
            </span>
            <span className="text-[11px] text-secondary">
              Tolerancia agua: ±2% por redondeo cambiario
            </span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileSelect}
              className="hidden"
            />
          </label>

          {previewUrl && (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt="Factura seleccionada"
                className="max-h-60 w-full rounded-lg object-contain"
              />
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-600">
              {error}
            </div>
          )}

          <Button
            type="submit"
            fullWidth
            size="lg"
            disabled={auditing || !file}
          >
            <Sparkles className="h-4 w-4" />
            {auditing
              ? "Validando factura..."
              : "Subir y validar factura"}
          </Button>
        </form>

        {latestOcr && (
          <div
            className={`space-y-2.5 rounded-xl border p-4 ${
              latestOcr.validation_status === "aprobado"
                ? "border-emerald-200 bg-emerald-50/70"
                : "border-red-200 bg-red-50/70"
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {latestOcr.validation_status === "aprobado" ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                ) : (
                  <AlertTriangle className="h-5 w-5 text-red-600" />
                )}
                <span className="text-sm font-extrabold text-ocean">
                  {latestOcr.validation_status === "aprobado"
                    ? "Factura Aprobada"
                    : "Incidencia Detectada"}
                </span>
              </div>
              <Badge
                variant={
                  latestOcr.validation_status === "aprobado" ? "success" : "danger"
                }
              >
                {latestOcr.currency_detected} · Var {latestOcr.variance_pct}%
              </Badge>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="text-secondary">Total impreso:</span>{" "}
                <strong className="price text-ocean">
                  {latestOcr.currency_detected === "BS"
                    ? formatBs(latestOcr.actual_total_original)
                    : formatUsd(latestOcr.actual_total_original)}
                </strong>
              </div>
              <div>
                <span className="text-secondary">Equivalente USD:</span>{" "}
                <strong className="price text-ocean">
                  {formatUsd(latestOcr.actual_total_usd)}
                </strong>
              </div>
            </div>

            <p className="text-xs text-ocean">{latestOcr.reason}</p>
          </div>
        )}
      </Card>

      {/* Continue to Delivery CTA */}
      <Link
        href={`/comprador/ruta/${route.id}/reparto`}
        className={`inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg text-sm font-bold shadow-sm transition-colors ${
          hasApprovedValidation || allChecklistDone
            ? "bg-mint text-ocean hover:bg-mint-hover"
            : "bg-ocean text-white hover:bg-ocean/90"
        }`}
      >
        <Truck className="h-4 w-4" />
        Ir a Reparto y Entregas
      </Link>

      {/* Previous OCR history */}
      {initialValidations.length > 0 && (
        <Card className="space-y-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wide text-secondary">
            Facturas auditadas en esta ruta
          </h3>
          <div className="space-y-2.5">
            {initialValidations.map((val) => (
              <div
                key={val.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-appbg p-3"
              >
                <div className="flex items-center gap-3">
                  {val.signedUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={val.signedUrl}
                      alt="Factura"
                      className="h-12 w-12 rounded-lg border border-slate-200 object-cover"
                    />
                  )}
                  <div className="text-xs">
                    <p className="price font-bold text-ocean">
                      Real: {formatUsd(Number(val.actual_total_usd ?? 0))} · Esp:{" "}
                      {formatUsd(Number(val.expected_total_usd))}
                    </p>
                    <p className="price text-[11px] text-secondary">
                      Variación: {val.variance_pct ?? 0}%
                    </p>
                  </div>
                </div>
                <Badge
                  variant={
                    val.validation_status === "aprobado"
                      ? "success"
                      : val.validation_status === "incidencia"
                      ? "danger"
                      : "warning"
                  }
                >
                  {val.validation_status}
                </Badge>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
