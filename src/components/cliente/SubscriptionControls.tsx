"use client";

import React, { useState } from "react";
import { PauseCircle, PlayCircle, SkipForward } from "lucide-react";
import {
  skipNextDeliveryAction,
  toggleSubscriptionPauseAction,
} from "@/app/cliente/actions";
import { Button } from "@/components/ui/Button";
import type { SubscriptionStatus } from "@/types/database";

interface SubscriptionControlsProps {
  subscriptionId: string;
  status: SubscriptionStatus;
  pendingOrderId?: string | null;
}

export function SubscriptionControls({
  subscriptionId,
  status,
  pendingOrderId,
}: SubscriptionControlsProps) {
  const [busy, setBusy] = useState<"pause" | "skip" | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function handleTogglePause() {
    setBusy("pause");
    setFeedback(null);
    const res = await toggleSubscriptionPauseAction(subscriptionId);
    setBusy(null);
    if (!res.ok) {
      setFeedback(res.error || "No se pudo actualizar el estado.");
    } else {
      setFeedback(
        res.newStatus === "pausada"
          ? "Suscripción pausada. No recibirás cobros ni entregas hasta reactivarla."
          : "Suscripción reactivada."
      );
    }
  }

  async function handleSkip() {
    setBusy("skip");
    setFeedback(null);
    const res = await skipNextDeliveryAction(subscriptionId, pendingOrderId);
    setBusy(null);
    if (!res.ok) {
      setFeedback(res.error || "No se pudo saltar la entrega.");
    } else {
      setFeedback("Semana saltada en 1 clic. Reprogramamos tu próxima entrega.");
    }
  }

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy !== null}
          onClick={handleTogglePause}
        >
          {status === "activa" ? (
            <>
              <PauseCircle className="h-4 w-4 text-amber-600" />
              {busy === "pause" ? "Pausando..." : "Pausar plan"}
            </>
          ) : (
            <>
              <PlayCircle className="h-4 w-4 text-emerald-600" />
              {busy === "pause" ? "Activando..." : "Reactivar plan"}
            </>
          )}
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy !== null}
          onClick={handleSkip}
        >
          <SkipForward className="h-4 w-4 text-ocean" />
          {busy === "skip" ? "Saltando..." : "Saltar semana"}
        </Button>
      </div>

      {feedback && (
        <p className="rounded-lg bg-appbg px-3 py-2 text-xs font-medium text-ocean">
          {feedback}
        </p>
      )}
    </div>
  );
}
