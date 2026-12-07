"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Pause, Play, Trash2 } from "lucide-react";
import {
  deleteB2BClientFollowupAction,
  markB2BClientFollowupDoneAction,
  upsertB2BClientFollowupAction,
} from "@/app/business/panel/actions";
import { BottomSheet } from "@/components/ui/BottomSheet";
import {
  addDaysToIsoDate,
  getCaracasTodayIso,
  type FollowupSuggestion,
} from "@/lib/b2bFollowups";
import {
  B2B_BUSINESS_TYPE_SHORT_LABELS,
  normalizeB2BBusinessType,
  type B2BClient,
  type B2BClientFollowup,
} from "@/types/business";

const QUICK_FREQUENCY_PRESETS = [7, 10, 14, 15, 30] as const;

export interface BusinessFollowupFormTarget {
  mode: "create" | "edit";
  client?: B2BClient | null;
  followup?: B2BClientFollowup | null;
  suggestion?: FollowupSuggestion | null;
}

interface BusinessFollowupFormSheetProps {
  open: boolean;
  target: BusinessFollowupFormTarget | null;
  supplierId: string;
  clients: B2BClient[];
  followups: B2BClientFollowup[];
  onClose: () => void;
  onFollowupsChange: (next: B2BClientFollowup[]) => void;
}

export function BusinessFollowupFormSheet({
  open,
  target,
  supplierId,
  clients,
  followups,
  onClose,
  onFollowupsChange,
}: BusinessFollowupFormSheetProps) {
  const [clientId, setClientId] = useState("");
  const [frequency, setFrequency] = useState("14");
  const [nextDate, setNextDate] = useState(() =>
    addDaysToIsoDate(getCaracasTodayIso(), 14)
  );
  const [productsText, setProductsText] = useState("");
  const [note, setNote] = useState("");
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState<"done" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !target) return;
    setError(null);
    setBusyAction(null);

    const today = getCaracasTodayIso();

    if (target.mode === "edit" && target.client) {
      setClientId(target.client.id);
      if (target.followup) {
        setFrequency(String(target.followup.frequency_days));
        setNextDate(target.followup.next_due_date);
        setProductsText(target.followup.suggested_products.join(", "));
        setNote(target.followup.custom_note ?? "");
        setActive(target.followup.active);
      } else if (target.suggestion) {
        setFrequency(String(target.suggestion.recommendedFrequencyDays));
        setNextDate(target.suggestion.suggestedNextDate);
        setProductsText(
          [
            ...target.suggestion.habitualProducts,
            ...target.suggestion.complementaryProducts,
          ]
            .slice(0, 4)
            .join(", ")
        );
        setNote("");
        setActive(true);
      } else {
        setFrequency("14");
        setNextDate(addDaysToIsoDate(today, 14));
        setProductsText("");
        setNote("");
        setActive(true);
      }
      return;
    }

    // Create mode
    const firstClientId = target.client?.id ?? clients[0]?.id ?? "";
    setClientId(firstClientId);
    setFrequency("14");
    setNextDate(today);
    setProductsText("");
    setNote("");
    setActive(true);
  }, [open, target, clients]);

  if (!target) return null;

  const isEditMode = target.mode === "edit";
  const existingFollowup = target.followup ?? null;
  const isSingle = Number(frequency) === 0;

  const title = isEditMode
    ? existingFollowup
      ? "Editar seguimiento"
      : "Programar seguimiento"
    : "Nuevo seguimiento";

  const subtitle = isEditMode && target.client
    ? `${target.client.business_name} (${
        B2B_BUSINESS_TYPE_SHORT_LABELS[
          normalizeB2BBusinessType(target.client.business_type)
        ]
      })`
    : "Programa un recordatorio único o periódico";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!clientId) {
      setError("Selecciona un comercio primero.");
      return;
    }

    setSaving(true);
    setError(null);

    const parsedProducts = productsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const parsedFrequency =
      frequency.trim() === "" ? 0 : Math.max(0, Number(frequency) || 0);

    const res = await upsertB2BClientFollowupAction({
      supplierId,
      clientId,
      frequencyDays: parsedFrequency,
      nextDueDate: nextDate,
      suggestedProducts: parsedProducts,
      customNote: note,
      source: target?.suggestion ? "smart_suggestion" : "manual",
      active,
    });

    setSaving(false);

    if (!res.ok || !res.followup) {
      setError(res.error || "No se pudo guardar el seguimiento.");
      return;
    }

    const updated = res.followup;
    const exists = followups.some((f) => f.id === updated.id);
    onFollowupsChange(
      exists
        ? followups.map((f) => (f.id === updated.id ? updated : f))
        : [updated, ...followups]
    );
    onClose();
  }

  async function handleMarkDone() {
    if (!existingFollowup) return;
    setBusyAction("done");
    setError(null);

    const res = await markB2BClientFollowupDoneAction({
      supplierId,
      followupId: existingFollowup.id,
    });

    setBusyAction(null);

    if (!res.ok || !res.followup) {
      setError(res.error || "No se pudo marcar como atendido.");
      return;
    }

    const updated = res.followup;
    onFollowupsChange(
      followups.map((f) => (f.id === updated.id ? updated : f))
    );
    onClose();
  }

  async function handleDelete() {
    if (!existingFollowup) return;
    setBusyAction("delete");
    setError(null);

    const res = await deleteB2BClientFollowupAction({
      supplierId,
      followupId: existingFollowup.id,
    });

    setBusyAction(null);

    if (!res.ok) {
      setError(res.error || "No se pudo eliminar el seguimiento.");
      return;
    }

    onFollowupsChange(followups.filter((f) => f.id !== existingFollowup.id));
    onClose();
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={title} subtitle={subtitle}>
      <form onSubmit={handleSubmit} className="space-y-3">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-200">
            {error}
          </div>
        )}

        {!isEditMode && (
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-ocean dark:text-slate-100">
              Comercio
            </label>
            <select
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              required
              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="">Selecciona un comercio...</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.business_name} (
                  {
                    B2B_BUSINESS_TYPE_SHORT_LABELS[
                      normalizeB2BBusinessType(c.business_type)
                    ]
                  }
                  )
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="space-y-1">
          <label className="text-[11px] font-bold text-ocean dark:text-slate-100">
            Periodicidad (días)
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFrequency("0")}
              className={`h-7 rounded-lg px-2.5 text-[11px] transition-colors ${
                isSingle
                  ? "bg-mint font-bold text-ink"
                  : "border border-slate-200 font-medium text-secondary hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              Único
            </button>

            {QUICK_FREQUENCY_PRESETS.map((preset) => {
              const isSelected = Number(frequency) === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setFrequency(String(preset));
                    setNextDate(addDaysToIsoDate(getCaracasTodayIso(), preset));
                  }}
                  className={`h-7 rounded-lg px-2 text-[11px] transition-colors ${
                    isSelected
                      ? "bg-mint font-bold text-ink"
                      : "border border-slate-200 font-medium text-secondary hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  }`}
                >
                  {preset}d
                </button>
              );
            })}

            <input
              type="number"
              min={1}
              max={180}
              placeholder="Días"
              value={isSingle ? "" : frequency}
              onChange={(e) => setFrequency(e.target.value)}
              aria-label="Periodicidad personalizada en días"
              className="h-7 w-16 rounded-lg border border-slate-200 bg-white px-2 text-xs text-ocean placeholder:text-slate-400 focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-ocean dark:text-slate-100">
              Próximo recordatorio
            </label>
            <input
              type="date"
              value={nextDate}
              onChange={(e) => setNextDate(e.target.value)}
              required
              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-ocean dark:text-slate-100">
              Insumos clave (opcional)
            </label>
            <input
              type="text"
              value={productsText}
              onChange={(e) => setProductsText(e.target.value)}
              placeholder="Ej: Queso mozzarella, Caja pizza"
              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-bold text-ocean dark:text-slate-100">
            Nota personal para el mensaje (opcional)
          </label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ej: Preguntar si necesitan bolsas para el fin de semana"
            className="h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>

        {isEditMode && existingFollowup && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-slate-900/50">
            <button
              type="button"
              onClick={() => setActive((prev) => !prev)}
              className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              {active ? (
                <>
                  <Pause className="h-3 w-3 text-amber-600" />
                  <span>Activo (clic para pausar)</span>
                </>
              ) : (
                <>
                  <Play className="h-3 w-3 text-emerald-600" />
                  <span>Pausado (clic para reanudar)</span>
                </>
              )}
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={busyAction !== null || saving}
                onClick={handleMarkDone}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
              >
                <CheckCircle2 className="h-3 w-3" />
                {busyAction === "done"
                  ? "Marcando..."
                  : existingFollowup.frequency_days <= 0
                  ? "Atendido"
                  : `Atendido (+${existingFollowup.frequency_days}d)`}
              </button>

              <button
                type="button"
                disabled={busyAction !== null || saving}
                onClick={handleDelete}
                aria-label="Eliminar seguimiento"
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-rose-200 bg-white px-2 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-800/70 dark:bg-slate-900 dark:text-rose-400"
              >
                <Trash2 className="h-3 w-3" />
                {busyAction === "delete" ? "..." : "Eliminar"}
              </button>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-xl border border-slate-200 px-3.5 text-xs font-semibold text-secondary hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving || busyAction !== null}
            className="h-9 rounded-xl bg-mint px-4 text-xs font-bold text-ink hover:bg-mint-hover disabled:opacity-50"
          >
            {saving ? "Guardando..." : "Guardar seguimiento"}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
