"use client";

import React, { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  KeyRound,
  MapPin,
  Minus,
  Navigation,
  Phone,
  Play,
  Plus,
  Truck,
} from "lucide-react";
import {
  completeDeliveryAction,
  reportNoShowAction,
  startRouteDeliveryAction,
} from "@/app/comprador/actions";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { WhatsAppSimBanner } from "@/components/whatsapp/WhatsAppSimBanner";
import { parseGpsFromAddress, stripGpsFromAddress } from "@/lib/geo";
import { ORDER_STATUS_META } from "@/lib/pricing";
import { uploadFileToStorage } from "@/lib/storageUpload";
import type { Order, Route, UserProfile } from "@/types/database";
import type { WhatsAppSendResult } from "@/types/domain";

const DriverLiveMap = dynamic(
  () =>
    import("@/components/comprador/DriverLiveMap").then(
      (mod) => mod.DriverLiveMap
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-56 items-center justify-center rounded-xl border border-slate-200 bg-white text-xs text-secondary dark:border-slate-800 dark:bg-[#111b2e]">
        Cargando mapa GPS de ruta...
      </div>
    ),
  }
);

const DriverNavigationOverlay = dynamic(
  () =>
    import("@/components/navigation/DriverNavigationOverlay").then(
      (mod) => mod.DriverNavigationOverlay
    ),
  { ssr: false }
);

export interface DeliveryStop {
  order: Order;
  client: Pick<
    UserProfile,
    "id" | "full_name" | "phone" | "address" | "has_elevator" | "bottle_balance"
  > | null;
}

interface RouteDeliveryClientProps {
  userId: string;
  route: Route;
  zoneLabel: string;
  stops: DeliveryStop[];
}

function StopCard({
  userId,
  routeId,
  stop,
  onNavigate,
  onNotification,
}: {
  userId: string;
  routeId: string;
  stop: DeliveryStop;
  onNavigate?: (target: {
    orderId: string;
    lat: number;
    lng: number;
    label: string;
    clientName: string;
    expectedBottles: number;
  }) => void;
  onNotification: (res: WhatsAppSendResult) => void;
}) {
  const router = useRouter();
  const { order, client } = stop;
  const expectedBottles = order.bottles_delivered ?? 2;

  const [pin, setPin] = useState("");
  const [delivered, setDelivered] = useState(expectedBottles);
  const [returned, setReturned] = useState(expectedBottles);
  const [submitting, setSubmitting] = useState(false);

  const [showNoShow, setShowNoShow] = useState(false);
  const [noShowFile, setNoShowFile] = useState<File | null>(null);
  const [reportingNoShow, setReportingNoShow] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const isActionable =
    order.status === "EN_RUTA" || order.status === "CONFIRMADO_PAGADO";

  async function handleComplete(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (pin.trim().length !== 4) {
      setError("Ingresa el PIN de exactamente 4 dígitos.");
      return;
    }

    setSubmitting(true);
    const res = await completeDeliveryAction({
      routeId,
      orderId: order.id,
      pin,
      bottlesDelivered: delivered,
      bottlesReturned: returned,
    });
    setSubmitting(false);

    if (!res.ok) {
      setError(res.error || "No se pudo completar la entrega.");
      return;
    }

    if (res.notification) {
      onNotification(res.notification);
    }
    router.refresh();
  }

  async function handleReportNoShow(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!noShowFile) {
      setError("Sube una foto de la fachada como respaldo del reporte.");
      return;
    }

    setReportingNoShow(true);
    try {
      const { path: storagePath } = await uploadFileToStorage({
        file: noShowFile,
        bucket: "receipts",
        routeId,
        orderId: order.id,
        purpose: "no_show",
      });

      const res = await reportNoShowAction({
        routeId,
        orderId: order.id,
        noShowPhotoPath: storagePath,
      });

      if (!res.ok) {
        setError(res.error || "No se pudo registrar la ausencia.");
        setReportingNoShow(false);
        return;
      }

      if (res.notification) {
        onNotification(res.notification);
      }
      setShowNoShow(false);
      router.refresh();
    } catch {
      setError("Error de red al reportar cliente ausente.");
    } finally {
      setReportingNoShow(false);
    }
  }

  return (
    <Card className="space-y-3.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold text-ocean">
            {client?.full_name ?? "Cliente"}
          </h3>
          {(() => {
            const rawAddr = client?.address || "Sin dirección registrada";
            const coords = parseGpsFromAddress(rawAddr);
            const cleanAddr = stripGpsFromAddress(rawAddr) || "Sin dirección registrada";
            return (
              <div className="mt-0.5 space-y-1.5">
                <p className="flex items-start gap-1 text-xs text-secondary">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mint-hover" />
                  <span>{cleanAddr}</span>
                </p>
                {coords && isActionable && onNavigate && (
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate({
                        orderId: order.id,
                        lat: coords.lat,
                        lng: coords.lng,
                        label: cleanAddr,
                        clientName: client?.full_name ?? "Cliente",
                        expectedBottles,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-mint px-3 py-1.5 text-xs font-bold text-ink shadow-sm transition-colors hover:bg-mint-hover"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    Iniciar navegación
                  </button>
                )}
              </div>
            );
          })()}
        </div>
        <Badge variant={ORDER_STATUS_META[order.status].variant}>
          {ORDER_STATUS_META[order.status].label}
        </Badge>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <Badge variant={client?.has_elevator ? "success" : "warning"}>
          {client?.has_elevator ? "Con ascensor" : "Sin ascensor"}
        </Badge>
        <Badge variant="neutral">
          Entregar: {expectedBottles} · Saldo envases: {client?.bottle_balance ?? 0}
        </Badge>
        {client?.phone && (
          <a
            href={`tel:${client.phone}`}
            className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-appbg px-2.5 py-0.5 font-semibold text-ocean hover:bg-slate-100"
          >
            <Phone className="h-3 w-3" /> {client.phone}
          </a>
        )}
      </div>

      {isActionable && (
        <>
          <form onSubmit={handleComplete} className="space-y-3 rounded-xl bg-appbg p-3.5">
            <div className="space-y-1.5">
              <label
                htmlFor={`pin-${order.id}`}
                className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ocean"
              >
                <KeyRound className="h-3.5 w-3.5 text-mint-hover" />
                PIN de entrega (4 dígitos)
              </label>
              {order.status === "CONFIRMADO_PAGADO" && (
                <p className="text-[11px] font-medium text-amber-700">
                  Pulsa &quot;Iniciar Ruta&quot; arriba primero para enviarle este PIN al cliente en su panel y WhatsApp.
                </p>
              )}
              <input
                id={`pin-${order.id}`}
                type="text"
                inputMode="numeric"
                maxLength={4}
                placeholder="0000"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                className="price h-12 w-full rounded-lg border border-slate-200 bg-white text-center text-2xl font-extrabold tracking-[0.4em] text-ocean focus:border-mint focus:outline-none focus:ring-2 focus:ring-mint/30"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                <p className="text-[11px] font-semibold text-secondary">
                  Llenos entregados
                </p>
                <div className="mt-1.5 flex items-center justify-between">
                  <button
                    type="button"
                    aria-label="Restar entregados"
                    onClick={() => setDelivered((d) => Math.max(0, d - 1))}
                    className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-ocean"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="price text-base font-extrabold text-ocean">
                    {delivered}
                  </span>
                  <button
                    type="button"
                    aria-label="Sumar entregados"
                    onClick={() => setDelivered((d) => Math.min(30, d + 1))}
                    className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-ocean"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                <p className="text-[11px] font-semibold text-secondary">
                  Vacíos recogidos
                </p>
                <div className="mt-1.5 flex items-center justify-between">
                  <button
                    type="button"
                    aria-label="Restar recogidos"
                    onClick={() => setReturned((r) => Math.max(0, r - 1))}
                    className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-ocean"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="price text-base font-extrabold text-ocean">
                    {returned}
                  </span>
                  <button
                    type="button"
                    aria-label="Sumar recogidos"
                    onClick={() => setReturned((r) => Math.min(30, r + 1))}
                    className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-ocean"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-600">
                {error}
              </div>
            )}

            <Button type="submit" fullWidth disabled={submitting}>
              <CheckCircle2 className="h-4 w-4" />
              {submitting ? "Validando PIN..." : "Validar PIN y marcar Entregado"}
            </Button>
          </form>

          <button
            type="button"
            onClick={() => setShowNoShow((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 hover:text-red-700"
          >
            <AlertCircle className="h-3.5 w-3.5" />
            {showNoShow ? "Cancelar reporte de ausencia" : "Cliente Ausente (contingencia)"}
          </button>

          {showNoShow && (
            <form
              onSubmit={handleReportNoShow}
              className="space-y-3 rounded-xl border border-red-200 bg-red-50/60 p-3.5"
            >
              <p className="text-xs leading-relaxed text-red-900">
                Protocolo: espera 10 minutos, llama al cliente y sube una fotografía de la
                fachada como constancia.
              </p>
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-red-300 bg-white px-3 py-2.5 text-xs font-semibold text-ocean">
                <Camera className="h-4 w-4 text-red-500" />
                <span>
                  {noShowFile ? noShowFile.name : "Tomar o subir foto de fachada"}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => setNoShowFile(e.target.files?.[0] ?? null)}
                  className="hidden"
                />
              </label>
              <Button
                type="submit"
                variant="danger"
                fullWidth
                size="sm"
                disabled={reportingNoShow || !noShowFile}
              >
                {reportingNoShow
                  ? "Registrando ausencia..."
                  : "Confirmar Cliente Ausente"}
              </Button>
            </form>
          )}
        </>
      )}

      {order.status === "ENTREGADO" && (
        <div className="flex items-center justify-between rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          <span className="font-semibold">Entrega completada</span>
          <span>
            Entregados: <strong>{order.bottles_delivered ?? 0}</strong> · Recogidos:{" "}
            <strong>{order.bottles_returned ?? 0}</strong>
          </span>
        </div>
      )}
    </Card>
  );
}

export function RouteDeliveryClient({
  userId,
  route,
  zoneLabel,
  stops,
}: RouteDeliveryClientProps) {
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<WhatsAppSendResult[]>([]);
  const [autoStartSignal, setAutoStartSignal] = useState(0);
  const [navTarget, setNavTarget] = useState<{
    orderId: string;
    lat: number;
    lng: number;
    label: string;
    clientName: string;
    expectedBottles: number;
  } | null>(null);

  const mapStops = useMemo(
    () =>
      stops.map((s, idx) => {
        const coords = parseGpsFromAddress(s.client?.address);
        return {
          orderId: s.order.id,
          index: idx + 1,
          clientName: s.client?.full_name ?? "Cliente",
          address: stripGpsFromAddress(s.client?.address) || "Sin dirección",
          status: s.order.status,
          lat: coords?.lat ?? null,
          lng: coords?.lng ?? null,
        };
      }),
    [stops]
  );

  const completedCount = stops.filter(
    (s) => s.order.status === "ENTREGADO" || s.order.status === "AUSENTE"
  ).length;

  async function handleStartRoute() {
    setStarting(true);
    setStartError(null);
    const res = await startRouteDeliveryAction(route.id);
    setStarting(false);

    if (!res.ok) {
      setStartError(res.error || "No se pudo iniciar el reparto.");
      return;
    }

    if (res.notifications && res.notifications.length > 0) {
      setNotifications(res.notifications);
    }
    setAutoStartSignal((n) => n + 1);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Link
          href="/comprador/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-secondary hover:text-ocean"
        >
          <ArrowLeft className="h-4 w-4" /> Mis Rutas
        </Link>
        <Link
          href={`/comprador/ruta/${route.id}/comprar`}
          className="text-xs font-bold text-ocean underline decoration-mint"
        >
          Ver compra / Factura
        </Link>
      </div>

      {/* Progress & Start Route */}
      <Card className="space-y-3.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
              {zoneLabel}
            </p>
            <h1 className="text-lg font-extrabold text-ocean">
              Reparto y Entregas con PIN
            </h1>
          </div>
          <span className="price rounded-lg bg-appbg px-2.5 py-1 text-xs font-extrabold text-ocean">
            {completedCount} / {stops.length}
          </span>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-mint transition-all"
            style={{
              width:
                stops.length > 0
                  ? `${Math.round((completedCount / stops.length) * 100)}%`
                  : "0%",
            }}
          />
        </div>

        {route.status !== "en_ruta" && route.status !== "completada" && (
          <Button
            type="button"
            variant="dark"
            fullWidth
            size="lg"
            disabled={starting || stops.length === 0}
            onClick={handleStartRoute}
          >
            <Play className="h-4 w-4 text-mint" />
            {starting
              ? "Iniciando ruta..."
              : "Iniciar Ruta y notificar PIN a clientes"}
          </Button>
        )}

        {route.status === "completada" && (
          <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">
            <Truck className="h-4 w-4 text-emerald-600" />
            ¡Ruta completada! Todas las paradas fueron gestionadas.
          </div>
        )}

        {startError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-600">
            {startError}
          </div>
        )}
      </Card>

      <DriverLiveMap
        routeId={route.id}
        routeStatus={route.status}
        initialLat={route.current_lat ?? null}
        initialLng={route.current_lng ?? null}
        initialUpdatedAt={route.location_updated_at ?? null}
        autoStartSignal={autoStartSignal}
        stops={mapStops}
      />

      {/* WhatsApp Simulation Banners generated during route actions */}
      {notifications.length > 0 && (
        <div className="space-y-2.5">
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

      {/* Stops List */}
      {stops.length === 0 ? (
        <Card className="text-center text-xs text-secondary">
          Esta ruta aún no tiene pedidos asignados por el administrador.
        </Card>
      ) : (
        <div className="space-y-3">
          {stops.map((stop) => (
            <StopCard
              key={stop.order.id}
              userId={userId}
              routeId={route.id}
              stop={stop}
              onNavigate={(target) => setNavTarget(target)}
              onNotification={(n) => setNotifications((prev) => [n, ...prev])}
            />
          ))}
        </div>
      )}

      {navTarget && (
        <DriverNavigationOverlay
          open={Boolean(navTarget)}
          onClose={() => setNavTarget(null)}
          destination={{
            lat: navTarget.lat,
            lng: navTarget.lng,
            label: navTarget.label,
            clientName: navTarget.clientName,
          }}
          mode="live"
          routeId={route.id}
          onSubmitPin={async (pin) => {
            const res = await completeDeliveryAction({
              routeId: route.id,
              orderId: navTarget.orderId,
              pin,
              bottlesDelivered: navTarget.expectedBottles,
              bottlesReturned: navTarget.expectedBottles,
            });
            if (!res.ok) {
              return {
                ok: false,
                error: res.error || "No se pudo confirmar la entrega.",
              };
            }
            if (res.notification) {
              setNotifications((prev) => [res.notification!, ...prev]);
            }
            setNavTarget(null);
            router.refresh();
            return { ok: true };
          }}
        />
      )}
    </div>
  );
}
