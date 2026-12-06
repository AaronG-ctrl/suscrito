"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Droplets,
  ExternalLink,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  Shield,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  addWalletLedgerEntryAction,
  adjustClientBottleBalanceAction,
  approveOrderPaymentAction,
  assignOrdersToRouteAction,
  createRouteAction,
  rejectOrderPaymentAction,
  resolveReceiptValidationAction,
  syncBcvRateAction,
  toggleShopperVerifiedAction,
  updateSystemConfigAction,
  updateUserRoleAction,
} from "@/app/admin/actions";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { WhatsAppSimBanner } from "@/components/whatsapp/WhatsAppSimBanner";
import {
  formatBs,
  formatDayOfWeek,
  formatIsoDateEs,
  formatSlotRange,
  formatUsd,
  usdToBs,
} from "@/lib/pricing";
import { uploadFileToStorage } from "@/lib/storageUpload";
import {
  formatWalletTypeLabel,
  TX_TYPE_CREDIT,
  TX_TYPE_DEBIT,
  WALLET_TYPE_EARNINGS,
  WALLET_TYPE_OPERATING,
} from "@/lib/wallets";
import type {
  Order,
  ReceiptValidation,
  Route,
  UserProfile,
  UserRole,
  WalletLedgerEntry,
  ZoneSlot,
} from "@/types/database";
import type {
  PaymentProofPrecheckResult,
  WhatsAppSendResult,
} from "@/types/domain";

export interface AdminOrderItem {
  order: Order;
  proofSignedUrl: string | null;
  precheck: ReceiptValidation | null;
}

export interface AdminReceiptItem {
  validation: ReceiptValidation;
  signedUrl: string | null;
}

export type AdminShopperDocMap = Record<
  string,
  Array<{ name: string; signedUrl: string | null }>
>;

interface AdminDashboardClientProps {
  tasaBcv: number;
  tasaUpdatedAt: string | null;
  pagoMovilInfo: string;
  binancePayInfo: string;
  binanceQrPath: string | null;
  binanceQrSignedUrl: string | null;
  orders: AdminOrderItem[];
  users: UserProfile[];
  slots: ZoneSlot[];
  routes: Route[];
  routeReceipts: AdminReceiptItem[];
  ledger: WalletLedgerEntry[];
  shopperDocs: AdminShopperDocMap;
}

type AdminTab = "pagos" | "rutas" | "billeteras" | "config";

function parseAdminTab(raw: string | null): AdminTab {
  if (raw === "rutas" || raw === "billeteras" || raw === "config") return raw;
  return "pagos";
}

export function AdminDashboardClient(props: AdminDashboardClientProps) {
  return (
    <Suspense fallback={<div className="p-4 text-xs text-secondary">Cargando panel...</div>}>
      <AdminDashboardInner {...props} />
    </Suspense>
  );
}

function AdminDashboardInner({
  tasaBcv,
  tasaUpdatedAt,
  pagoMovilInfo,
  binancePayInfo,
  binanceQrPath,
  binanceQrSignedUrl,
  orders,
  users,
  slots,
  routes,
  routeReceipts,
  ledger,
  shopperDocs,
}: AdminDashboardClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState<AdminTab>(() =>
    parseAdminTab(searchParams.get("tab"))
  );

  useEffect(() => {
    setActiveTab(parseAdminTab(searchParams.get("tab")));
  }, [searchParams]);

  useEffect(() => {
    const onTabChange = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      setActiveTab(parseAdminTab(detail ?? null));
    };
    window.addEventListener("suscrito:admin-tab", onTabChange);
    return () => window.removeEventListener("suscrito:admin-tab", onTabChange);
  }, []);
  const [notifications, setNotifications] = useState<WhatsAppSendResult[]>([]);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Sync & Cron state
  const [syncingBcv, setSyncingBcv] = useState(false);
  const [runningCron, setRunningCron] = useState(false);

  // Config state
  const [cfgTasa, setCfgTasa] = useState(tasaBcv.toFixed(2));
  const [cfgPagoMovil, setCfgPagoMovil] = useState(pagoMovilInfo);
  const [cfgBinancePay, setCfgBinancePay] = useState(binancePayInfo);
  const [qrFile, setQrFile] = useState<File | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);

  // Route creation state
  const shoppers = useMemo(
    () => users.filter((u) => u.role === "comprador"),
    [users]
  );
  const clients = useMemo(
    () => users.filter((u) => u.role === "cliente"),
    [users]
  );

  const [newRouteShopper, setNewRouteShopper] = useState(
    shoppers[0]?.id ?? ""
  );
  const [newRouteSlot, setNewRouteSlot] = useState(slots[0]?.id ?? "");
  const [newRouteDate, setNewRouteDate] = useState(
    new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  );
  const [newRouteMinPay, setNewRouteMinPay] = useState("15");
  const [newRouteBudget, setNewRouteBudget] = useState("20");
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [creatingRoute, setCreatingRoute] = useState(false);

  // Wallet entry state
  const [walletUserId, setWalletUserId] = useState(
    shoppers[0]?.id ?? users[0]?.id ?? ""
  );
  const [walletType, setWalletType] = useState<string>(WALLET_TYPE_OPERATING);
  const [walletAmount, setWalletAmount] = useState("");
  const [walletDesc, setWalletDesc] = useState("");
  const [savingWallet, setSavingWallet] = useState(false);

  const userMap = useMemo(
    () => new Map(users.map((u) => [u.id, u])),
    [users]
  );
  const slotMap = useMemo(
    () => new Map(slots.map((s) => [s.id, s])),
    [slots]
  );

  const pendingReviewOrders = useMemo(
    () => orders.filter((item) => item.order.status === "PAGO_EN_REVISION"),
    [orders]
  );

  const unassignedPaidOrders = useMemo(
    () =>
      orders.filter(
        (item) =>
          item.order.status === "CONFIRMADO_PAGADO" && !item.order.route_id
      ),
    [orders]
  );

  const incidentReceiptsCount = useMemo(
    () =>
      routeReceipts.filter(
        (r) => r.validation.validation_status === "incidencia"
      ).length,
    [routeReceipts]
  );

  async function handleSyncBcv() {
    setSyncingBcv(true);
    setBannerMessage(null);
    const res = await syncBcvRateAction();
    setSyncingBcv(false);
    if (res.ok && res.tasaBcv) {
      setCfgTasa(res.tasaBcv.toFixed(2));
      setBannerMessage(
        `Tasa oficial BCV sincronizada: Bs. ${res.tasaBcv.toFixed(2)}`
      );
      router.refresh();
    } else {
      setBannerMessage(res.error || "No se pudo sincronizar la tasa BCV.");
    }
  }

  async function handleRunT24h() {
    setRunningCron(true);
    setBannerMessage(null);
    try {
      const response = await fetch("/api/cron/t24h", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ includeAllActive: true }),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        processedCount?: number;
        createdOrders?: number;
        notifications?: WhatsAppSendResult[];
        error?: string;
      };
      if (!response.ok || !data.ok) {
        setBannerMessage(data.error || "Error ejecutando recordatorios T-24h.");
      } else {
        setBannerMessage(
          `Avisos T-24h procesados: ${data.processedCount ?? 0} suscripciones (${
            data.createdOrders ?? 0
          } pedidos creados).`
        );
        if (data.notifications && data.notifications.length > 0) {
          setNotifications(data.notifications);
        }
        router.refresh();
      }
    } catch {
      setBannerMessage("Error de conexión al ejecutar T-24h.");
    } finally {
      setRunningCron(false);
    }
  }

  async function handleApprovePayment(orderId: string) {
    setBusyId(orderId);
    setBannerMessage(null);
    const res = await approveOrderPaymentAction(orderId);
    setBusyId(null);
    if (!res.ok) {
      setBannerMessage(res.error || "No se pudo aprobar el pago.");
      return;
    }
    if (res.notification) {
      setNotifications((prev) => [res.notification!, ...prev]);
    }
    setBannerMessage("Pago certificado y aprobado. Pedido listo para ruta.");
    router.refresh();
  }

  async function handleRejectPayment(orderId: string) {
    setBusyId(orderId);
    setBannerMessage(null);
    const res = await rejectOrderPaymentAction(orderId);
    setBusyId(null);
    if (!res.ok) {
      setBannerMessage(res.error || "No se pudo rechazar el comprobante.");
      return;
    }
    setBannerMessage(
      "Comprobante rechazado. El pedido volvió a pendiente de pago."
    );
    router.refresh();
  }

  async function handleCreateRoute(e: React.FormEvent) {
    e.preventDefault();
    setCreatingRoute(true);
    setBannerMessage(null);
    const res = await createRouteAction({
      shopperId: newRouteShopper,
      zoneSlotId: newRouteSlot,
      scheduledDate: newRouteDate,
      guaranteedMinPayUsd: Number(newRouteMinPay),
      operatingBudgetUsd: Number(newRouteBudget),
      orderIds: selectedOrderIds,
    });
    setCreatingRoute(false);
    if (!res.ok) {
      setBannerMessage(res.error || "Error creando ruta.");
      return;
    }
    setSelectedOrderIds([]);
    setBannerMessage("Ruta creada y asignada correctamente.");
    router.refresh();
  }

  async function handleAssignPendingToRoute(routeId: string) {
    const ids = unassignedPaidOrders.map((o) => o.order.id);
    if (ids.length === 0) return;
    setBusyId(routeId);
    const res = await assignOrdersToRouteAction({ routeId, orderIds: ids });
    setBusyId(null);
    if (res.ok) {
      setBannerMessage(`Se asignaron ${ids.length} pedido(s) a la ruta.`);
      router.refresh();
    }
  }

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    setSavingConfig(true);
    setBannerMessage(null);

    try {
      let nextQrPath: string | null | undefined = undefined;
      if (qrFile) {
        const uploaded = await uploadFileToStorage({
          file: qrFile,
          bucket: "shopper_docs",
          purpose: "binance_qr",
        });
        nextQrPath = uploaded.path;
      }

      const res = await updateSystemConfigAction({
        tasaBcvBs: cfgTasa,
        pagoMovilInfo: cfgPagoMovil,
        binancePayInfo: cfgBinancePay,
        binanceQrPath: nextQrPath,
      });

      if (!res.ok) {
        setBannerMessage(res.error || "No se pudo guardar la configuración.");
      } else {
        setQrFile(null);
        setBannerMessage("Configuración guardada correctamente.");
        router.refresh();
      }
    } catch {
      setBannerMessage("Error inesperado guardando configuración.");
    } finally {
      setSavingConfig(false);
    }
  }

  async function handleAddLedger(e: React.FormEvent) {
    e.preventDefault();
    setSavingWallet(true);
    const res = await addWalletLedgerEntryAction({
      userId: walletUserId,
      walletType,
      amountUsd: Number(walletAmount),
      txType: Number(walletAmount) >= 0 ? TX_TYPE_CREDIT : TX_TYPE_DEBIT,
      description: walletDesc,
    });
    setSavingWallet(false);
    if (res.ok) {
      setWalletAmount("");
      setWalletDesc("");
      setBannerMessage("Movimiento registrado en billetera.");
      router.refresh();
    } else {
      setBannerMessage(res.error || "Error registrando movimiento.");
    }
  }

  return (
    <div className="space-y-4">
      {/* Header & Global Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold text-ocean">Centro de Control</h1>
          <p className="text-xs text-secondary">
            Pagos, tasa BCV, despacho de rutas y envases
          </p>
        </div>
        <Badge variant="ai">
          <Shield className="h-3 w-3" /> Administrador
        </Badge>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Card padding="sm">
          <p className="text-[11px] font-semibold text-secondary">Por aprobar</p>
          <p className="price mt-1 text-2xl font-extrabold text-amber-600">
            {pendingReviewOrders.length}
          </p>
        </Card>
        <Card padding="sm">
          <p className="text-[11px] font-semibold text-secondary">Listos p/ ruta</p>
          <p className="price mt-1 text-2xl font-extrabold text-emerald-600">
            {unassignedPaidOrders.length}
          </p>
        </Card>
        <Card padding="sm">
          <p className="text-[11px] font-semibold text-secondary">Incid. factura</p>
          <p className="price mt-1 text-2xl font-extrabold text-red-600">
            {incidentReceiptsCount}
          </p>
        </Card>
        <Card padding="sm">
          <p className="text-[11px] font-semibold text-secondary">Tasa BCV</p>
          <p className="price mt-1 text-lg font-extrabold text-ocean">
            Bs. {tasaBcv.toFixed(2)}
          </p>
        </Card>
      </div>

      {/* Quick Actions Bar */}
      <div className="grid grid-cols-2 gap-2.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={syncingBcv}
          onClick={handleSyncBcv}
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${syncingBcv ? "animate-spin" : ""}`}
          />
          {syncingBcv ? "Sincronizando..." : "Sincronizar BCV"}
        </Button>

        <Button
          type="button"
          variant="dark"
          size="sm"
          disabled={runningCron}
          onClick={handleRunT24h}
        >
          <Bell className="h-3.5 w-3.5 text-mint" />
          {runningCron ? "Generando..." : "Enviar avisos T-24h"}
        </Button>
      </div>

      {bannerMessage && (
        <div className="rounded-xl border border-mint/40 bg-mint-soft px-4 py-2.5 text-xs font-semibold text-ocean">
          {bannerMessage}
        </div>
      )}

      {notifications.length > 0 && (
        <div className="space-y-2">
          {notifications.map((n, idx) => (
            <WhatsAppSimBanner
              key={`${n.templateName}-${idx}`}
              templateName={n.templateName}
              recipientPhone={n.to}
              messageText={n.messageText}
              waMeUrl={n.waMeUrl}
              simulated={n.simulated}
            />
          ))}
        </div>
      )}

      {/* TAB 1: PAGOS */}
      {activeTab === "pagos" && (
        <section id="pagos" className="animate-fade-in space-y-3">
          <h2 className="text-sm font-extrabold text-ocean">
            Pagos en revisión ({pendingReviewOrders.length})
          </h2>

          {pendingReviewOrders.length === 0 ? (
            <Card className="text-center text-xs text-secondary">
              No hay comprobantes pendientes por certificar en este momento.
            </Card>
          ) : (
            pendingReviewOrders.map(({ order, proofSignedUrl, precheck }) => {
              const client = userMap.get(order.client_id);
              const pre =
                (precheck?.ocr_extracted_json as unknown as PaymentProofPrecheckResult | null) ??
                null;
              const orderRate = Number(order.exchange_rate_bs);
              const rate = orderRate > 60 ? orderRate : tasaBcv;

              return (
                <Card key={order.id} className="space-y-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-extrabold text-ocean">
                        {client?.full_name ?? "Cliente"}
                      </p>
                      <p className="text-xs text-secondary">
                        Pedido #{order.id.slice(0, 8)} · {order.bottles_delivered ?? 2}{" "}
                        botellones 20L
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="price text-base font-extrabold text-ocean">
                        {formatUsd(Number(order.total_amount_usd))}
                      </p>
                      <p className="price text-xs font-semibold text-secondary">
                        {formatBs(usdToBs(Number(order.total_amount_usd), rate))}
                      </p>
                    </div>
                  </div>

                  {/* Pre-revisión automática */}
                  {pre ? (
                    <div
                      className={`rounded-xl border p-3 text-xs ${
                        pre.precheck_status === "aprobado"
                          ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
                          : "border-amber-200 bg-amber-50/70 text-amber-900"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold">
                          {pre.precheck_status === "aprobado"
                            ? "Pre-revisión automática: Coincide"
                            : "Pre-revisión: Verificar diferencia"}
                        </span>
                        <Badge
                          variant={
                            pre.precheck_status === "aprobado"
                              ? "success"
                              : "warning"
                          }
                        >
                          Var {pre.variance_pct}%
                        </Badge>
                      </div>
                      <p className="mt-1">{pre.summary}</p>
                      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-semibold">
                        {pre.bank_or_platform && (
                          <span>Banco/App: {pre.bank_or_platform}</span>
                        )}
                        {pre.reference_number && (
                          <span>Ref: {pre.reference_number}</span>
                        )}
                        {pre.amount_detected_original > 0 && (
                          <span>
                            Leído: {pre.amount_detected_original} {pre.currency_detected}
                          </span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-lg bg-appbg px-3 py-2 text-xs text-secondary">
                      Sin pre-revisión automática previa; verifica directamente la imagen.
                    </div>
                  )}

                  {proofSignedUrl && (
                    <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={proofSignedUrl}
                        alt="Comprobante del cliente"
                        className="max-h-72 w-full rounded-lg object-contain"
                      />
                      <a
                        href={proofSignedUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-ocean underline decoration-mint"
                      >
                        Abrir imagen completa <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      disabled={busyId === order.id}
                      onClick={() => handleRejectPayment(order.id)}
                    >
                      <XCircle className="h-4 w-4" />
                      Rechazar
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={busyId === order.id}
                      onClick={() => handleApprovePayment(order.id)}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {busyId === order.id ? "Aprobando..." : "Certificar pago"}
                    </Button>
                  </div>
                </Card>
              );
            })
          )}
        </section>
      )}

      {/* TAB 2: RUTAS Y FACTURAS */}
      {activeTab === "rutas" && (
        <section id="rutas" className="animate-fade-in space-y-4">
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-ocean">
                Crear nueva ruta de entrega
              </h2>
              <Link
                href="/admin/gps-demo"
                className="inline-flex items-center gap-1.5 rounded-lg border border-mint/60 bg-mint-soft px-3 py-1.5 text-xs font-bold text-ocean transition-colors hover:bg-mint/25"
              >
                <Radio className="h-3.5 w-3.5 text-mint-hover" />
                Simulador GPS (Demo)
              </Link>
            </div>

            <form onSubmit={handleCreateRoute} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold uppercase text-secondary">
                    Comprador asignado
                  </label>
                  <select
                    value={newRouteShopper}
                    onChange={(e) => setNewRouteShopper(e.target.value)}
                    className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-ocean"
                    required
                  >
                    {shoppers.length === 0 ? (
                      <option value="">No hay usuarios con rol comprador</option>
                    ) : (
                      shoppers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.full_name} {s.is_verified_shopper ? "(Verificado)" : ""}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold uppercase text-secondary">
                    Zona y bloque
                  </label>
                  <select
                    value={newRouteSlot}
                    onChange={(e) => setNewRouteSlot(e.target.value)}
                    className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-ocean"
                    required
                  >
                    {slots.map((slot) => (
                      <option key={slot.id} value={slot.id}>
                        {formatDayOfWeek(slot.day_of_week)} ·{" "}
                        {formatSlotRange(slot.start_time, slot.end_time)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-3">
                <div className="col-span-2 min-w-0 sm:col-span-1">
                  <Input
                    label="Fecha"
                    type="date"
                    value={newRouteDate}
                    onChange={(e) => setNewRouteDate(e.target.value)}
                    required
                  />
                </div>
                <div className="min-w-0">
                  <Input
                    label="Mín. garant. ($)"
                    type="number"
                    step="0.5"
                    value={newRouteMinPay}
                    onChange={(e) => setNewRouteMinPay(e.target.value)}
                    required
                  />
                </div>
                <div className="min-w-0">
                  <Input
                    label="Fondo oper. ($)"
                    type="number"
                    step="0.5"
                    value={newRouteBudget}
                    onChange={(e) => setNewRouteBudget(e.target.value)}
                    required
                  />
                </div>
              </div>

              {unassignedPaidOrders.length > 0 && (
                <div className="space-y-2 rounded-xl bg-appbg p-3">
                  <p className="text-xs font-bold text-ocean">
                    Incluir pedidos confirmados ({unassignedPaidOrders.length} disponibles)
                  </p>
                  {unassignedPaidOrders.map(({ order }) => {
                    const client = userMap.get(order.client_id);
                    const checked = selectedOrderIds.includes(order.id);
                    return (
                      <label
                        key={order.id}
                        className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                      >
                        <span className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setSelectedOrderIds((prev) =>
                                e.target.checked
                                  ? [...prev, order.id]
                                  : prev.filter((id) => id !== order.id)
                              );
                            }}
                          />
                          <strong className="text-ocean">
                            {client?.full_name ?? "Cliente"}
                          </strong>
                          <span className="text-secondary">
                            ({order.bottles_delivered ?? 2} bot.)
                          </span>
                        </span>
                        <span className="price font-bold text-ocean">
                          {formatUsd(Number(order.total_amount_usd))}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}

              <Button
                type="submit"
                fullWidth
                disabled={creatingRoute || shoppers.length === 0}
              >
                <Plus className="h-4 w-4" />
                {creatingRoute ? "Creando ruta..." : "Crear y asignar ruta"}
              </Button>
            </form>
          </Card>

          {/* Existing Routes */}
          <Card className="space-y-3">
            <h3 className="text-sm font-extrabold text-ocean">
              Rutas registradas ({routes.length})
            </h3>
            {routes.length === 0 ? (
              <p className="text-xs text-secondary">Aún no hay rutas creadas.</p>
            ) : (
              <div className="space-y-2.5">
                {routes.map((route) => {
                  const shopper = route.shopper_id
                    ? userMap.get(route.shopper_id)
                    : null;
                  const slot = slotMap.get(route.zone_slot_id);
                  const countOrders = orders.filter(
                    (o) => o.order.route_id === route.id
                  ).length;

                  return (
                    <div
                      key={route.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-appbg p-3 text-xs"
                    >
                      <div>
                        <p className="font-bold text-ocean">
                          {formatIsoDateEs(route.scheduled_date)} ·{" "}
                          {shopper?.full_name ?? "Sin comprador"}
                        </p>
                        <p className="text-[11px] text-secondary">
                          {slot?.zone_name ?? "Zona"} · {countOrders} pedidos · Fondo{" "}
                          {formatUsd(Number(route.operating_budget_assigned_usd ?? 0))}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="info">{route.status}</Badge>
                        {unassignedPaidOrders.length > 0 &&
                          route.status !== "completada" && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={busyId === route.id}
                              onClick={() => handleAssignPendingToRoute(route.id)}
                            >
                              + Asignar {unassignedPaidOrders.length}
                            </Button>
                          )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Route Receipts Audit */}
          <Card className="space-y-3">
            <h3 className="text-sm font-extrabold text-ocean">
              Auditoría de facturas en planta ({routeReceipts.length})
            </h3>
            {routeReceipts.length === 0 ? (
              <p className="text-xs text-secondary">
                No hay facturas de ruta registradas todavía.
              </p>
            ) : (
              <div className="space-y-2.5">
                {routeReceipts.map(({ validation, signedUrl }) => (
                  <div
                    key={validation.id}
                    className="space-y-2.5 rounded-xl border border-slate-200 bg-appbg p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="price font-bold text-ocean">
                          Real: {formatUsd(Number(validation.actual_total_usd ?? 0))}{" "}
                          · Esperado: {formatUsd(Number(validation.expected_total_usd))}
                        </p>
                        <p className="price text-[11px] text-secondary">
                          Variación: {validation.variance_pct ?? 0}%
                        </p>
                      </div>
                      <Badge
                        variant={
                          validation.validation_status === "aprobado"
                            ? "success"
                            : validation.validation_status === "incidencia"
                            ? "danger"
                            : "warning"
                        }
                      >
                        {validation.validation_status}
                      </Badge>
                    </div>

                    {signedUrl && (
                      <a
                        href={signedUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-bold text-ocean underline decoration-mint"
                      >
                        Ver foto de factura <ExternalLink className="h-3 w-3" />
                      </a>
                    )}

                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          await resolveReceiptValidationAction(
                            validation.id,
                            "aprobado"
                          );
                          router.refresh();
                        }}
                      >
                        Aprobar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="danger"
                        onClick={async () => {
                          await resolveReceiptValidationAction(
                            validation.id,
                            "incidencia"
                          );
                          router.refresh();
                        }}
                      >
                        <AlertTriangle className="h-3.5 w-3.5" /> Marcar incidencia
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </section>
      )}

      {/* TAB 3: BILLETERAS Y ENVASES */}
      {activeTab === "billeteras" && (
        <section id="billeteras" className="animate-fade-in space-y-4">
          <Card className="space-y-3">
            <h2 className="text-sm font-extrabold text-ocean">
              Control de envases por cliente
            </h2>
            {clients.length === 0 ? (
              <p className="text-xs text-secondary">Sin clientes registrados aún.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {clients.map((client) => (
                  <div
                    key={client.id}
                    className="flex items-center justify-between gap-2 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-bold text-ocean">{client.full_name}</p>
                      <p className="text-[11px] text-secondary">
                        {client.phone || "Sin teléfono"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Droplets className="h-4 w-4 text-mint-hover" />
                      <button
                        type="button"
                        onClick={async () => {
                          await adjustClientBottleBalanceAction(
                            client.id,
                            (client.bottle_balance ?? 0) - 1
                          );
                          router.refresh();
                        }}
                        className="h-7 w-7 rounded border border-slate-200 bg-white font-bold text-ocean"
                      >
                        -
                      </button>
                      <span className="price w-6 text-center font-extrabold text-ocean">
                        {client.bottle_balance ?? 0}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await adjustClientBottleBalanceAction(
                            client.id,
                            (client.bottle_balance ?? 0) + 1
                          );
                          router.refresh();
                        }}
                        className="h-7 w-7 rounded border border-slate-200 bg-white font-bold text-ocean"
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="space-y-3">
            <h2 className="text-sm font-extrabold text-ocean">
              Verificación de compradores y roles
            </h2>
            <div className="space-y-2.5">
              {users.map((u) => {
                const docs = shopperDocs[u.id] ?? [];
                return (
                  <div
                    key={u.id}
                    className="space-y-2 rounded-xl border border-slate-200 bg-appbg p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-ocean">{u.full_name}</p>
                        <p className="text-[11px] text-secondary">
                          {u.phone || "Sin teléfono"} · {u.vehicle_model || "Sin vehículo"}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <select
                          value={u.role}
                          onChange={async (e) => {
                            await updateUserRoleAction(
                              u.id,
                              e.target.value as UserRole
                            );
                            router.refresh();
                          }}
                          className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-ocean"
                        >
                          <option value="cliente">cliente</option>
                          <option value="comprador">comprador</option>
                          <option value="admin">admin</option>
                        </select>

                        {u.role === "comprador" && (
                          <Button
                            type="button"
                            size="sm"
                            variant={u.is_verified_shopper ? "outline" : "primary"}
                            onClick={async () => {
                              await toggleShopperVerifiedAction(
                                u.id,
                                !u.is_verified_shopper
                              );
                              router.refresh();
                            }}
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            {u.is_verified_shopper ? "Verificado" : "Verificar"}
                          </Button>
                        )}
                      </div>
                    </div>

                    {docs.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {docs.map((d) =>
                          d.signedUrl ? (
                            <a
                              key={d.name}
                              href={d.signedUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded bg-white px-2 py-1 text-[11px] font-bold text-ocean underline decoration-mint"
                            >
                              {d.name} <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : null
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>

          <Card className="space-y-3">
            <h2 className="text-sm font-extrabold text-ocean">
              Movimientos de billetera
            </h2>
            <form onSubmit={handleAddLedger} className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={walletUserId}
                  onChange={(e) => setWalletUserId(e.target.value)}
                  className="h-10 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-ocean"
                >
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name} ({u.role})
                    </option>
                  ))}
                </select>
                <select
                  value={walletType}
                  onChange={(e) => setWalletType(e.target.value)}
                  className="h-10 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-ocean"
                >
                  <option value={WALLET_TYPE_OPERATING}>Fondo operativo</option>
                  <option value={WALLET_TYPE_EARNINGS}>Ganancias</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  placeholder="Monto USD (ej. 15 o -5)"
                  type="number"
                  step="0.01"
                  value={walletAmount}
                  onChange={(e) => setWalletAmount(e.target.value)}
                  required
                />
                <Input
                  placeholder="Concepto / nota"
                  value={walletDesc}
                  onChange={(e) => setWalletDesc(e.target.value)}
                  required
                />
              </div>
              <Button type="submit" size="sm" fullWidth disabled={savingWallet}>
                {savingWallet ? "Registrando..." : "Registrar movimiento"}
              </Button>
            </form>

            <div className="divide-y divide-slate-100 pt-2">
              {ledger.slice(0, 12).map((entry) => {
                const u = userMap.get(entry.user_id);
                return (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between py-2 text-xs"
                  >
                    <div>
                      <p className="font-bold text-ocean">
                        {u?.full_name ?? "Usuario"} · {formatWalletTypeLabel(entry.wallet_type)}
                      </p>
                      <p className="text-[11px] text-secondary">
                        {entry.description || entry.tx_type}
                      </p>
                    </div>
                    <span className="price font-extrabold text-ocean">
                      {formatUsd(Number(entry.amount_usd))}
                    </span>
                  </div>
                );
              })}
            </div>
          </Card>
        </section>
      )}

      {/* TAB 4: CONFIGURACIÓN */}
      {activeTab === "config" && (
        <section id="config" className="animate-fade-in space-y-4">
          <Card className="space-y-4">
            <div>
              <h2 className="text-sm font-extrabold text-ocean">
                Tasa BCV y métodos de pago
              </h2>
              <p className="text-xs text-secondary">
                {tasaUpdatedAt
                  ? `Última actualización: ${new Date(tasaUpdatedAt).toLocaleString(
                      "es-VE"
                    )}`
                  : "Sincronización automática diaria con tasa oficial BCV"}
              </p>
            </div>

            <form onSubmit={handleSaveConfig} className="space-y-4">
              <Input
                label="Tasa BCV (Bs. por USD)"
                type="number"
                step="0.01"
                value={cfgTasa}
                onChange={(e) => setCfgTasa(e.target.value)}
                required
              />

              <Input
                label="Datos de Pago Móvil"
                value={cfgPagoMovil}
                onChange={(e) => setCfgPagoMovil(e.target.value)}
                required
              />

              <Input
                label="Binance Pay ID / Correo"
                placeholder="Ej. Pay ID: 123456789 | correo@ejemplo.com"
                value={cfgBinancePay}
                onChange={(e) => setCfgBinancePay(e.target.value)}
              />

              <div className="space-y-2 rounded-xl border border-slate-200 bg-appbg p-3.5">
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-secondary">
                  <QrCode className="h-4 w-4 text-ocean" /> Código QR de Binance
                </p>

                {binanceQrSignedUrl && (
                  <div className="flex items-center gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={binanceQrSignedUrl}
                      alt="QR actual de Binance"
                      className="h-20 w-20 rounded-lg border border-slate-200 bg-white object-contain p-1"
                    />
                    <span className="text-[11px] text-secondary">
                      QR actual activo ({binanceQrPath?.split("/").pop()})
                    </span>
                  </div>
                )}

                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setQrFile(e.target.files?.[0] ?? null)}
                  className="block w-full cursor-pointer rounded-lg border border-dashed border-slate-300 bg-white p-2.5 text-xs text-secondary file:mr-3 file:rounded-md file:border-0 file:bg-ocean file:px-3 file:py-1 file:text-xs file:font-semibold file:text-white"
                />
              </div>

              <Button type="submit" fullWidth size="lg" disabled={savingConfig}>
                {savingConfig ? "Guardando cambios..." : "Guardar configuración"}
              </Button>
            </form>
          </Card>
        </section>
      )}
    </div>
  );
}
