"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  BellRing,
  CalendarClock,
  CheckCircle2,
  Clock,
  DollarSign,
  Edit3,
  MessageCircle,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  deleteB2BClientFollowupAction,
  markB2BClientFollowupDoneAction,
  toggleB2BClientFollowupActiveAction,
  upsertB2BClientFollowupAction,
} from "@/app/business/panel/actions";
import type { PanelOrderRow, PanelProductRow } from "@/components/business/BusinessPanelClient";
import { Badge } from "@/components/ui/Badge";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Card } from "@/components/ui/Card";
import type { B2BRateCurrency } from "@/lib/bcv";
import {
  addDaysToIsoDate,
  buildFollowupSuggestions,
  buildHumanFollowupMessage,
  buildWhatsAppUrl,
  daysSinceIso,
  diffDaysFromToday,
  getCaracasTodayIso,
  PUBLIC_BUSINESS_URL,
  type FollowupSuggestion,
} from "@/lib/b2bFollowups";
import { formatBs, formatUsd, roundMoney, usdToBs } from "@/lib/pricing";
import {
  B2B_BUSINESS_TYPE_SHORT_LABELS,
  normalizeB2BBusinessType,
  type B2BClient,
  type B2BClientFollowup,
  type B2BSupplier,
} from "@/types/business";

const PUBLIC_ACCOUNT_URL = "https://suscrito-omega.vercel.app/business/cuenta";
const QUICK_FREQUENCY_PRESETS = [7, 10, 14, 15, 30] as const;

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
  tasaBcvUsd,
  tasaBcvEur,
  rateMode,
}: BusinessRemindersSheetProps) {
  const [tab, setTab] = useState<ReminderSheetTab>(initialTab);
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

  // Per-followup editable WhatsApp message drafts (keyed by followup.id)
  const [draftMessages, setDraftMessages] = useState<Record<string, string>>({});
  const [expandedDraftId, setExpandedDraftId] = useState<string | null>(null);

  const activeRate = rateMode === "EUR" ? tasaBcvEur : tasaBcvUsd;
  const rateLabel = rateMode === "EUR" ? "BCV €" : "BCV $";

  const clientsById = useMemo(() => {
    const map = new Map<string, B2BClient>();
    for (const c of clients) map.set(c.id, c);
    return map;
  }, [clients]);

  // Sync initialTab / preselectedClientId when sheet opens
  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setFeedback(null);

    if (preselectedClientId) {
      const existing = followups.find((f) => f.client_id === preselectedClientId);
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
    } else {
      setShowForm(false);
    }
  }, [open, initialTab, preselectedClientId, followups]);

  const suggestions = useMemo(
    () =>
      buildFollowupSuggestions({
        supplierName: supplier.name,
        clients,
        orders,
        products,
        existingFollowups: followups,
      }),
    [supplier.name, clients, orders, products, followups]
  );

  const sortedFollowups = useMemo(() => {
    return [...followups].sort((a, b) => {
      if (a.active !== b.active) return a.active ? -1 : 1;
      return a.next_due_date.localeCompare(b.next_due_date);
    });
  }, [followups]);

  const dueFollowupsCount = useMemo(() => {
    const todayIso = getCaracasTodayIso();
    return followups.filter((f) => f.active && f.next_due_date <= todayIso).length;
  }, [followups]);

  const { collectionAlerts, restockAlerts } = useMemo(() => {
    const todayIso = getCaracasTodayIso();
    const activeOrders = orders.filter(
      (o) => o.delivery_status !== "CANCELADO" && o.payment_status !== "ANULADO"
    );

    // 1. Alertas de cobranza agrupadas por comercio
    const debtByClient = new Map<
      string,
      {
        client: B2BClient;
        pendingUsd: number;
        openOrders: PanelOrderRow[];
        isOverdue: boolean;
        maxDaysDelivered: number;
      }
    >();

    for (const o of activeOrders) {
      const bal = Math.max(
        0,
        roundMoney(Number(o.total_usd || 0) - Number(o.paid_usd || 0))
      );
      if (bal <= 0.01) continue;
      const client = clientsById.get(o.client_id);
      if (!client) continue;

      const entry = debtByClient.get(client.id) ?? {
        client,
        pendingUsd: 0,
        openOrders: [],
        isOverdue: false,
        maxDaysDelivered: 0,
      };

      entry.pendingUsd = roundMoney(entry.pendingUsd + bal);
      entry.openOrders.push(o);
      if (o.due_date && o.due_date < todayIso) {
        entry.isOverdue = true;
      }
      if (o.delivered_at) {
        entry.maxDaysDelivered = Math.max(
          entry.maxDaysDelivered,
          daysSinceIso(o.delivered_at)
        );
      }
      debtByClient.set(client.id, entry);
    }

    const collectionAlerts = Array.from(debtByClient.values()).sort((a, b) => {
      if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
      if (a.maxDaysDelivered !== b.maxDaysDelivered) {
        return b.maxDaysDelivered - a.maxDaysDelivered;
      }
      return b.pendingUsd - a.pendingUsd;
    });

    // 2. Alertas de reposición (último pedido >= 10 días)
    const latestOrderByClient = new Map<string, PanelOrderRow>();
    for (const o of activeOrders) {
      const prev = latestOrderByClient.get(o.client_id);
      if (!prev || o.created_at > prev.created_at) {
        latestOrderByClient.set(o.client_id, o);
      }
    }

    const restockAlerts: Array<{
      client: B2BClient;
      lastOrder: PanelOrderRow;
      daysAgo: number;
    }> = [];

    for (const [clientId, lastOrder] of latestOrderByClient.entries()) {
      const client = clientsById.get(clientId);
      if (!client) continue;
      const daysAgo = daysSinceIso(lastOrder.created_at);
      if (daysAgo >= 10) {
        restockAlerts.push({ client, lastOrder, daysAgo });
      }
    }

    restockAlerts.sort((a, b) => b.daysAgo - a.daysAgo);

    return { collectionAlerts, restockAlerts };
  }, [orders, clientsById]);

  function getFollowupDraft(followup: B2BClientFollowup, client: B2BClient): string {
    if (draftMessages[followup.id] !== undefined) {
      return draftMessages[followup.id];
    }
    const lastOrder = orders.find(
      (o) =>
        o.client_id === client.id &&
        o.delivery_status !== "CANCELADO" &&
        o.payment_status !== "ANULADO"
    );
    return buildHumanFollowupMessage({
      supplierName: supplier.name,
      client,
      habitualProducts: followup.suggested_products,
      daysSinceLastOrder: lastOrder ? daysSinceIso(lastOrder.created_at) : undefined,
      customNote: followup.custom_note,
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

    const res = await upsertB2BClientFollowupAction({
      supplierId: supplier.id,
      clientId: formClientId,
      frequencyDays: Number(formFrequency) || 14,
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
    setBusyId(suggestion.client.id);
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
    setDraftMessages((prev) => ({
      ...prev,
      [saved.id]: suggestion.draftMessage,
    }));
    setExpandedDraftId(saved.id);
    setFeedback({
      type: "ok",
      text: `Seguimiento activado para ${suggestion.client.business_name} cada ${suggestion.recommendedFrequencyDays} días.`,
    });
  }

  async function handleMarkDone(followup: B2BClientFollowup) {
    setBusyId(followup.id);
    setFeedback(null);

    const res = await markB2BClientFollowupDoneAction({
      supplierId: supplier.id,
      followupId: followup.id,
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
    setExpandedDraftId(null);
    setFeedback({
      type: "ok",
      text: `Atendido. Próximo seguimiento programado para ${updated.next_due_date}.`,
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
      title="Seguimientos y Recordatorios"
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
            <CalendarClock className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              Seguim. ({dueFollowupsCount > 0 ? dueFollowupsCount : followups.length})
            </span>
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
            <span className="truncate">Cobranza ({collectionAlerts.length})</span>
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
            <span className="truncate">Reposic. ({restockAlerts.length})</span>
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

        {tab === "seguimientos" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] text-secondary">
                Recordatorios periódicos por WhatsApp (envío manual, tono humano).
              </p>
              <button
                type="button"
                onClick={() =>
                  showForm ? setShowForm(false) : openNewFollowupForm()
                }
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-mint px-2.5 text-[11px] font-bold text-ink hover:bg-mint-hover"
              >
                <Plus className="h-3.5 w-3.5" />
                {showForm ? "Cerrar" : "Nuevo"}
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
                        value={formFrequency}
                        onChange={(e) => setFormFrequency(e.target.value)}
                        className="h-7 w-16 rounded-lg border border-slate-200 bg-white px-2 text-xs text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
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

            {/* Seguimientos programados */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-extrabold text-ocean dark:text-slate-100">
                  Seguimientos programados ({sortedFollowups.length})
                </h4>
              </div>

              {sortedFollowups.length === 0 ? (
                <Card padding="md" className="space-y-1 text-center text-xs text-secondary">
                  <CalendarClock className="mx-auto h-5 w-5 text-mint-hover dark:text-mint" />
                  <p>
                    Aún no hay seguimientos periódicos activos. Programa uno arriba o acepta una sugerencia abajo.
                  </p>
                </Card>
              ) : (
                sortedFollowups.map((followup) => {
                  const client = clientsById.get(followup.client_id);
                  if (!client) return null;

                  const daysDiff = diffDaysFromToday(followup.next_due_date);
                  const isDue = followup.active && daysDiff <= 0;
                  const draft = getFollowupDraft(followup, client);
                  const waUrl = buildWhatsAppUrl(client.phone, draft);
                  const isExpanded = expandedDraftId === followup.id || isDue;
                  const isBusy = busyId === followup.id;

                  return (
                    <Card key={followup.id} padding="sm" className="space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate text-xs font-bold text-ocean dark:text-slate-100">
                              {client.business_name}
                            </p>
                            <Badge variant="neutral">
                              Cada {followup.frequency_days}d
                            </Badge>
                            {!followup.active ? (
                              <Badge variant="neutral">Pausado</Badge>
                            ) : daysDiff < 0 ? (
                              <Badge variant="danger">
                                Atrasado {Math.abs(daysDiff)}d
                              </Badge>
                            ) : daysDiff === 0 ? (
                              <Badge variant="warning">Toca hoy</Badge>
                            ) : (
                              <Badge variant="info">En {daysDiff}d</Badge>
                            )}
                          </div>
                          <p className="text-[11px] text-secondary">
                            Próximo: {followup.next_due_date}
                            {followup.last_contacted_at
                              ? ` · Último contacto hace ${daysSinceIso(
                                  followup.last_contacted_at
                                )}d`
                              : ""}
                          </p>
                          {followup.suggested_products.length > 0 && (
                            <p className="truncate text-[11px] text-secondary">
                              Insumos: {followup.suggested_products.join(", ")}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedDraftId(
                                expandedDraftId === followup.id
                                  ? null
                                  : followup.id
                              )
                            }
                            title="Ver / editar mensaje"
                            className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 px-2 text-[11px] font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <MessageCircle className="h-3 w-3" />
                            <span>Mensaje</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditFollowupForm(followup)}
                            title="Editar frecuencia o nota"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-secondary hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            <Edit3 className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleActive(followup)}
                            title={followup.active ? "Pausar" : "Reanudar"}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-secondary hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            {followup.active ? (
                              <Pause className="h-3 w-3" />
                            ) : (
                              <Play className="h-3 w-3" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDeleteFollowup(followup)}
                            title="Eliminar seguimiento"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:border-slate-700 dark:text-rose-400 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="space-y-2 border-t border-slate-200/70 pt-2 dark:border-slate-800">
                          <textarea
                            rows={4}
                            value={draft}
                            onChange={(e) =>
                              setDraftMessages((prev) => ({
                                ...prev,
                                [followup.id]: e.target.value,
                              }))
                            }
                            className="w-full rounded-xl border border-slate-200 bg-white p-2 text-[11px] leading-relaxed text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          />
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {waUrl ? (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex h-8 items-center gap-1 rounded-lg bg-mint px-2.5 text-[11px] font-bold text-ink hover:bg-mint-hover"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                Enviar WhatsApp
                              </a>
                            ) : (
                              <span className="text-[11px] text-secondary">
                                Sin teléfono registrado
                              </span>
                            )}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleMarkDone(followup)}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {isBusy
                                ? "Actualizando..."
                                : `Marcar atendido (+${followup.frequency_days}d)`}
                            </button>
                          </div>
                        </div>
                      )}
                    </Card>
                  );
                })
              )}
            </div>

            {/* Sugerencias inteligentes deterministas ($0) */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
                <h4 className="text-xs font-extrabold text-ocean dark:text-slate-100">
                  Sugerencias según historial y rubro ({suggestions.length})
                </h4>
              </div>

              {suggestions.length === 0 ? (
                <Card padding="md" className="text-center text-xs text-secondary">
                  No hay nuevas sugerencias pendientes: todos los comercios con historial ya tienen seguimiento o acaban de pedir.
                </Card>
              ) : (
                suggestions.map((s) => {
                  const isBusy = busyId === s.client.id;
                  const waUrl = buildWhatsAppUrl(s.client.phone, s.draftMessage);

                  return (
                    <Card key={s.client.id} padding="sm" className="space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate text-xs font-bold text-ocean dark:text-slate-100">
                              {s.client.business_name}
                            </p>
                            <Badge variant="ai">
                              Sugerido c/{s.recommendedFrequencyDays}d
                            </Badge>
                          </div>
                          <p className="text-[11px] text-secondary">{s.reason}</p>
                          {s.habitualProducts.length > 0 && (
                            <p className="truncate text-[11px] text-ocean/80 dark:text-slate-300">
                              Habitual: {s.habitualProducts.join(", ")}
                            </p>
                          )}
                          {s.complementaryProducts.length > 0 && (
                            <p className="truncate text-[11px] text-secondary">
                              Sugerir también: {s.complementaryProducts.join(", ")}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-slate-200/70 pt-2 dark:border-slate-800">
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            Probar WhatsApp
                          </a>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleAcceptSuggestion(s)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg bg-mint px-2.5 text-[11px] font-bold text-ink hover:bg-mint-hover disabled:opacity-50"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          {isBusy
                            ? "Activando..."
                            : `Activar cada ${s.recommendedFrequencyDays}d`}
                        </button>
                      </div>
                    </Card>
                  );
                })
              )}
            </div>
          </div>
        )}

        {tab === "cobranza" && (
          <div className="space-y-2">
            {collectionAlerts.length === 0 ? (
              <Card padding="md" className="text-center text-xs text-secondary">
                No hay comercios con saldos pendientes en este momento.
              </Card>
            ) : (
              collectionAlerts.map((alert) => {
                const pendingBs = usdToBs(alert.pendingUsd, activeRate);
                const ordersLine = alert.openOrders
                  .slice(0, 3)
                  .map((o) => {
                    const bal = roundMoney(
                      Number(o.total_usd) - Number(o.paid_usd)
                    );
                    return `• Pedido #${o.order_number}: ${formatUsd(bal)}`;
                  })
                  .join("\n");

                const msg = [
                  `Hola ${alert.client.business_name}, te saluda ${supplier.name}.`,
                  `Te compartimos el recordatorio de tu saldo pendiente:`,
                  ordersLine,
                  `Total pendiente: ${formatUsd(alert.pendingUsd)} (${formatBs(pendingBs)} a ${rateLabel})`,
                  `Puedes ver el detalle exacto de productos y abonos aquí: ${PUBLIC_ACCOUNT_URL}`,
                ].join("\n");

                const waUrl = buildWhatsAppUrl(alert.client.phone, msg);

                return (
                  <Card
                    key={alert.client.id}
                    padding="sm"
                    className="flex flex-wrap items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-xs font-bold text-ocean dark:text-slate-100">
                          {alert.client.business_name}
                        </p>
                        {alert.isOverdue ? (
                          <Badge variant="danger">Vencido</Badge>
                        ) : alert.maxDaysDelivered >= 5 ? (
                          <Badge variant="warning">
                            {alert.maxDaysDelivered}d entregado
                          </Badge>
                        ) : (
                          <Badge variant="info">
                            {alert.openOrders.length}{" "}
                            {alert.openOrders.length === 1 ? "pedido" : "pedidos"}
                          </Badge>
                        )}
                      </div>
                      <p className="price text-xs font-extrabold text-amber-600 dark:text-amber-400">
                        {formatUsd(alert.pendingUsd)}{" "}
                        <span className="font-normal text-secondary">
                          · {formatBs(pendingBs)}
                        </span>
                      </p>
                    </div>

                    {waUrl ? (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-mint px-2.5 text-[11px] font-bold text-ink hover:bg-mint-hover"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        Cobrar
                      </a>
                    ) : (
                      <span className="text-[11px] text-secondary">Sin telf.</span>
                    )}
                  </Card>
                );
              })
            )}
          </div>
        )}

        {tab === "reposicion" && (
          <div className="space-y-2">
            {restockAlerts.length === 0 ? (
              <Card padding="md" className="space-y-1.5 text-center text-xs text-secondary">
                <BellRing className="mx-auto h-5 w-5 text-mint-hover dark:text-mint" />
                <p>
                  Cuando un comercio tenga 10 días o más sin pedir aparecerá aquí para recordarle reponer en 1 toque.
                </p>
              </Card>
            ) : (
              restockAlerts.map(({ client, lastOrder, daysAgo }) => {
                const topItems = lastOrder.items
                  .slice(0, 3)
                  .map((i) => `${i.qty}× ${i.product_name}`)
                  .join(", ");

                const msg = [
                  `Hola ${client.business_name}, ¿cómo estás? Te escribimos de ${supplier.name}.`,
                  `Hace ${daysAgo} días fue tu último pedido (#${lastOrder.order_number}: ${topItems}).`,
                  `¿Necesitas reponer insumos esta semana? Puedes repetir tu pedido en 1 toque aquí: ${PUBLIC_BUSINESS_URL}`,
                ].join("\n");

                const waUrl = buildWhatsAppUrl(client.phone, msg);

                return (
                  <Card
                    key={client.id}
                    padding="sm"
                    className="flex flex-wrap items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-xs font-bold text-ocean dark:text-slate-100">
                          {client.business_name}
                        </p>
                        <Badge variant="neutral">
                          <Clock className="h-3 w-3" />
                          {daysAgo}d
                        </Badge>
                      </div>
                      <p className="truncate text-[11px] text-secondary">
                        Último: {topItems || `Pedido #${lastOrder.order_number}`}
                      </p>
                    </div>

                    {waUrl ? (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-mint px-2.5 text-[11px] font-bold text-ink hover:bg-mint-hover"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        Recordar
                      </a>
                    ) : (
                      <span className="text-[11px] text-secondary">Sin telf.</span>
                    )}
                  </Card>
                );
              })
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
