"use client";

import React, { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  MapPin,
  Navigation,
  Pause,
  Play,
  Radio,
  RotateCcw,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  computeBearingDeg,
  estimateEtaMinutes,
  formatDistance,
  haversineKm,
  type StreetRouteResult,
} from "@/lib/geo";

const AdminGpsDemoMap = dynamic(
  () =>
    import("@/components/admin/AdminGpsDemoMap").then(
      (mod) => mod.AdminGpsDemoMap
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-60 items-center justify-center bg-slate-100 text-xs text-secondary dark:bg-slate-900">
        Cargando mapa...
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

const ORIGIN = {
  lat: 10.48378,
  lng: -66.89517,
  label: "Estación Metro Los Símbolos",
};

const DESTINATION = {
  lat: 10.48415,
  lng: -66.90785,
  label: "Terrazas de las Acacias",
};

const FALLBACK_WAYPOINTS: Array<[number, number]> = [
  [10.48378, -66.89517],
  [10.48435, -66.8966],
  [10.48495, -66.89885],
  [10.4854, -66.90115],
  [10.48565, -66.9032],
  [10.48605, -66.9056],
  [10.4852, -66.9071],
  [10.48415, -66.90785],
];

const DEMO_PIN = "4829";

function interpolatePolyline(
  points: Array<[number, number]>,
  t: number
): { lat: number; lng: number; heading: number } {
  const clamped = Math.max(0, Math.min(1, t));
  if (points.length < 2) {
    return { lat: ORIGIN.lat, lng: ORIGIN.lng, heading: 270 };
  }

  const segLengths: number[] = [];
  let totalLen = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const d = haversineKm(
      { lat: points[i][0], lng: points[i][1] },
      { lat: points[i + 1][0], lng: points[i + 1][1] }
    );
    segLengths.push(d);
    totalLen += d;
  }

  if (totalLen === 0) {
    return { lat: points[0][0], lng: points[0][1], heading: 270 };
  }

  let targetDist = clamped * totalLen;
  for (let i = 0; i < segLengths.length; i++) {
    const segLen = segLengths[i];
    if (targetDist <= segLen || i === segLengths.length - 1) {
      const localT = segLen > 0 ? Math.min(1, targetDist / segLen) : 0;
      const a = { lat: points[i][0], lng: points[i][1] };
      const b = { lat: points[i + 1][0], lng: points[i + 1][1] };
      return {
        lat: a.lat + (b.lat - a.lat) * localT,
        lng: a.lng + (b.lng - a.lng) * localT,
        heading: computeBearingDeg(a, b),
      };
    }
    targetDist -= segLen;
  }

  const n = points.length;
  return {
    lat: points[n - 1][0],
    lng: points[n - 1][1],
    heading: computeBearingDeg(
      { lat: points[n - 2][0], lng: points[n - 2][1] },
      { lat: points[n - 1][0], lng: points[n - 1][1] }
    ),
  };
}

export function AdminGpsDemoClient() {
  const [viewMode, setViewMode] = useState<"conductor" | "cliente">("conductor");
  const [navOverlayOpen, setNavOverlayOpen] = useState(false);
  const [running, setRunning] = useState(true);
  const [speed, setSpeed] = useState<1 | 2 | 4>(1);
  const [progress, setProgress] = useState(0);
  const [useRealGps, setUseRealGps] = useState(false);
  const [realPos, setRealPos] = useState<{
    lat: number;
    lng: number;
    heading: number;
  } | null>(null);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);
  const [streetRoute, setStreetRoute] = useState<StreetRouteResult>({
    points: FALLBACK_WAYPOINTS,
    distanceMeters: 1840,
    durationSeconds: 240,
    etaMinutes: 6,
    steps: [
      {
        instruction: "Sal desde Estación Metro Los Símbolos",
        maneuverType: "depart",
        modifier: "straight",
        streetName: "Av. Los Ilustres",
        distanceMeters: 350,
        durationSeconds: 45,
        location: FALLBACK_WAYPOINTS[0],
      },
      {
        instruction: "Continúa por Av. Presidente Medina (Av. Victoria)",
        maneuverType: "continue",
        modifier: "straight",
        streetName: "Av. Presidente Medina",
        distanceMeters: 950,
        durationSeconds: 120,
        location: FALLBACK_WAYPOINTS[3],
      },
      {
        instruction: "Gira hacia Terrazas de las Acacias",
        maneuverType: "turn",
        modifier: "left",
        streetName: "Terrazas de las Acacias",
        distanceMeters: 420,
        durationSeconds: 60,
        location: FALLBACK_WAYPOINTS[6],
      },
      {
        instruction: "Llegaste a tu destino",
        maneuverType: "arrive",
        modifier: "straight",
        streetName: "Terrazas de las Acacias",
        distanceMeters: 0,
        durationSeconds: 0,
        location: FALLBACK_WAYPOINTS[7],
      },
    ],
    fallback: true,
  });

  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [delivered, setDelivered] = useState(false);

  // Fetch exact Caracas street route via /api/geo/route
  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch(
          `/api/geo/route?fromLat=${ORIGIN.lat}&fromLng=${ORIGIN.lng}&toLat=${DESTINATION.lat}&toLng=${DESTINATION.lng}`
        );
        if (!res.ok) return;
        const json = (await res.json()) as StreetRouteResult;
        if (json.points?.length >= 2) {
          setStreetRoute(json);
        }
      } catch {
        // Fallback street waypoints stay active
      }
    })();
  }, []);

  // Simulation timer
  useEffect(() => {
    if (!running || useRealGps || delivered) return;
    const stepPerTick = (0.25 / 32) * speed;
    const id = window.setInterval(() => {
      setProgress((prev) => {
        const next = prev + stepPerTick;
        if (next >= 1) {
          setRunning(false);
          return 1;
        }
        return next;
      });
    }, 250);
    return () => window.clearInterval(id);
  }, [running, speed, useRealGps, delivered]);

  // Optional real phone GPS
  useEffect(() => {
    if (!useRealGps) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsNotice("Tu navegador no soporta geolocalización.");
      setUseRealGps(false);
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setRealPos((prev) => {
          const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          const h =
            typeof pos.coords.heading === "number" &&
            Number.isFinite(pos.coords.heading)
              ? pos.coords.heading
              : prev
              ? computeBearingDeg(prev, next)
              : computeBearingDeg(next, DESTINATION);
          return { ...next, heading: h };
        });
        setGpsNotice(null);
      },
      (err) => {
        setGpsNotice(
          err.code === err.PERMISSION_DENIED
            ? "Activa el permiso de ubicación para probar con tu GPS real."
            : "Buscando señal GPS real..."
        );
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 12000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [useRealGps]);

  const driverSample = useMemo(() => {
    if (useRealGps && realPos) return realPos;
    return interpolatePolyline(streetRoute.points, progress);
  }, [useRealGps, realPos, streetRoute.points, progress]);

  const distKm = useMemo(
    () => haversineKm(driverSample, DESTINATION),
    [driverSample]
  );
  const etaMin = estimateEtaMinutes(distKm);
  const arrived = progress >= 0.99 || distKm < 0.05;

  function handleReset() {
    setProgress(0);
    setDelivered(false);
    setPinInput("");
    setPinError(null);
    setUseRealGps(false);
    setRunning(true);
  }

  async function validatePin(pin: string): Promise<{ ok: boolean; error?: string }> {
    if (pin.trim() !== DEMO_PIN) {
      return {
        ok: false,
        error: `PIN incorrecto. En esta demo el PIN es ${DEMO_PIN}.`,
      };
    }
    setDelivered(true);
    setRunning(false);
    setProgress(1);
    return { ok: true };
  }

  async function handleCompleteInline(e: React.FormEvent) {
    e.preventDefault();
    setPinError(null);
    const res = await validatePin(pinInput);
    if (!res.ok) setPinError(res.error ?? "PIN incorrecto");
  }

  return (
    <div className="space-y-4 pb-4">
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/admin/dashboard?tab=rutas"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-secondary hover:text-ocean"
        >
          <ArrowLeft className="h-4 w-4" /> Volver a Rutas
        </Link>
        <Badge variant="ai">Demo · Calles reales</Badge>
      </div>

      {/* Selector Conductor / Cliente */}
      <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm dark:border-slate-800 dark:bg-[#111b2e]">
        <button
          type="button"
          onClick={() => setViewMode("conductor")}
          className={`flex-1 rounded-lg py-2 text-xs font-bold transition-colors ${
            viewMode === "conductor"
              ? "bg-ocean text-white"
              : "text-secondary hover:text-ocean"
          }`}
        >
          Vista Conductor
        </button>
        <button
          type="button"
          onClick={() => setViewMode("cliente")}
          className={`flex-1 rounded-lg py-2 text-xs font-bold transition-colors ${
            viewMode === "cliente"
              ? "bg-mint text-ink"
              : "text-secondary hover:text-ocean"
          }`}
        >
          Vista Cliente (Yummy)
        </button>
      </div>

      {/* Barra compacta de reproducción */}
      <Card padding="sm" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-extrabold text-ocean">
              Los Símbolos → Terrazas de las Acacias
            </p>
            <p className="price text-[11px] text-secondary">
              {formatDistance(distKm)} restantes · ~{etaMin} min
            </p>
          </div>
          <span className="price text-xs font-bold text-ocean">
            {useRealGps ? "GPS Real" : `${Math.round(progress * 100)}%`}
          </span>
        </div>

        {!useRealGps && (
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-mint transition-all duration-200"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {!useRealGps && (
              <button
                type="button"
                onClick={() => {
                  if (progress >= 1 || delivered) handleReset();
                  else setRunning((r) => !r);
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-mint px-3 text-xs font-bold text-ink hover:bg-mint-hover"
              >
                {running ? (
                  <>
                    <Pause className="h-3.5 w-3.5" /> Pausar
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" />{" "}
                    {progress >= 1 || delivered ? "Repetir" : "Iniciar"}
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={handleReset}
              aria-label="Reiniciar recorrido"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-ocean hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>

            {!useRealGps && (
              <div className="inline-flex rounded-lg border border-slate-200 bg-appbg p-0.5 text-[11px] font-bold">
                {([1, 2, 4] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSpeed(s)}
                    className={`rounded-md px-2 py-1 ${
                      speed === s ? "bg-white text-ocean shadow-sm" : "text-secondary"
                    }`}
                  >
                    {s}x
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setGpsNotice(null);
              setUseRealGps((prev) => !prev);
            }}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-bold transition-colors ${
              useRealGps
                ? "border-mint bg-mint-soft text-ocean"
                : "border-slate-200 bg-white text-secondary hover:text-ocean"
            }`}
          >
            <Radio className="h-3.5 w-3.5 text-mint-hover" />
            {useRealGps ? "GPS Real" : "Mi GPS real"}
          </button>
        </div>

        {gpsNotice && (
          <p className="text-[11px] font-medium text-amber-700">{gpsNotice}</p>
        )}
      </Card>

      {/* VISTA CONDUCTOR */}
      {viewMode === "conductor" && (
        <div className="animate-fade-in space-y-3">
          <Button
            type="button"
            fullWidth
            size="lg"
            onClick={() => setNavOverlayOpen(true)}
            className="h-12 rounded-xl text-sm font-extrabold"
          >
            <Navigation className="h-4 w-4" />
            Modo Conducción (Pantalla Completa)
          </Button>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#111b2e]">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2.5 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-mint" />
                <div>
                  <p className="text-xs font-bold text-ocean">
                    Mapa de ruta por calles
                  </p>
                  <p className="text-[11px] text-secondary">
                    Pulsa &quot;Modo Conducción&quot; para guía giro a giro en pantalla completa
                  </p>
                </div>
              </div>
              <Badge variant={delivered ? "success" : "ai"}>
                {delivered ? "Entregado" : "En ruta"}
              </Badge>
            </div>

            <AdminGpsDemoMap
              mode="conductor"
              origin={ORIGIN}
              destination={DESTINATION}
              pathPoints={streetRoute.points}
              driverPos={driverSample}
              heading={driverSample.heading}
              completed={delivered}
            />
          </div>

          <Card className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-ocean">
                  Parada #1 · Tu Casa (Prueba)
                </h2>
                <p className="mt-0.5 flex items-center gap-1 text-xs text-secondary">
                  <MapPin className="h-3.5 w-3.5 text-mint-hover" />
                  Terrazas de las Acacias · 2 botellones 20L
                </p>
              </div>
              <Badge variant={delivered ? "success" : "ai"}>
                {delivered ? "Entregado" : "En ruta"}
              </Badge>
            </div>

            {delivered ? (
              <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                Entrega confirmada con PIN {DEMO_PIN}.
              </div>
            ) : (
              <form
                onSubmit={handleCompleteInline}
                className="space-y-2.5 rounded-xl bg-appbg p-3"
              >
                <label className="flex items-center gap-1.5 text-xs font-bold text-ocean">
                  <KeyRound className="h-3.5 w-3.5 text-mint-hover" />
                  Validar entrega con PIN (usa {DEMO_PIN})
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    placeholder={DEMO_PIN}
                    value={pinInput}
                    onChange={(e) =>
                      setPinInput(e.target.value.replace(/\D/g, "").slice(0, 4))
                    }
                    className="price h-10 w-28 rounded-lg border border-slate-200 bg-white px-3 text-center text-base font-extrabold tracking-[0.2em] text-ocean"
                  />
                  <Button type="submit" fullWidth size="md">
                    Completar entrega
                  </Button>
                </div>
                {pinError && (
                  <p className="text-xs font-medium text-red-600">{pinError}</p>
                )}
              </form>
            )}
          </Card>
        </div>
      )}

      {/* VISTA CLIENTE (YUMMY) */}
      {viewMode === "cliente" && (
        <div className="animate-fade-in space-y-3 rounded-2xl bg-ocean p-4 text-white shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-mint" />
              <span className="text-xs font-bold uppercase tracking-wider text-mint">
                {delivered ? "Pedido entregado" : "Comprador en camino"}
              </span>
            </div>
            <Truck className="h-4 w-4 text-white/70" />
          </div>

          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-sm font-bold text-mint">
              C
            </div>
            <div className="text-xs">
              <p className="text-sm font-bold text-white">Carlos Repartidor (Demo)</p>
              <p className="text-white/75">
                Moto Bera SBR · Placa: <strong className="text-white">AB123CD</strong>
              </p>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-white/15 bg-[#071A2F]">
            <div className="flex items-center justify-between gap-2 px-3 py-2.5 text-xs">
              <div className="flex min-w-0 items-center gap-2">
                <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-mint" />
                <span className="truncate font-semibold text-white">
                  {delivered
                    ? "¡Entregado en tu puerta!"
                    : arrived
                    ? "¡Llegó a tu puerta!"
                    : `En camino · ~${etaMin} min (${formatDistance(distKm)})`}
                </span>
              </div>
              <span className="shrink-0 text-[11px] font-medium text-mint">
                ahora
              </span>
            </div>

            <AdminGpsDemoMap
              mode="cliente"
              origin={ORIGIN}
              destination={DESTINATION}
              pathPoints={streetRoute.points}
              driverPos={driverSample}
              heading={driverSample.heading}
              completed={delivered}
            />
          </div>

          <div className="flex items-center justify-between rounded-lg bg-white/10 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs text-white/80">
              <KeyRound className="h-4 w-4 text-mint" />
              <span>PIN único de entrega</span>
            </div>
            <span className="price text-2xl font-extrabold tracking-[0.22em] text-mint">
              {DEMO_PIN}
            </span>
          </div>
        </div>
      )}

      {/* Modo Conducción Pantalla Completa (100% dentro de Suscrito) */}
      <DriverNavigationOverlay
        open={navOverlayOpen}
        onClose={() => setNavOverlayOpen(false)}
        destination={{
          lat: DESTINATION.lat,
          lng: DESTINATION.lng,
          label: "Terrazas de las Acacias, Caracas",
          clientName: "Tu Casa (Demo)",
        }}
        mode="simulated"
        externalDriverPos={{ lat: driverSample.lat, lng: driverSample.lng }}
        externalHeading={driverSample.heading}
        externalRoute={streetRoute}
        expectedDemoPin={DEMO_PIN}
        onSubmitPin={validatePin}
        isDelivered={delivered}
        simControls={
          useRealGps
            ? undefined
            : {
                running,
                speed,
                onToggleRun: () => {
                  if (progress >= 1 || delivered) handleReset();
                  else setRunning((r) => !r);
                },
                onReset: handleReset,
                onChangeSpeed: setSpeed,
              }
        }
      />
    </div>
  );
}
