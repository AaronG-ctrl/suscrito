"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  Eye,
  Loader2,
  Sparkles,
  XCircle,
} from "lucide-react";
import {
  approveB2BClientPaymentAction,
  rejectB2BClientPaymentAction,
} from "@/app/business/panel/actions";
import { Badge } from "@/components/ui/Badge";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { formatBs, formatUsd } from "@/lib/pricing";
import {
  B2B_PAYMENT_METHOD_LABELS,
  formatB2BOrderNumber,
  type B2BClient,
  type B2BClientPayment,
} from "@/types/business";
import { formatDateShort, type PanelOrderRow } from "./panelShared";

interface BusinessPendingPaymentsSectionProps {
  supplierId: string;
  pendingPayments: B2BClientPayment[];
  clientsById: Map<string, B2BClient>;
  ordersById: Map<string, PanelOrderRow>;
  canApprove: boolean;
}

export function BusinessPendingPaymentsSection({
  supplierId,
  pendingPayments,
  clientsById,
  ordersById,
  canApprove,
}: BusinessPendingPaymentsSectionProps) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [proofViewer, setProofViewer] = useState<{
    title: string;
    url: string;
    isPdf: boolean;
  } | null>(null);
  const [loadingProofId, setLoadingProofId] = useState<string | null>(null);

  if (pendingPayments.length === 0) return null;

  async function handleViewProof(payment: B2BClientPayment, clientName: string) {
    if (!payment.proof_url) return;
    setError(null);
    setLoadingProofId(payment.id);
    try {
      const res = await fetch(
        `/api/business/payment-proof?path=${encodeURIComponent(payment.proof_url)}`
      );
      const json = (await res.json()) as {
        ok?: boolean;
        signedUrl?: string;
        error?: string;
      };
      if (!res.ok || !json.signedUrl) {
        setError(json.error || "No se pudo abrir el comprobante.");
        setLoadingProofId(null);
        return;
      }
      setProofViewer({
        title: `Comprobante · ${clientName}`,
        url: json.signedUrl,
        isPdf: payment.proof_url.toLowerCase().endsWith(".pdf"),
      });
    } catch {
      setError("Error de conexión al cargar el comprobante.");
    } finally {
      setLoadingProofId(null);
    }
  }

  async function handleApprove(paymentId: string) {
    setError(null);
    setBusyId(paymentId);
    const res = await approveB2BClientPaymentAction({
      supplierId,
      paymentId,
    });
    setBusyId(null);
    if (!res.ok) {
      setError(res.error || "No se pudo aprobar el pago.");
      return;
    }
    router.refresh();
  }

  async function handleReject(paymentId: string) {
    setError(null);
    setBusyId(paymentId);
    const res = await rejectB2BClientPaymentAction({
      supplierId,
      paymentId,
      reason: rejectReason.trim() || undefined,
    });
    setBusyId(null);
    if (!res.ok) {
      setError(res.error || "No se pudo rechazar el pago.");
      return;
    }
    setRejectingId(null);
    setRejectReason("");
    router.refresh();
  }

  return (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-amber-700 dark:text-amber-300">
          <Clock className="h-3.5 w-3.5" />
          Pagos por verificar ({pendingPayments.length})
        </h3>
      </div>

      {error && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300">
          {error}
        </p>
      )}

      <div className="space-y-2.5">
        {pendingPayments.map((payment) => {
          const client = clientsById.get(payment.client_id);
          const clientName = client?.business_name ?? "Comercio";
          const targetOrder = payment.order_id
            ? ordersById.get(payment.order_id)
            : undefined;
          const ai = payment.ai_precheck;
          const isBusy = busyId === payment.id;

          return (
            <Card
              key={payment.id}
              padding="md"
              className="space-y-2.5 border-amber-300/80 bg-amber-50/40 dark:border-amber-800/60 dark:bg-amber-950/20"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-extrabold text-ocean dark:text-slate-100">
                      {clientName}
                    </span>
                    <Badge variant="warning">Por aplicar</Badge>
                  </div>
                  <p className="text-xs text-secondary">
                    {targetOrder
                      ? `Abono a Factura ${formatB2BOrderNumber(
                          targetOrder.order_number
                        )}`
                      : "Abono general (se aplicará por antigüedad FIFO)"}
                  </p>
                  <p className="text-[11px] text-secondary">
                    {B2B_PAYMENT_METHOD_LABELS[payment.payment_method]}
                    {payment.reference ? ` · Ref. ${payment.reference}` : ""}
                    {" · "}
                    {formatDateShort(payment.paid_at)}
                  </p>
                </div>

                <div className="text-right">
                  <p className="price text-base font-extrabold text-ocean dark:text-slate-50">
                    {formatUsd(payment.amount_usd)}
                  </p>
                  {payment.amount_bs && (
                    <p className="price text-[11px] text-secondary">
                      {formatBs(payment.amount_bs)}
                    </p>
                  )}
                </div>
              </div>

              {ai ? (
                <div className="rounded-xl border border-slate-200/80 bg-white/90 px-3 py-2 text-[11px] dark:border-slate-800 dark:bg-slate-900/70">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="flex items-center gap-1 font-bold text-ocean dark:text-slate-100">
                      <Sparkles className="h-3 w-3 text-mint-hover dark:text-mint" />
                      Pre-revisión IA
                    </span>
                    <Badge
                      variant={
                        ai.precheck_status === "aprobado" ? "success" : "warning"
                      }
                    >
                      {ai.precheck_status === "aprobado"
                        ? "Coincide"
                        : "Revisar monto/ref"}
                    </Badge>
                  </div>
                  <p className="mt-1 text-secondary">
                    {ai.summary}
                    {ai.amount_detected_original > 0
                      ? ` · Detectado: ${ai.amount_detected_original.toFixed(
                          2
                        )} ${ai.currency_detected}`
                      : ""}
                    {ai.reference_number ? ` · Ref. ${ai.reference_number}` : ""}
                  </p>
                </div>
              ) : (
                <p className="text-[11px] text-secondary">
                  Verificación manual requerida · Revisa el comprobante antes de aplicar.
                </p>
              )}

              {rejectingId === payment.id ? (
                <div className="space-y-2 rounded-xl border border-rose-200 bg-white p-2.5 dark:border-rose-900/60 dark:bg-slate-900">
                  <input
                    type="text"
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Motivo del rechazo (opcional)"
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-ocean outline-none focus:border-rose-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setRejectingId(null);
                        setRejectReason("");
                      }}
                      disabled={isBusy}
                    >
                      Cancelar
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="danger"
                      onClick={() => handleReject(payment.id)}
                      disabled={isBusy}
                    >
                      {isBusy ? "Rechazando..." : "Confirmar rechazo"}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  {payment.proof_url ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleViewProof(payment, clientName)}
                      disabled={loadingProofId === payment.id}
                    >
                      {loadingProofId === payment.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                      Ver comprobante
                    </Button>
                  ) : (
                    <span className="text-[11px] text-secondary">
                      Sin imagen adjunta
                    </span>
                  )}

                  {canApprove ? (
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setRejectingId(payment.id);
                          setRejectReason("");
                        }}
                        disabled={isBusy}
                      >
                        <XCircle className="h-3.5 w-3.5 text-rose-600" />
                        Rechazar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => handleApprove(payment.id)}
                        disabled={isBusy}
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        Aprobar y aplicar
                      </Button>
                    </div>
                  ) : (
                    <span className="text-[11px] font-medium text-secondary">
                      Solo propietarias pueden aprobar
                    </span>
                  )}
                </div>
              )}
            </Card>
          );
        })}
      </div>

      <BottomSheet
        open={Boolean(proofViewer)}
        onClose={() => setProofViewer(null)}
        title={proofViewer?.title ?? "Comprobante de pago"}
      >
        {proofViewer && (
          <div className="space-y-3">
            {proofViewer.isPdf ? (
              <iframe
                src={proofViewer.url}
                title={proofViewer.title}
                className="h-[60vh] w-full rounded-xl border border-slate-200 dark:border-slate-700"
              />
            ) : (
              <img
                src={proofViewer.url}
                alt={proofViewer.title}
                className="max-h-[65vh] w-full rounded-xl border border-slate-200 object-contain bg-slate-100 dark:border-slate-700 dark:bg-slate-900"
              />
            )}
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => setProofViewer(null)}
            >
              Cerrar
            </Button>
          </div>
        )}
      </BottomSheet>
    </section>
  );
}
