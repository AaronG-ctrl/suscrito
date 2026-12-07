"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  CalendarClock,
  CheckCircle2,
  DollarSign,
  Edit3,
  Inbox,
  MessageCircle,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import {
  deleteB2BClientFollowupAction,
  markB2BClientFollowupDoneAction,
  toggleB2BClientFollowupActiveAction,
  upsertB2BClientFollowupAction,
} from "@/app/business/panel/actions";
import type {
  PanelOrderRow,
  PanelProductRow,
} from "@/components/business/BusinessPanelClient";
import { Badge } from "@/components/ui/Badge";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Card } from "@/components/ui/Card";
import type { B2BRateCurrency } from "@/lib/bcv";
import {
  addDaysToIsoDate,
  buildFollowupOutboxFeed,
  buildHumanFollowupMessage,
  buildHumanInvoiceFollowupMessage,
  buildWhatsAppUrl,
  diffDaysFromToday,
  formatFollowupFrequencyShort,
  getCaracasTodayIso,
  type FollowupSuggestion,
  type OutboxItem,
} from "@/lib/b2bFollowups";
import {
  B2B_BUSINESS_TYPE_SHORT_LABELS,
  normalizeB2BBusinessType,
  type B2BClient,
  type B2BClientFollowup,
  type B2BSupplier,
} from "@/types/business";

const QUICK_FREQUENCY_PRESETS = [7, 10, 14, 15, 30] as const;
const FOLLOWUP_STYLE_STORAGE_KEY = "suscrito_b2b_followup_style_idx";

export type ReminderSheetTab = "seguimientos" | "cobranza" | "reposicion";

interface BusinessRemindersSheetProps {
  open: boolean;
  onClose: () => void;
  supplier: B2BSupplier;
  orders: PanelOrderRow[];
  clients: B2BClient[];
  products: PanelProductRow[];
  followups: B2BClientFollowup[];
  onFollowupsChange: (next: B2BClientFollowup[]) => void;
  initialTab?: ReminderSheetTab;
  preselectedClientId?: string | null;
  openCreateForm?: boolean;
  tasaBcvUsd: number;
  tasaBcvEur: number;
  rateMode: B2BRateCurrency;
}

export function BusinessRemindersSheet({
  open,
  onClose,
  supplier,
  orders,
  clients,
  products,
  followups,
  onFollowupsChange,
  initialTab = "seguimientos",
  preselectedClientId = null,
  openCreateForm = false,
  tasaBcvUsd,
  tasaBcvEur,
  rateMode,
}: BusinessRemindersSheetProps) {
  const [tab, setTab] = useState<ReminderSheetTab>(initialTab);
  const [showScheduleList, setShowScheduleList] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [formClientId, setFormClientId] = useState("");
  const [formFrequency, setFormFrequency] = useState("14");
  const [formNextDate, setFormNextDate] = useState(() =>
    addDaysToIsoDate(getCaracasTodayIso(), 14)
  );
  const [formNote, setFormNote] = useState("");
  const [formProductsText, setFormProductsText] = useState("");
  const [savingForm, setSavingForm] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Global rotating style index (0..4) persisted in localStorage + session-dismissed IDs
  const [styleIndex, setStyleIndex] = useState<number>(0);
  const [attendedOutboxIds, setAttendedOutboxIds] = useState<string[]>([]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(FOLLOWUP_STYLE_STORAGE_KEY);
      if (saved !== null) {
        const parsed = Number.parseInt(saved, 10);
        if (!Number.isNaN(parsed)) {
          setStyleIndex(((parsed % 5) + 5) % 5);
        }
      }
    } catch {
      // Ignore storage errors (e.g. private browsing)
    }
  }, []);

  const activeRate = rateMode === "EUR" ? tasaBcvEur : tasaBcvUsd;
  const rateLabel = rateMode === "EUR" ? "BCV €" : "BCV $";

  const clientsById = useMemo(() => {
    const map = new Map<string, B2BClient>();
    for (const c of clients) map.set(c.id, c);
    return map;
  }, [clients]);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setFeedback(null);

    if (preselectedClientId) {
      const existing = followups.find(
        (f) => f.client_id === preselectedClientId
      );
      setFormClientId(preselectedClientId);
      if (existing) {
        setFormFrequency(String(existing.frequency_days));
        setFormNextDate(existing.next_due_date);
        setFormNote(existing.custom_note ?? "");
        setFormProductsText(existing.suggested_products.join(", "));
      } else {
        const today = getCaracasTodayIso();
        setFormFrequency("14");
        setFormNextDate(addDaysToIsoDate(today, 14));
        setFormNote("");
        setFormProductsText("");
      }
      setShowForm(true);
    } else if (openCreateForm) {
      setFormClientId(clients[0]?.id ?? "");
      setFormFrequency("14");
      setFormNextDate(getCaracasTodayIso());
      setFormNote("");
      setFormProductsText("");
      setShowForm(true);
    } else {
      setShowForm(false);
    }
  }, [open, initialTab, preselectedClientId, openCreateForm, followups, clients]);

  const outboxFeed = useMemo(
    () =>
      buildFollowupOutboxFeed({
        supplierName: supplier.name,
        clients,
        orders,
        products,
        followups,
        activeRate,
        rateLabel,
      }).filter((item) => !attendedOutboxIds.includes(item.id)),
    [
      supplier.name,
      clients,
      orders,
      products,
      followups,
      activeRate,
      rateLabel,
      attendedOutboxIds,
    ]
  );

  const cobranzaItems = useMemo(
    () => outboxFeed.filter((item) => item.kind === "COBRO_FACTURA"),
    [outboxFeed]
  );

  const reposicionItems = useMemo(
    () => outboxFeed.filter((item) => item.kind === "SEGUIMIENTO_PEDIDO"),
    [outboxFeed]
  );

  const visibleItems = useMemo(() => {
    if (tab === "cobranza") return cobranzaItems;
    if (tab === "reposicion") return reposicionItems;
    return outboxFeed;
  }, [tab, outboxFeed, cobranzaItems, reposicionItems]);

  const sortedFollowups = useMemo(() => {
    return [...followups].sort((a, b) => {
      if (a.active !== b.active) return a.active ? -1 : 1;
      return a.next_due_date.localeCompare(b.next_due_date);
    });
  }, [followups]);

  function buildMessageForOutboxItem(
    item: OutboxItem,
    variantIdx: number
  ): string {
    const origin =
      typeof window !== "undefined" && window.location.origin
        ? window.location.origin
        : undefined;
    if (item.kind === "COBRO_FACTURA" && item.invoiceMeta) {
      return buildHumanInvoiceFollowupMessage({
        supplierName: supplier.name,
        client: item.client,
        pendingUsd: item.invoiceMeta.pendingUsd,
        activeRate,
        rateLabel,
        openOrders: item.invoiceMeta.openOrders,
        isOverdue: item.invoiceMeta.isOverdue,
        maxDaysDelivered: item.invoiceMeta.maxDaysDelivered,
        variantIndex: variantIdx,
        origin,
      });
    }

    return buildHumanFollowupMessage({
      supplierName: supplier.name,
      client: item.client,
      habitualProducts: item.orderMeta?.habitualProducts,
      daysSinceLastOrder: item.orderMeta?.daysSinceLastOrder,
      customNote: item.orderMeta?.customNote,
      variantIndex: variantIdx,
      origin,
    });
  }

  function advanceStyleIndex() {
    setStyleIndex((prev) => {
      const next = (prev + 1) % 5;
      try {
        window.localStorage.setItem(FOLLOWUP_STYLE_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  function openNewFollowupForm(clientId = "") {
    const today = getCaracasTodayIso();
    setFormClientId(clientId);
    setFormFrequency("14");
    setFormNextDate(addDaysToIsoDate(today, 14));
    setFormNote("");
    setFormProductsText("");
    setShowForm(true);
    setFeedback(null);
  }

  function openEditFollowupForm(followup: B2BClientFollowup) {
    setFormClientId(followup.client_id);
    setFormFrequency(String(followup.frequency_days));
    setFormNextDate(followup.next_due_date);
    setFormNote(followup.custom_note ?? "");
    setFormProductsText(followup.suggested_products.join(", "));
    setShowForm(true);
    setFeedback(null);
  }

  async function handleSaveFollowup(e: React.FormEvent) {
    e.preventDefault();
    if (!formClientId) {
      setFeedback({ type: "err", text: "Selecciona un comercio primero." });
      return;
    }

    setSavingForm(true);
    setFeedback(null);
    const parsedProducts = formProductsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const parsedFrequency =
      formFrequency.trim() === "" ? 0 : Math.max(0, Number(formFrequency) || 0);

    const res = await upsertB2BClientFollowupAction({
      supplierId: supplier.id,
      clientId: formClientId,
      frequencyDays: parsedFrequency,
      nextDueDate: formNextDate,
      suggestedProducts: parsedProducts,
      customNote: formNote,
      source: "manual",
      active: true,
    });

    setSavingForm(false);

    if (!res.ok || !res.followup) {
      setFeedback({
        type: "err",
        text: res.error || "No se pudo guardar el seguimiento.",
      });
      return;
    }

    const updated = res.followup;
    const exists = followups.some((f) => f.id === updated.id);
    onFollowupsChange(
      exists
        ? followups.map((f) => (f.id === updated.id ? updated : f))
        : [updated, ...followups]
    );
    setShowForm(false);
    setFeedback({
      type: "ok",
      text: "Seguimiento periódico guardado.",
    });
  }

  async function handleAcceptSuggestion(suggestion: FollowupSuggestion) {
    setBusyId(`sug:${suggestion.client.id}`);
    setFeedback(null);

    const combinedProducts = [
      ...suggestion.habitualProducts,
      ...suggestion.complementaryProducts,
    ].slice(0, 4);

    const res = await upsertB2BClientFollowupAction({
      supplierId: supplier.id,
      clientId: suggestion.client.id,
      frequencyDays: suggestion.recommendedFrequencyDays,
      nextDueDate: suggestion.suggestedNextDate,
      suggestedProducts: combinedProducts,
      source: "smart_suggestion",
      active: true,
    });

    setBusyId(null);

    if (!res.ok || !res.followup) {
      setFeedback({
        type: "err",
        text: res.error || "No se pudo programar la sugerencia.",
      });
      return;
    }

    const saved = res.followup;
    const exists = followups.some((f) => f.id === saved.id);
    onFollowupsChange(
      exists
        ? followups.map((f) => (f.id === saved.id ? saved : f))
        : [saved, ...followups]
    );
    setFeedback({
      type: "ok",
      text: `Seguimiento periódico activado para ${suggestion.client.business_name} cada ${suggestion.recommendedFrequencyDays} días.`,
    });
  }

  async function handleMarkOutboxDone(item: OutboxItem) {
    if (item.followup) {
      setBusyId(item.id);
      setFeedback(null);
      const res = await markB2BClientFollowupDoneAction({
        supplierId: supplier.id,
        followupId: item.followup.id,
      });
      setBusyId(null);

      if (!res.ok || !res.followup) {
        setFeedback({
          type: "err",
          text: res.error || "No se pudo reprogramar el seguimiento.",
        });
        return;
      }

      const updated = res.followup;
      onFollowupsChange(
        followups.map((f) => (f.id === updated.id ? updated : f))
      );
      setFeedback({
        type: "ok",
        text: `Atendido. Próximo seguimiento para ${item.client.business_name} el ${updated.next_due_date}.`,
      });
      return;
    }

    setAttendedOutboxIds((prev) => [...prev, item.id]);
    setFeedback({
      type: "ok",
      text: `${item.client.business_name} marcado como atendido en la bandeja de hoy.`,
    });
  }

  async function handleToggleActive(followup: B2BClientFollowup) {
    setBusyId(followup.id);
    const res = await toggleB2BClientFollowupActiveAction({
      supplierId: supplier.id,
      followupId: followup.id,
      active: !followup.active,
    });
    setBusyId(null);

    if (!res.ok || !res.followup) {
      setFeedback({
        type: "err",
        text: res.error || "No se pudo actualizar el estado.",
      });
      return;
    }

    const updated = res.followup;
    onFollowupsChange(
      followups.map((f) => (f.id === updated.id ? updated : f))
    );
  }

  async function handleDeleteFollowup(followup: B2BClientFollowup) {
    setBusyId(followup.id);
    const res = await deleteB2BClientFollowupAction({
      supplierId: supplier.id,
      followupId: followup.id,
    });
    setBusyId(null);

    if (!res.ok) {
      setFeedback({
        type: "err",
        text: res.error || "No se pudo eliminar el seguimiento.",
      });
      return;
    }

    onFollowupsChange(followups.filter((f) => f.id !== followup.id));
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Bandeja de Seguimientos"
      subtitle={`${supplier.name} · ${rateLabel} Bs. ${activeRate.toFixed(2)}`}
    >
      <div className="max-h-[76dvh] space-y-3 overflow-y-auto pr-0.5">
        <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200/90 bg-slate-100/90 p-0.5 dark:border-slate-700 dark:bg-slate-800/90">
          <button
            type="button"
            onClick={() => setTab("seguimientos")}
            className={`flex h-8 items-center justify-center gap-1 rounded-lg px-1.5 text-[11px] transition-colors ${
              tab === "seguimientos"
                ? "bg-mint font-bold text-ink shadow-sm"
                : "font-medium text-secondary dark:text-slate-300"
            }`}
          >
            <Inbox className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Bandeja ({outboxFeed.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("cobranza")}
            className={`flex h-8 items-center justify-center gap-1 rounded-lg px-1.5 text-[11px] transition-colors ${
              tab === "cobranza"
                ? "bg-mint font-bold text-ink shadow-sm"
                : "font-medium text-secondary dark:text-slate-300"
            }`}
          >
            <DollarSign className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              Cobranza ({cobranzaItems.length})
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab("reposicion")}
            className={`flex h-8 items-center justify-center gap-1 rounded-lg px-1.5 text-[11px] transition-colors ${
              tab === "reposicion"
                ? "bg-mint font-bold text-ink shadow-sm"
                : "font-medium text-secondary dark:text-slate-300"
            }`}
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              Reposición ({reposicionItems.length})
            </span>
          </button>
        </div>

        {feedback && (
          <div
            className={`rounded-xl border px-3 py-2 text-xs font-medium ${
              feedback.type === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200"
                : "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-200"
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div className="space-y-3">
          {/* Acciones rápidas de programación */}
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setShowScheduleList((v) => !v)}
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 px-2 text-[11px] font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <CalendarClock className="h-3 w-3 text-mint-hover dark:text-mint" />
              <span>Programados ({followups.length})</span>
            </button>
            <button
              type="button"
              onClick={() =>
                showForm ? setShowForm(false) : openNewFollowupForm()
              }
              className="inline-flex h-7 items-center gap-1 rounded-lg bg-mint px-2 text-[11px] font-bold text-ink hover:bg-mint-hover"
            >
              <Plus className="h-3 w-3" />
              <span>{showForm ? "Cerrar" : "Nuevo"}</span>
            </button>
          </div>

            {showForm && (
              <Card padding="sm" className="space-y-2.5 border-mint/50">
                <form onSubmit={handleSaveFollowup} className="space-y-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-ocean dark:text-slate-100">
                      Comercio
                    </label>
                    <select
                      value={formClientId}
                      onChange={(e) => setFormClientId(e.target.value)}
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

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-ocean dark:text-slate-100">
                      Periodicidad (días)
                    </label>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setFormFrequency("0")}
                        className={`h-7 rounded-lg px-2 text-[11px] transition-colors ${
                          Number(formFrequency) === 0
                            ? "bg-mint font-bold text-ink"
                            : "border border-slate-200 font-medium text-secondary hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        }`}
                      >
                        Único
                      </button>
                      {QUICK_FREQUENCY_PRESETS.map((preset) => {
                        const active = Number(formFrequency) === preset;
                        return (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => {
                              setFormFrequency(String(preset));
                              setFormNextDate(
                                addDaysToIsoDate(getCaracasTodayIso(), preset)
                              );
                            }}
                            className={`h-7 rounded-lg px-2 text-[11px] transition-colors ${
                              active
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
                        value={Number(formFrequency) === 0 ? "" : formFrequency}
                        onChange={(e) => setFormFrequency(e.target.value)}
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
                        value={formNextDate}
                        onChange={(e) => setFormNextDate(e.target.value)}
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
                        value={formProductsText}
                        onChange={(e) => setFormProductsText(e.target.value)}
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
                      value={formNote}
                      onChange={(e) => setFormNote(e.target.value)}
                      placeholder="Ej: Preguntar si necesitan bolsas para el fin de semana"
                      className="h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowForm(false)}
                      className="h-8 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-secondary hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={savingForm}
                      className="h-8 rounded-lg bg-mint px-3 text-xs font-bold text-ink hover:bg-mint-hover disabled:opacity-50"
                    >
                      {savingForm ? "Guardando..." : "Guardar seguimiento"}
                    </button>
                  </div>
                </form>
              </Card>
            )}

            {/* Lista desplegable de seguimientos periódicos programados */}
            {showScheduleList && (
              <div className="space-y-1.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-slate-900/60">
                <p className="text-[11px] font-extrabold text-ocean dark:text-slate-100">
                  Seguimientos periódicos configurados ({sortedFollowups.length})
                </p>
                {sortedFollowups.length === 0 ? (
                  <p className="text-[11px] text-secondary">
                    No hay seguimientos periódicos guardados aún.
                  </p>
                ) : (
                  sortedFollowups.map((f) => {
                    const client = clientsById.get(f.client_id);
                    if (!client) return null;
                    const diff = diffDaysFromToday(f.next_due_date);
                    const isBusy = busyId === f.id;
                    return (
                      <div
                        key={f.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-xs font-bold text-ocean dark:text-slate-100">
                              {client.business_name}
                            </span>
                            <Badge variant="neutral">
                              {formatFollowupFrequencyShort(f.frequency_days)}
                            </Badge>
                            {!f.active ? (
                              <Badge variant="neutral">Pausado</Badge>
                            ) : diff <= 0 ? (
                              <Badge variant="warning">Toca hoy</Badge>
                            ) : (
                              <Badge variant="info">En {diff}d</Badge>
                            )}
                          </div>
                          <p className="text-[10px] text-secondary">
                            Próximo: {f.next_due_date}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditFollowupForm(f)}
                            title="Editar"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-secondary hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                          >
                            <Edit3 className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleActive(f)}
                            title={f.active ? "Pausar" : "Reanudar"}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-secondary hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                          >
                            {f.active ? (
                              <Pause className="h-3 w-3" />
                            ) : (
                              <Play className="h-3 w-3" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDeleteFollowup(f)}
                            title="Eliminar"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50 dark:border-slate-700 dark:text-rose-400"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* Feed tipo Bandeja de Salida */}
            {visibleItems.length === 0 ? (
              <Card
                padding="md"
                className="space-y-1.5 text-center text-xs text-secondary"
              >
                <Inbox className="mx-auto h-5 w-5 text-mint-hover dark:text-mint" />
                <p>
                  Tu bandeja de salida está al día. No hay seguimientos pendientes en esta vista.
                </p>
              </Card>
            ) : (
              <div className="space-y-2.5">
                {visibleItems.map((item) => {
                  const message = buildMessageForOutboxItem(item, styleIndex);
                  const waUrl = buildWhatsAppUrl(item.client.phone, message);
                  const isBusy =
                    busyId === item.id ||
                    busyId === `sug:${item.client.id}`;

                  return (
                    <Card key={item.id} padding="sm" className="space-y-2.5">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-xs font-extrabold text-ocean dark:text-slate-100">
                            {item.client.business_name}
                          </p>
                          <Badge
                            variant={
                              item.kind === "COBRO_FACTURA"
                                ? "warning"
                                : "info"
                            }
                          >
                            {item.kind === "COBRO_FACTURA"
                              ? "Cobranza"
                              : "Reposición"}
                          </Badge>
                          <Badge variant={item.urgencyVariant}>
                            {item.urgencyLabel}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-secondary">
                          {item.subtitle}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-slate-200/70 pt-2 dark:border-slate-800">
                        {item.suggestion && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleAcceptSuggestion(item.suggestion!)
                            }
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-ocean hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <CalendarClock className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
                            Programar c/{item.suggestion.recommendedFrequencyDays}d
                          </button>
                        )}

                        {waUrl ? (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noreferrer"
                            onClick={advanceStyleIndex}
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-mint px-2.5 text-[11px] font-bold text-ink hover:bg-mint-hover"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            Ir a WhatsApp
                          </a>
                        ) : (
                          <span className="text-[11px] text-secondary">
                            Sin teléfono
                          </span>
                        )}

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleMarkOutboxDone(item)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {item.followup
                            ? item.followup.frequency_days <= 0
                              ? "Atendido"
                              : `Atendido (+${item.followup.frequency_days}d)`
                            : "Atendido"}
                        </button>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
      </div>
    </BottomSheet>
  );
}
