"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, XCircle } from "lucide-react";
import { respondToB2BQuoteAction } from "@/app/business/actions";
import { BusinessWhatsappChannelButtons } from "@/components/business/BusinessWhatsappChannels";
import { Button } from "@/components/ui/Button";
import type { B2BWhatsappChannel } from "@/lib/b2bWhatsapp";
import { formatBs, formatUsd } from "@/lib/pricing";

interface BusinessQuoteDecisionActionsProps {
  orderId: string;
  orderNumber: number;
  totalUsd: number;
  totalBs: number | null;
  supplierName: string;
  businessName: string;
  whatsappChannels: B2BWhatsappChannel[];
}

export function BusinessQuoteDecisionActions({
  orderId,
  orderNumber,
  totalUsd,
  totalBs,
  supplierName,
  businessName,
  whatsappChannels,
}: BusinessQuoteDecisionActionsProps) {
  const router = useRouter();
  const [confirmReject, setConfirmReject] = useState(false);
  const [busyDecision, setBusyDecision] = useState<"APPROVE" | "REJECT" | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);
  const [resultState, setResultState] = useState<{
    decision: "APPROVE" | "REJECT";
    deliveryPin?: string;
  } | null>(null);

  async function handleDecision(decision: "APPROVE" | "REJECT") {
    if (busyDecision) return;
    setError(null);
    setBusyDecision(decision);

    const res = await respondToB2BQuoteAction({
      orderId,
      decision,
    });

    setBusyDecision(null);

    if (!res.ok) {
      setError(res.error || "No se pudo procesar tu respuesta.");
      router.refresh();
      return;
    }

    setConfirmReject(false);
    setResultState({
      decision,
      deliveryPin: res.deliveryPin,
    });
    router.refresh();
  }

  const totalBsSuffix = totalBs && totalBs > 0 ? ` (${formatBs(totalBs)})` : "";

  if (resultState?.decision === "APPROVE") {
    const approveMsg = `Hola ${supplierName}, soy ${businessName}. Acabo de APROBAR el Presupuesto #${orderNumber} por ${formatUsd(
      totalUsd
    )}${totalBsSuffix} en Suscrito Negocios.${
      resultState.deliveryPin ? ` PIN de entrega: ${resultState.deliveryPin}.` : ""
    }`;

    return (
      <div className="space-y-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-800 dark:bg-emerald-950/40">
        <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <p className="text-xs font-bold">
            ¡Presupuesto #{orderNumber} aprobado! Tu pedido pasó a preparación.
          </p>
        </div>
        {resultState.deliveryPin && (
          <p className="text-xs text-secondary">
            PIN de entrega:{" "}
            <strong className="price tracking-widest text-ocean dark:text-mint">
              {resultState.deliveryPin}
            </strong>
          </p>
        )}
        {whatsappChannels.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <p className="text-[11px] font-semibold text-secondary">
              Avisar aprobación por WhatsApp a {supplierName}
            </p>
            <BusinessWhatsappChannelButtons
              channels={whatsappChannels}
              message={approveMsg}
            />
          </div>
        )}
      </div>
    );
  }

  if (resultState?.decision === "REJECT") {
    const rejectMsg = `Hola ${supplierName}, soy ${businessName}. No aprobé el Presupuesto #${orderNumber}. Quisiera revisar opciones con ustedes.`;

    return (
      <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900/60">
        <div className="flex items-center gap-2 text-secondary">
          <XCircle className="h-4 w-4 shrink-0 text-red-500" />
          <p className="text-xs font-semibold">
            Presupuesto #{orderNumber} rechazado.
          </p>
        </div>
        {whatsappChannels.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <p className="text-[11px] font-semibold text-secondary">
              ¿Quieres comentar el motivo por WhatsApp?
            </p>
            <BusinessWhatsappChannelButtons
              channels={whatsappChannels}
              message={rejectMsg}
            />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2 border-t border-slate-200/80 pt-3 dark:border-slate-800">
      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-600">
          {error}
        </p>
      )}

      {confirmReject ? (
        <div className="space-y-2 rounded-xl border border-red-200 bg-red-50/70 p-2.5 dark:border-red-900/60 dark:bg-red-950/30">
          <p className="text-xs font-semibold text-red-700 dark:text-red-300">
            ¿Seguro que deseas rechazar el Presupuesto #{orderNumber}?
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busyDecision !== null}
              onClick={() => setConfirmReject(false)}
            >
              Volver
            </Button>
            <button
              type="button"
              disabled={busyDecision !== null}
              onClick={() => handleDecision("REJECT")}
              className="inline-flex h-9 items-center justify-center rounded-xl bg-red-600 px-3.5 text-xs font-bold text-white transition-colors hover:bg-red-700 disabled:opacity-50"
            >
              {busyDecision === "REJECT"
                ? "Rechazando..."
                : "Sí, rechazar presupuesto"}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="primary"
            size="md"
            disabled={busyDecision !== null}
            onClick={() => handleDecision("APPROVE")}
            className="flex-1"
          >
            {busyDecision === "APPROVE"
              ? "Aprobando..."
              : `Aprobar presupuesto · ${formatUsd(totalUsd)}`}
          </Button>
          <button
            type="button"
            disabled={busyDecision !== null}
            onClick={() => setConfirmReject(true)}
            className="inline-flex h-10 items-center justify-center rounded-xl border border-red-200 bg-white px-3.5 text-xs font-bold text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/30"
          >
            Rechazar
          </button>
        </div>
      )}
    </div>
  );
}
