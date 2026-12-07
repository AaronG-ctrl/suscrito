"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  Check,
  ChevronRight,
  Copy,
  CreditCard,
  Link2,
  MapPin,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import {
  createB2BClientAction,
  regenerateB2BClientMagicTokenAction,
  updateB2BClientProfileAction,
} from "@/app/business/panel/actions";
import type { B2BPinTarget } from "@/components/business/BusinessGpsDispatch";
import { BusinessRateSelector } from "@/components/business/BusinessRateSelector";
import { Badge } from "@/components/ui/Badge";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { formatFollowupFrequencyShort } from "@/lib/b2bFollowups";
import {
  B2B_RATE_OPTIONS,
  getB2BRateMeta,
  normalizeB2BRateType,
  type B2BRateSnapshot,
  type B2BRateType,
} from "@/lib/b2bRates";
import { stripGpsFromAddress } from "@/lib/geo";
import { formatUsd } from "@/lib/pricing";
import {
  B2B_BUSINESS_TYPE_OPTIONS,
  B2B_BUSINESS_TYPE_SHORT_LABELS,
  normalizeB2BBusinessType,
  type B2BBusinessType,
  type B2BClient,
  type B2BClientFollowup,
  type B2BSupplier,
} from "@/types/business";
import {
  buildBusinessMagicAccessUrl,
  buildBusinessRegisterUrl,
  buildGeneralRegisterWhatsappUrl,
  buildInviteWhatsappUrl,
  normalizeText,
  type PanelOrderRow,
} from "./panelShared";
import { BusinessClientDetailView } from "./BusinessClientDetailView";
import { BusinessClientPaymentSheet } from "./BusinessClientPaymentSheet";

interface BusinessClientsTabProps {
  supplier: B2BSupplier;
  clients: B2BClient[];
  orders: PanelOrderRow[];
  clientBalances: Map<string, number>;
  followupsByClientId: Map<string, B2BClientFollowup>;
  rateSnapshot: B2BRateSnapshot;
  appOrigin: string;
  gpsStartingId: string | null;
  onOpenReminders: (clientId: string) => void;
  onOpenPin: (target: B2BPinTarget) => void;
  onOpenCreateOrder: (clientId: string, lockClient?: boolean) => void;
  onOpenQuote: (order: PanelOrderRow) => void;
  onStartGps: (order: PanelOrderRow) => void;
}

export function BusinessClientsTab({
  supplier,
  clients,
  orders,
  clientBalances,
  followupsByClientId,
  rateSnapshot,
  appOrigin,
  gpsStartingId,
  onOpenReminders,
  onOpenPin,
  onOpenCreateOrder,
  onOpenQuote,
  onStartGps,
}: BusinessClientsTabProps) {
  const router = useRouter();
  const [clientQuery, setClientQuery] = useState("");
  const [clientOnlyDebt, setClientOnlyDebt] = useState(false);

  const [newClientOpen, setNewClientOpen] = useState(false);
  const [cName, setCName] = useState("");
  const [cBusinessType, setCBusinessType] = useState<B2BBusinessType>("general");
  const [cRateType, setCRateType] = useState<B2BRateType>("USD");
  const [cCustomRate, setCCustomRate] = useState("");
  const [cContact, setCContact] = useState("");
  const [cPhone, setCPhone] = useState("");
  const [cRif, setCRif] = useState("");
  const [cAddress, setCAddress] = useState("");
  const [cZone, setCZone] = useState("");
  const [cRequiresIva, setCRequiresIva] = useState(false);
  const [cTermsDays, setCTermsDays] = useState("14");
  const [clientBusy, setClientBusy] = useState(false);
  const [clientError, setClientError] = useState<string | null>(null);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [paymentSheet, setPaymentSheet] = useState<{
    clientId: string;
    orderId?: string | null;
  } | null>(null);

  const [configClientId, setConfigClientId] = useState<string | null>(null);
  const [configName, setConfigName] = useState("");
  const [configContact, setConfigContact] = useState("");
  const [configPhone, setConfigPhone] = useState("");
  const [configAddress, setConfigAddress] = useState("");
  const [configType, setConfigType] = useState<B2BBusinessType>("general");
  const [configRateType, setConfigRateType] = useState<B2BRateType>("USD");
  const [configCustomRate, setConfigCustomRate] = useState("");
  const [configSaving, setConfigSaving] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [regeneratingTokenId, setRegeneratingTokenId] = useState<string | null>(
    null
  );
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  async function handleCopyRegisterLink(key: string, url: string) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const ta = document.createElement("textarea");
        ta.value = url;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopiedKey(key);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Ignore clipboard failures silently
    }
  }

  const generalRegisterUrl = buildBusinessRegisterUrl(appOrigin);
  const generalShareWaUrl = buildGeneralRegisterWhatsappUrl(
    generalRegisterUrl,
    supplier.name
  );

  const debtClientsCount = useMemo(() => {
    let count = 0;
    for (const c of clients) {
      if ((clientBalances.get(c.id) ?? 0) > 0) count++;
    }
    return count;
  }, [clients, clientBalances]);

  const filteredClients = useMemo(() => {
    const q = normalizeText(clientQuery);
    return clients.filter((c) => {
      if (clientOnlyDebt && (clientBalances.get(c.id) ?? 0) <= 0) {
        return false;
      }
      if (!q) return true;
      const hay = normalizeText(
        `${c.business_name} ${c.contact_name ?? ""} ${c.phone ?? ""} ${c.zone ?? ""} ${stripGpsFromAddress(c.address ?? "")}`
      );
      return hay.includes(q);
    });
  }, [clients, clientQuery, clientOnlyDebt, clientBalances]);

  const configClient = useMemo(
    () => clients.find((c) => c.id === configClientId) ?? null,
    [clients, configClientId]
  );

  async function handleCreateClient(e: React.FormEvent) {
    e.preventDefault();
    if (clientBusy) return;
    setClientError(null);
    setClientBusy(true);

    const parsedCustom = Number(cCustomRate);
    const res = await createB2BClientAction({
      supplierId: supplier.id,
      businessName: cName,
      contactName: cContact,
      phone: cPhone,
      rif: cRif,
      address: cAddress,
      zone: cZone,
      businessType: cBusinessType,
      preferredRateType: cRateType,
      customRateBs:
        cRateType === "CUSTOM" && Number.isFinite(parsedCustom) && parsedCustom > 0
          ? parsedCustom
          : null,
      defaultRequiresIva: cRequiresIva,
      paymentTermsDays: Number(cTermsDays || 7),
    });

    setClientBusy(false);
    if (!res.ok) {
      setClientError(res.error || "No se pudo crear el comercio.");
      return;
    }

    setNewClientOpen(false);
    setCName("");
    setCBusinessType("general");
    setCRateType("USD");
    setCCustomRate("");
    setCContact("");
    setCPhone("");
    setCRif("");
    setCAddress("");
    setCZone("");
    router.refresh();
  }

  function openClientConfig(client: B2BClient) {
    setConfigClientId(client.id);
    setConfigName(client.business_name);
    setConfigContact(client.contact_name ?? "");
    setConfigPhone(client.phone ?? "");
    setConfigAddress(stripGpsFromAddress(client.address));
    setConfigType(normalizeB2BBusinessType(client.business_type));
    setConfigRateType(normalizeB2BRateType(client.preferred_rate_type));
    setConfigCustomRate(
      client.custom_rate_bs ? String(client.custom_rate_bs) : ""
    );
    setConfigError(null);
  }

  async function handleSaveClientConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!configClient || configSaving) return;

    setConfigError(null);
    const parsedCustom = Number(configCustomRate);
    if (
      configRateType === "CUSTOM" &&
      (!Number.isFinite(parsedCustom) || parsedCustom <= 0)
    ) {
      setConfigError("Ingresa una tasa personalizada válida mayor a 0.");
      return;
    }

    const cleanAddress = configAddress.trim();
    const existingGpsTag =
      configClient.address?.match(/\s*\[GPS:[^\]]+\]/)?.[0] ?? "";
    const finalAddress = cleanAddress
      ? `${cleanAddress}${existingGpsTag}`
      : existingGpsTag
      ? existingGpsTag.trim()
      : null;

    setConfigSaving(true);
    const res = await updateB2BClientProfileAction({
      supplierId: supplier.id,
      clientId: configClient.id,
      businessName: configName,
      contactName: configContact,
      phone: configPhone,
      address: finalAddress,
      businessType: configType,
      preferredRateType: configRateType,
      customRateBs: configRateType === "CUSTOM" ? parsedCustom : null,
    });
    setConfigSaving(false);

    if (!res.ok) {
      setConfigError(res.error || "No se pudieron guardar los cambios.");
      return;
    }

    setConfigClientId(null);
    router.refresh();
  }

  const selectedClient = useMemo(
    () =>
      selectedClientId
        ? clients.find((c) => c.id === selectedClientId) ?? null
        : null,
    [clients, selectedClientId]
  );

  const ordersByClientId = useMemo(() => {
    const map = new Map<string, PanelOrderRow[]>();
    for (const o of orders) {
      const list = map.get(o.client_id) ?? [];
      list.push(o);
      map.set(o.client_id, list);
    }
    return map;
  }, [orders]);

  const paymentTargetClient = useMemo(
    () =>
      paymentSheet
        ? clients.find((c) => c.id === paymentSheet.clientId) ?? null
        : null,
    [clients, paymentSheet]
  );

  return (
    <>
      {selectedClient ? (
        <BusinessClientDetailView
          supplier={supplier}
          client={selectedClient}
          clientOrders={ordersByClientId.get(selectedClient.id) ?? []}
          pendingUsd={clientBalances.get(selectedClient.id) ?? 0}
          followup={followupsByClientId.get(selectedClient.id)}
          appOrigin={appOrigin}
          gpsStartingId={gpsStartingId}
          onBack={() => setSelectedClientId(null)}
          onOpenPayment={(orderId) =>
            setPaymentSheet({ clientId: selectedClient.id, orderId: orderId ?? null })
          }
          onOpenCreateOrder={() => onOpenCreateOrder(selectedClient.id, true)}
          onOpenConfig={() => openClientConfig(selectedClient)}
          onOpenReminders={() => onOpenReminders(selectedClient.id)}
          onOpenQuote={onOpenQuote}
          onStartGps={onStartGps}
        />
      ) : (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[190px] flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-secondary"
            />
            <input
              type="search"
              value={clientQuery}
              onChange={(e) => setClientQuery(e.target.value)}
              placeholder="Buscar comercio, contacto o WhatsApp..."
              aria-label="Buscar comercio"
              className="h-9 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-8 text-xs text-ocean placeholder:text-slate-400 focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
            {clientQuery && (
              <button
                type="button"
                onClick={() => setClientQuery("")}
                aria-label="Limpiar búsqueda de comercios"
                className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-secondary hover:bg-slate-100 hover:text-ocean dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              aria-pressed={clientOnlyDebt}
              onClick={() => setClientOnlyDebt((prev) => !prev)}
              className={`touch-manipulation inline-flex h-9 items-center gap-1 rounded-full border px-3 text-xs transition-colors ${
                clientOnlyDebt
                  ? "border-mint bg-mint font-bold text-ink"
                  : "border-slate-200 bg-white font-medium text-secondary hover:border-slate-300 hover:text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              <span>Con saldo</span>
              {debtClientsCount > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                    clientOnlyDebt
                      ? "bg-ink/10 text-ink"
                      : "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
                  }`}
                >
                  {debtClientsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                handleCopyRegisterLink("general", generalRegisterUrl)
              }
              title="Copiar enlace de registro"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              {copiedKey === "general" ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="hidden sm:inline">Link copiado</span>
                </>
              ) : (
                <>
                  <Link2 className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
                  <span className="hidden sm:inline">Copiar link</span>
                </>
              )}
            </button>

            <a
              href={generalShareWaUrl}
              target="_blank"
              rel="noreferrer"
              title="Compartir link de registro por WhatsApp"
              aria-label="Compartir link de registro por WhatsApp"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-ocean hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <MessageCircle className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
            </a>

            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setClientError(null);
                setNewClientOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              Nuevo comercio
            </Button>
          </div>
        </div>

        {clients.length === 0 ? (
          <Card padding="md" className="text-center text-sm text-secondary">
            Aún no hay comercios registrados. Crea el primero con el botón{" "}
            <strong>Nuevo comercio</strong>.
          </Card>
        ) : filteredClients.length === 0 ? (
          <Card padding="md" className="space-y-2.5 text-center text-sm text-secondary">
            <p>No hay comercios que coincidan con los filtros actuales.</p>
            <button
              type="button"
              onClick={() => {
                setClientQuery("");
                setClientOnlyDebt(false);
              }}
              className="inline-flex h-8 items-center justify-center rounded-lg border border-slate-200 px-3 text-xs font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              Limpiar filtros
            </button>
          </Card>
        ) : (
          <div className="space-y-2.5">
            {filteredClients.map((client) => {
              const pending = clientBalances.get(client.id) ?? 0;
              const hasAccount = Boolean(client.user_id);
              const clientAccessUrl = client.access_token
                ? buildBusinessMagicAccessUrl(appOrigin, client.access_token)
                : buildBusinessRegisterUrl(appOrigin, client);
              const inviteWaUrl = !hasAccount
                ? buildInviteWhatsappUrl(client, clientAccessUrl, supplier.name)
                : null;
              const businessType = normalizeB2BBusinessType(client.business_type);
              const rateType = normalizeB2BRateType(client.preferred_rate_type);
              const rateMeta = getB2BRateMeta(rateType);
              const rateLabel =
                rateType === "CUSTOM" && client.custom_rate_bs
                  ? `${rateMeta.shortLabel} (${Number(client.custom_rate_bs).toFixed(2)} Bs)`
                  : rateMeta.shortLabel;
              const activeFollowup = followupsByClientId.get(client.id);

              return (
                <Card
                  key={client.id}
                  padding="sm"
                  className="space-y-2.5 transition-colors hover:border-mint/60 hover:bg-slate-50/70 dark:hover:border-mint/50 dark:hover:bg-slate-800/40"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedClientId(client.id)}
                    className="group flex w-full items-start justify-between gap-3 text-left"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-sm font-bold text-ocean dark:text-slate-100">
                          {client.business_name}
                        </h3>
                        {hasAccount ? (
                          <Badge variant="success">Cuenta activa</Badge>
                        ) : (
                          <Badge variant="neutral">Sin cuenta</Badge>
                        )}
                        {client.default_requires_iva && (
                          <Badge variant="info">Pide IVA</Badge>
                        )}
                      </div>
                      <p className="text-xs text-secondary">
                        {client.contact_name ? `${client.contact_name} · ` : ""}
                        {client.phone ?? "Sin teléfono"}
                      </p>
                      {client.address && (
                        <p className="truncate text-[11px] text-secondary">
                          {stripGpsFromAddress(client.address)}
                        </p>
                      )}
                      <p className="text-[11px] text-secondary">
                        {B2B_BUSINESS_TYPE_SHORT_LABELS[businessType]} · Tasa:{" "}
                        {rateLabel}
                        {activeFollowup?.active
                          ? ` · Seguimiento ${formatFollowupFrequencyShort(activeFollowup.frequency_days)}`
                          : ""}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <div className="text-right">
                        <p className="text-[10px] text-secondary">Saldo pendiente</p>
                        <p
                          className={`price text-sm font-extrabold ${
                            pending > 0
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-emerald-600"
                          }`}
                        >
                          {formatUsd(pending)}
                        </p>
                      </div>
                      <ChevronRight className="h-4 w-4 text-secondary transition-transform group-hover:translate-x-0.5 group-hover:text-ocean dark:group-hover:text-slate-100" />
                    </div>
                  </button>

                  <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-slate-200/70 pt-2 dark:border-slate-800">
                    {!hasAccount && inviteWaUrl ? (
                      <a
                        href={inviteWaUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-mint px-2.5 text-xs font-bold text-ink hover:bg-mint-hover"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        Invitar
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onOpenReminders(client.id)}
                        title="Configurar seguimiento periódico por WhatsApp"
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
                      >
                        <CalendarClock className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
                        <span>
                          {activeFollowup?.active
                            ? formatFollowupFrequencyShort(activeFollowup.frequency_days)
                            : "Seguimiento"}
                        </span>
                      </button>
                    )}

                    {pending > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setPaymentSheet({ clientId: client.id, orderId: null })
                        }
                        title="Registrar abono por antigüedad o factura"
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-500/40 px-2.5 text-xs font-semibold text-amber-700 hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-950/30"
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        <span>Abono</span>
                      </button>
                    )}

                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8"
                      onClick={() => onOpenCreateOrder(client.id, true)}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Pedido
                    </Button>

                    <button
                      type="button"
                      onClick={() => openClientConfig(client)}
                      title="Configurar comercio"
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
                      <span>Ajustes</span>
                    </button>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>
      )}

      <BusinessClientPaymentSheet
        open={Boolean(paymentTargetClient)}
        supplierId={supplier.id}
        client={paymentTargetClient}
        clientOrders={
          paymentTargetClient
            ? ordersByClientId.get(paymentTargetClient.id) ?? []
            : []
        }
        initialOrderId={paymentSheet?.orderId ?? null}
        rateSnapshot={rateSnapshot}
        onClose={() => setPaymentSheet(null)}
        onSaved={() => {
          setPaymentSheet(null);
          router.refresh();
        }}
      />

      {/* MODAL: NUEVO COMERCIO */}
      <BottomSheet
        open={newClientOpen}
        onClose={() => setNewClientOpen(false)}
        title="Registrar comercio cliente"
      >
        <form onSubmit={handleCreateClient} className="space-y-2.5">
          <input
            type="text"
            required
            value={cName}
            onChange={(e) => setCName(e.target.value)}
            placeholder="Nombre del negocio / restaurante *"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <select
            aria-label="Tipo de comercio"
            value={cBusinessType}
            onChange={(e) =>
              setCBusinessType(normalizeB2BBusinessType(e.target.value))
            }
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {B2B_BUSINESS_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                Tipo: {opt.label}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={cContact}
              onChange={(e) => setCContact(e.target.value)}
              placeholder="Encargado / contacto"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <input
              type="tel"
              value={cPhone}
              onChange={(e) => setCPhone(e.target.value)}
              placeholder="WhatsApp / Teléfono"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={cRif}
              onChange={(e) => setCRif(e.target.value)}
              placeholder="RIF (opcional)"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <input
              type="number"
              min="0"
              value={cTermsDays}
              onChange={(e) => setCTermsDays(e.target.value)}
              placeholder="Días crédito (ej. 7)"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          <input
            type="text"
            value={cAddress}
            onChange={(e) => setCAddress(e.target.value)}
            placeholder="Dirección de entrega"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <BusinessRateSelector
            value={cRateType}
            onChange={setCRateType}
            customRateBs={cCustomRate}
            onCustomRateBsChange={setCCustomRate}
            rateSnapshot={rateSnapshot}
            label="Tasa predeterminada del comercio"
            compact
          />
          <label className="flex items-center gap-2 text-xs text-ocean dark:text-slate-200">
            <input
              type="checkbox"
              checked={cRequiresIva}
              onChange={(e) => setCRequiresIva(e.target.checked)}
              className="h-4 w-4 accent-mint"
            />
            Habitualmente pide Factura Fiscal (+16% IVA)
          </label>
          {clientError && (
            <p className="text-xs font-medium text-red-600">{clientError}</p>
          )}
          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            disabled={clientBusy}
          >
            {clientBusy ? "Guardando..." : "Guardar comercio"}
          </Button>
        </form>
      </BottomSheet>

      {/* MODAL: CONFIGURAR COMERCIO */}
      <BottomSheet
        open={Boolean(configClient)}
        onClose={() => setConfigClientId(null)}
        title={configClient?.business_name ?? "Configurar comercio"}
        subtitle={
          configClient
            ? [configClient.contact_name, configClient.phone]
                .filter(Boolean)
                .join(" · ") || "Ajustes rápidos del comercio"
            : undefined
        }
      >
        {configClient &&
          (() => {
            const configAccessUrl = configClient.access_token
              ? buildBusinessMagicAccessUrl(appOrigin, configClient.access_token)
              : buildBusinessRegisterUrl(appOrigin, configClient);
            const configInviteWaUrl = buildInviteWhatsappUrl(
              configClient,
              configAccessUrl,
              supplier.name
            );

            return (
              <div className="space-y-4">
                <form onSubmit={handleSaveClientConfig} className="space-y-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="config-client-name"
                      className="block text-xs font-bold text-ocean dark:text-slate-100"
                    >
                      Nombre del comercio
                    </label>
                    <input
                      id="config-client-name"
                      type="text"
                      required
                      value={configName}
                      onChange={(e) => setConfigName(e.target.value)}
                      placeholder="Nombre del comercio"
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label
                        htmlFor="config-client-contact"
                        className="block text-xs font-bold text-ocean dark:text-slate-100"
                      >
                        Nombre del contacto
                      </label>
                      <input
                        id="config-client-contact"
                        type="text"
                        value={configContact}
                        onChange={(e) => setConfigContact(e.target.value)}
                        placeholder="Ej. María Pérez"
                        className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="config-client-phone"
                        className="block text-xs font-bold text-ocean dark:text-slate-100"
                      >
                        Teléfono
                      </label>
                      <input
                        id="config-client-phone"
                        type="tel"
                        value={configPhone}
                        onChange={(e) => setConfigPhone(e.target.value)}
                        placeholder="0412-0000000"
                        className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="config-client-address"
                      className="block text-xs font-bold text-ocean dark:text-slate-100"
                    >
                      Dirección
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id="config-client-address"
                        type="text"
                        value={configAddress}
                        onChange={(e) => setConfigAddress(e.target.value)}
                        placeholder="Escribe la dirección o fija el pin GPS"
                        className="h-10 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const target: B2BPinTarget = {
                            clientId: configClient.id,
                            clientName: configName.trim() || configClient.business_name,
                            initialAddress: configAddress.trim() || (configClient.address ?? ""),
                          };
                          setConfigClientId(null);
                          onOpenPin(target);
                        }}
                        className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                      >
                        <MapPin className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
                        <span>Fijar pin GPS</span>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="config-client-type"
                      className="block text-xs font-bold text-ocean dark:text-slate-100"
                    >
                      Tipo de comercio (catálogo recomendado)
                    </label>
                    <select
                      id="config-client-type"
                      value={configType}
                      onChange={(e) =>
                        setConfigType(normalizeB2BBusinessType(e.target.value))
                      }
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      {B2B_BUSINESS_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2">
                    <label
                      htmlFor="config-client-rate"
                      className="block text-xs font-bold text-ocean dark:text-slate-100"
                    >
                      Tasa de cambio asignada
                    </label>
                    <select
                      id="config-client-rate"
                      value={configRateType}
                      onChange={(e) => {
                        setConfigRateType(normalizeB2BRateType(e.target.value));
                        setConfigError(null);
                      }}
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      {B2B_RATE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    {configRateType === "CUSTOM" && (
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={configCustomRate}
                        onChange={(e) => setConfigCustomRate(e.target.value)}
                        placeholder="Tasa personalizada en Bs (Ej. 52.50)"
                        aria-label="Tasa personalizada en Bs"
                        className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    )}
                  </div>

                  {configError && (
                    <p className="text-xs font-medium text-red-600 dark:text-red-400">
                      {configError}
                    </p>
                  )}

                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    fullWidth
                    disabled={configSaving}
                  >
                    {configSaving ? "Guardando..." : "Guardar cambios"}
                  </Button>
                </form>

                <div className="space-y-2 border-t border-slate-200/70 pt-3 dark:border-slate-800">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyRegisterLink(
                          configClient.id,
                          configAccessUrl
                        )
                      }
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                    >
                      {copiedKey === configClient.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          <span>Enlace copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 text-secondary" />
                          <span>Copiar enlace</span>
                        </>
                      )}
                    </button>

                    {configInviteWaUrl ? (
                      <a
                        href={configInviteWaUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-mint px-3 text-xs font-bold text-ink hover:bg-mint-hover"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span>Enviar enlace</span>
                      </a>
                    ) : (
                      <span className="inline-flex h-10 items-center justify-center rounded-xl border border-dashed border-slate-200 px-3 text-[11px] text-secondary dark:border-slate-700">
                        Sin teléfono
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={regeneratingTokenId === configClient.id}
                    onClick={async () => {
                      setRegeneratingTokenId(configClient.id);
                      await regenerateB2BClientMagicTokenAction({
                        supplierId: supplier.id,
                        clientId: configClient.id,
                      });
                      setRegeneratingTokenId(null);
                      router.refresh();
                    }}
                    className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg text-[11px] font-medium text-secondary hover:bg-slate-100 hover:text-ocean disabled:opacity-50 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${
                        regeneratingTokenId === configClient.id
                          ? "animate-spin"
                          : ""
                      }`}
                    />
                    <span>Regenerar enlace (revoca el anterior)</span>
                  </button>
                </div>
              </div>
            );
          })()}
      </BottomSheet>
    </>
  );
}
