"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  ArrowUp,
  CheckCircle2,
  CornerUpLeft,
  CornerUpRight,
  Crosshair,
  Flag,
  KeyRound,
  Minus,
  Navigation,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import {
  computeBearingDeg,
  distanceToPolylineKm,
  estimateEtaMinutes,
  formatArrivalClock,
  formatDistance,
  formatMeters,
  haversineKm,
  type StreetRouteResult,
  type StreetStep,
} from "@/lib/geo";
import {
  CARTO_TILE_OPTIONS,
  destinationPinHtml,
  driverArrowHtml,
  getCartoTileUrl,
  useDocumentDark,
} from "@/lib/mapStyle";

export interface DriverNavigationOverlayProps {
  open: boolean;
  onClose: () => void;
  destination: {
    lat: number;
    lng: number;
    label: string;
    clientName: string;
    bottlesLabel?: string;
  };
  mode: "live" | "simulated";
  routeId?: string;
  externalDriverPos?: { lat: number; lng: number };
  externalHeading?: number;
  externalRoute?: StreetRouteResult | null;
  expectedDemoPin?: string;
  onSubmitPin?: (pin: string) => Promise<{ ok: boolean; error?: string }>;
  isDelivered?: boolean;
  simControls?: {
    running: boolean;
    speed: 1 | 2 | 4;
    onToggleRun: () => void;
    onReset: () => void;
    onChangeSpeed: (s: 1 | 2 | 4) => void;
  };
}

const DRIVING_ZOOM = 18.5;

function ManeuverIcon({
  type,
  modifier,
}: {
  type: string;
  modifier: string;
}) {
  if (type === "arrive") return <Flag className="h-7 w-7 text-mint" />;
  if (type === "uturn" || modifier.includes("uturn")) {
    return <RotateCcw className="h-7 w-7 text-mint" />;
  }
  if (modifier.includes("left")) {
    return <CornerUpLeft className="h-7 w-7 text-mint" />;
  }
  if (modifier.includes("right")) {
    return <CornerUpRight className="h-7 w-7 text-mint" />;
  }
  return <ArrowUp className="h-7 w-7 text-mint" />;
}

export function DriverNavigationOverlay({
  open,
  onClose,
  destination,
  mode,
  routeId,
  externalDriverPos,
  externalHeading,
  externalRoute,
  expectedDemoPin,
  onSubmitPin,
  isDelivered = false,
  simControls,
}: DriverNavigationOverlayProps) {
  const isDark = useDocumentDark();
  const [livePos, setLivePos] = useState<{ lat: number; lng: number } | null>(
    externalDriverPos ?? null
  );
  const [liveHeading, setLiveHeading] = useState<number>(externalHeading ?? 0);
  const [liveRoute, setLiveRoute] = useState<StreetRouteResult | null>(
    externalRoute ?? null
  );
  const [followCamera, setFollowCamera] = useState(true);
  const [mapRotationDeg, setMapRotationDeg] = useState<number>(() =>
    typeof externalHeading === "number" ? -externalHeading : 0
  );
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);

  const [pinSheetOpen, setPinSheetOpen] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [submittingPin, setSubmittingPin] = useState(false);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const routeCasingRef = useRef<L.Polyline | null>(null);
  const routeLineRef = useRef<L.Polyline | null>(null);
  const destMarkerRef = useRef<L.Marker | null>(null);
  const driverMarkerRef = useRef<L.Marker | null>(null);
  const prevPosRef = useRef<{ lat: number; lng: number } | null>(null);
  const lastPostMsRef = useRef(0);
  const lastRouteFetchMsRef = useRef(0);
  const lastSpokenRef = useRef<string>("");
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const rotationRef = useRef<number>(
    typeof externalHeading === "number" ? -externalHeading : 0
  );

  const activeDriverPos =
    mode === "simulated" ? externalDriverPos ?? livePos : livePos;
  const activeHeading =
    mode === "simulated" && typeof externalHeading === "number"
      ? externalHeading
      : liveHeading;
  const activeRoute =
    mode === "simulated" && externalRoute ? externalRoute : liveRoute;

  // Heading-Up: alinear el vehículo mirando hacia arriba cuando Auto está activo; volver a Norte arriba al arrastrar manualmente
  useEffect(() => {
    if (!open) return;
    const target = followCamera ? -activeHeading : 0;
    const current = rotationRef.current;
    const delta = ((((target - current) % 360) + 540) % 360) - 180;
    const next = current + delta;
    rotationRef.current = next;
    setMapRotationDeg(next);
  }, [open, followCamera, activeHeading]);

  const fetchStreetRoute = useCallback(
    async (from: { lat: number; lng: number }) => {
      try {
        const res = await fetch(
          `/api/geo/route?fromLat=${from.lat}&fromLng=${from.lng}&toLat=${destination.lat}&toLng=${destination.lng}`
        );
        if (!res.ok) return;
        const data = (await res.json()) as StreetRouteResult;
        if (data.points?.length >= 2) {
          setLiveRoute(data);
        }
      } catch {
        // Keep current route line if transient failure
      }
    },
    [destination.lat, destination.lng]
  );

  // Initialize full-screen CARTO map when overlay opens
  useEffect(() => {
    if (!open || !mapContainerRef.current || mapRef.current) return;

    const initialCenter: [number, number] = activeDriverPos
      ? [activeDriverPos.lat, activeDriverPos.lng]
      : [destination.lat, destination.lng];

    const map = L.map(mapContainerRef.current, {
      center: initialCenter,
      zoom: DRIVING_ZOOM,
      zoomControl: false,
      attributionControl: false,
      dragging: true,
      touchZoom: true,
      scrollWheelZoom: true,
      doubleClickZoom: true,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      bounceAtZoomLimits: false,
    });

    tileLayerRef.current = L.tileLayer(
      getCartoTileUrl(isDark),
      CARTO_TILE_OPTIONS
    ).addTo(map);

    destMarkerRef.current = L.marker([destination.lat, destination.lng], {
      icon: L.divIcon({
        className: "",
        html: destinationPinHtml(),
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      }),
    }).addTo(map);

    map.on("dragstart", () => {
      setFollowCamera(false);
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      routeCasingRef.current = null;
      routeLineRef.current = null;
      destMarkerRef.current = null;
      driverMarkerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Swap CARTO tiles seamlessly on dark/light toggle
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      tileLayerRef.current.remove();
    }
    tileLayerRef.current = L.tileLayer(
      getCartoTileUrl(isDark),
      CARTO_TILE_OPTIONS
    ).addTo(map);
  }, [isDark]);

  // Live mode GPS + WakeLock + off-route recalculation
  useEffect(() => {
    if (!open || mode !== "live") return;

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsStatus("Tu teléfono no soporta GPS en vivo.");
      return;
    }

    let cancelled = false;

    async function acquireWakeLock() {
      try {
        if ("wakeLock" in navigator && !wakeLockRef.current) {
          wakeLockRef.current = await navigator.wakeLock.request("screen");
        }
      } catch {
        // Optional on unsupported browsers
      }
    }
    void acquireWakeLock();

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible" && !cancelled) {
        void acquireWakeLock();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (cancelled) return;
        const nextPos = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setGpsStatus(null);

        if (typeof pos.coords.heading === "number" && Number.isFinite(pos.coords.heading)) {
          setLiveHeading(pos.coords.heading);
        } else if (prevPosRef.current) {
          const movedKm = haversineKm(prevPosRef.current, nextPos);
          if (movedKm > 0.008) {
            setLiveHeading(computeBearingDeg(prevPosRef.current, nextPos));
          }
        }
        prevPosRef.current = nextPos;
        setLivePos(nextPos);

        const now = Date.now();
        if (routeId && now - lastPostMsRef.current >= 5000) {
          lastPostMsRef.current = now;
          void fetch(`/api/routes/${routeId}/location`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(nextPos),
          }).catch(() => {});
        }

        const offRoute =
          !liveRoute || distanceToPolylineKm(nextPos, liveRoute.points) > 0.06;
        if (offRoute && now - lastRouteFetchMsRef.current >= 15000) {
          lastRouteFetchMsRef.current = now;
          void fetchStreetRoute(nextPos);
        }
      },
      (err) => {
        if (cancelled) return;
        setGpsStatus(
          err.code === err.PERMISSION_DENIED
            ? "Activa el permiso de ubicación para guiarte."
            : "Buscando señal GPS..."
        );
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 }
    );

    return () => {
      cancelled = true;
      navigator.geolocation.clearWatch(watchId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
  }, [open, mode, routeId, liveRoute, fetchStreetRoute]);

  // Draw route polyline
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const pts: Array<[number, number]> =
      activeRoute?.points && activeRoute.points.length >= 2
        ? activeRoute.points
        : activeDriverPos
        ? [
            [activeDriverPos.lat, activeDriverPos.lng],
            [destination.lat, destination.lng],
          ]
        : [];

    if (pts.length < 2) return;

    if (routeCasingRef.current) routeCasingRef.current.remove();
    if (routeLineRef.current) routeLineRef.current.remove();

    routeCasingRef.current = L.polyline(pts, {
      color: isDark ? "#052e2b" : "#0A2540",
      weight: 8,
      opacity: isDark ? 0.85 : 0.25,
      lineCap: "round",
      lineJoin: "round",
    }).addTo(map);

    routeLineRef.current = L.polyline(pts, {
      color: "#00D4B2",
      weight: 5,
      opacity: 0.95,
      lineCap: "round",
      lineJoin: "round",
    }).addTo(map);
  }, [activeRoute, activeDriverPos, destination.lat, destination.lng, isDark]);

  // Update directional driver marker & follow camera
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !activeDriverPos) return;

    const icon = L.divIcon({
      className: "",
      html: driverArrowHtml(activeHeading),
      iconSize: [38, 38],
      iconAnchor: [19, 19],
    });

    if (!driverMarkerRef.current) {
      driverMarkerRef.current = L.marker(
        [activeDriverPos.lat, activeDriverPos.lng],
        { icon, zIndexOffset: 600 }
      ).addTo(map);
    } else {
      driverMarkerRef.current.setLatLng([activeDriverPos.lat, activeDriverPos.lng]);
      driverMarkerRef.current.setIcon(icon);
    }

    if (followCamera) {
      map.panTo([activeDriverPos.lat, activeDriverPos.lng], {
        animate: true,
        duration: 0.35,
      });
    }
  }, [activeDriverPos, activeHeading, followCamera]);

  // Compute remaining distance, ETA & upcoming turn step
  const navState = useMemo(() => {
    const remainingKm = activeDriverPos
      ? haversineKm(activeDriverPos, destination)
      : (activeRoute?.distanceMeters ?? 0) / 1000;
    const arrived = remainingKm < 0.05;

    const etaMinutes = arrived
      ? 1
      : activeRoute && activeRoute.distanceMeters > 0
      ? Math.max(
          1,
          Math.round(
            (remainingKm / (activeRoute.distanceMeters / 1000)) *
              activeRoute.etaMinutes
          )
        )
      : estimateEtaMinutes(remainingKm);

    const steps = activeRoute?.steps ?? [];
    let currentStep: StreetStep | null = null;
    let nextStep: StreetStep | null = null;
    let stepDistanceMeters = Math.round(remainingKm * 1000);

    if (arrived || steps.length === 0) {
      currentStep = {
        instruction: arrived
          ? "Llegaste a la puerta del cliente"
          : "Dirígete hacia el punto de entrega",
        maneuverType: arrived ? "arrive" : "depart",
        modifier: "straight",
        streetName: "",
        distanceMeters: stepDistanceMeters,
        durationSeconds: etaMinutes * 60,
        location: [destination.lat, destination.lng],
      };
    } else if (activeDriverPos) {
      // Find nearest upcoming step along route
      let closestIdx = 0;
      let closestDist = Infinity;
      for (let i = 0; i < steps.length; i++) {
        const d = haversineKm(activeDriverPos, {
          lat: steps[i].location[0],
          lng: steps[i].location[1],
        });
        if (d < closestDist) {
          closestDist = d;
          closestIdx = i;
        }
      }
      const upcomingIdx =
        closestIdx < steps.length - 1 ? closestIdx + 1 : closestIdx;
      currentStep = steps[upcomingIdx];
      nextStep =
        upcomingIdx + 1 < steps.length ? steps[upcomingIdx + 1] : null;
      stepDistanceMeters = Math.round(
        haversineKm(activeDriverPos, {
          lat: currentStep.location[0],
          lng: currentStep.location[1],
        }) * 1000
      );
    }

    return {
      remainingKm,
      etaMinutes,
      arrived,
      currentStep,
      nextStep,
      stepDistanceMeters,
    };
  }, [activeDriverPos, activeRoute, destination]);

  // Optional Spanish voice guidance when instruction changes
  useEffect(() => {
    if (!open || !voiceEnabled || !navState.currentStep) return;
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;

    const text =
      navState.stepDistanceMeters > 40 && navState.currentStep.maneuverType !== "arrive"
        ? `En ${formatMeters(navState.stepDistanceMeters)}, ${navState.currentStep.instruction}`
        : navState.currentStep.instruction;

    if (lastSpokenRef.current === navState.currentStep.instruction) return;
    lastSpokenRef.current = navState.currentStep.instruction;

    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "es-ES";
    utter.rate = 1.05;
    window.speechSynthesis.speak(utter);
  }, [open, voiceEnabled, navState.currentStep, navState.stepDistanceMeters]);

  useEffect(() => {
    if (!open && typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      lastSpokenRef.current = "";
    }
  }, [open]);

  if (!open) return null;

  async function handlePinSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPinError(null);

    if (pinInput.trim().length !== 4) {
      setPinError("Ingresa el PIN de 4 dígitos.");
      return;
    }

    if (onSubmitPin) {
      setSubmittingPin(true);
      const res = await onSubmitPin(pinInput.trim());
      setSubmittingPin(false);
      if (!res.ok) {
        setPinError(res.error || "PIN incorrecto.");
        return;
      }
      setPinSheetOpen(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[900] flex h-dvh w-screen flex-col overflow-hidden bg-[#090F1A]">
      {/* Mapa pantalla completa minimalista con rotación Heading-Up */}
      <div
        className="absolute left-1/2 top-1/2 z-0 h-[150vmax] w-[150vmax]"
        style={{
          transform: `translate(-50%, -50%) rotate(${mapRotationDeg}deg)`,
          transition: "transform 320ms linear",
          willChange: "transform",
        }}
      >
        <div ref={mapContainerRef} className="h-full w-full" />
      </div>

      {/* Banner superior giro a giro (estilo Uber / Google Maps) */}
      <div className="pointer-events-none relative z-[500] mx-3 mt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="pointer-events-auto rounded-2xl border border-white/10 bg-[#0A2540]/95 px-4 py-3.5 text-white shadow-2xl backdrop-blur-md">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10">
              <ManeuverIcon
                type={navState.currentStep?.maneuverType ?? "continue"}
                modifier={navState.currentStep?.modifier ?? "straight"}
              />
            </div>
            <div className="min-w-0 flex-1">
              {!navState.arrived && (
                <p className="price text-xs font-bold uppercase tracking-wider text-mint">
                  en {formatMeters(navState.stepDistanceMeters)}
                </p>
              )}
              <p className="line-clamp-2 text-base font-extrabold leading-snug text-white">
                {navState.currentStep?.instruction ?? "Calculando ruta..."}
              </p>
            </div>
          </div>

          {navState.nextStep && !navState.arrived && (
            <div className="mt-2.5 flex items-center gap-2 border-t border-white/10 pt-2 text-xs text-white/70">
              <span className="font-semibold text-white/90">Luego:</span>
              <span className="truncate">{navState.nextStep.instruction}</span>
            </div>
          )}

          {gpsStatus && (
            <p className="mt-2 text-[11px] font-medium text-amber-300">
              {gpsStatus}
            </p>
          )}
        </div>
      </div>

      {/* Controles flotantes derechos (Voz y Centrar — 100% dentro de Suscrito) */}
      <div className="pointer-events-none relative z-[500] mt-3 flex justify-end px-3">
        <div className="pointer-events-auto flex flex-col gap-2">
          <button
            type="button"
            onClick={() => {
              const next = !voiceEnabled;
              setVoiceEnabled(next);
              if (!next && "speechSynthesis" in window) {
                window.speechSynthesis.cancel();
              }
            }}
            aria-label={voiceEnabled ? "Silenciar voz guía" : "Activar voz guía"}
            className={`flex h-11 w-11 items-center justify-center rounded-full border shadow-lg backdrop-blur-md transition-colors ${
              voiceEnabled
                ? "border-mint bg-mint text-ink"
                : "border-slate-200/80 bg-white/95 text-ocean dark:border-slate-700 dark:bg-[#111b2e]/95 dark:text-slate-100"
            }`}
          >
            {voiceEnabled ? (
              <Volume2 className="h-5 w-5" />
            ) : (
              <VolumeX className="h-5 w-5" />
            )}
          </button>

          <div className="flex flex-col overflow-hidden rounded-full border border-slate-200/80 bg-white/95 shadow-lg backdrop-blur-md dark:border-slate-700 dark:bg-[#111b2e]/95">
            <button
              type="button"
              onClick={() => mapRef.current?.zoomIn(0.75)}
              aria-label="Acercar zoom"
              className="flex h-10 w-11 items-center justify-center border-b border-slate-200/70 text-ocean hover:bg-slate-100 dark:border-slate-700/70 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => mapRef.current?.zoomOut(0.75)}
              aria-label="Alejar zoom"
              className="flex h-10 w-11 items-center justify-center text-ocean hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <Minus className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Tarjeta inferior compacta (Atribución fija + Botón Auto/Centrar + ETA + acción PIN + Salir) */}
      <div className="pointer-events-none relative z-[500] mx-3 mb-[max(0.85rem,env(safe-area-inset-bottom))] mt-auto space-y-2.5">
        <div className="flex items-end justify-between">
          <span className="rounded-md bg-black/45 px-1.5 py-0.5 text-[10px] font-medium text-white/75 backdrop-blur-sm">
            © Esri · OSM
          </span>
          <button
            type="button"
            onClick={() => {
              setFollowCamera(true);
              if (mapRef.current && activeDriverPos) {
                mapRef.current.setView(
                  [activeDriverPos.lat, activeDriverPos.lng],
                  DRIVING_ZOOM,
                  { animate: true }
                );
              }
            }}
            aria-label="Centrar y alinear GPS en modo automático"
            className={`pointer-events-auto inline-flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold shadow-lg backdrop-blur-md transition-all active:scale-95 ${
              followCamera
                ? "border-mint bg-mint text-ink"
                : "border-slate-200/80 bg-white/95 text-ocean dark:border-slate-700 dark:bg-[#111b2e]/95 dark:text-slate-100"
            }`}
          >
            {followCamera ? (
              <>
                <Navigation className="h-3.5 w-3.5" />
                <span>Auto</span>
              </>
            ) : (
              <>
                <Crosshair className="h-4 w-4" />
                <span>Centrar</span>
              </>
            )}
          </button>
        </div>

        <div className="pointer-events-auto space-y-3 rounded-2xl border border-slate-200/80 bg-white/95 p-4 shadow-2xl backdrop-blur-md dark:border-slate-800 dark:bg-[#111b2e]/95">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-baseline gap-2">
                <span className="price text-2xl font-extrabold text-emerald-600 dark:text-mint">
                  {navState.arrived ? "Llegaste" : `${navState.etaMinutes} min`}
                </span>
                <span className="price text-sm font-semibold text-secondary dark:text-slate-300">
                  · {formatDistance(navState.remainingKm)} · Llegada{" "}
                  {formatArrivalClock(navState.etaMinutes)}
                </span>
              </div>
              <p className="mt-0.5 truncate text-xs font-medium text-secondary dark:text-slate-400">
                <strong className="text-ocean dark:text-slate-100">
                  {destination.clientName}
                </strong>{" "}
                · {destination.label}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Salir de navegación"
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-appbg px-3 text-xs font-bold text-ocean hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <X className="h-3.5 w-3.5" />
              Salir
            </button>
          </div>

          {/* Controles compactos solo si está en modo simulador */}
          {simControls && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-appbg px-2.5 py-1.5 dark:bg-slate-900">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={simControls.onToggleRun}
                  className="inline-flex h-7 items-center gap-1 rounded-lg bg-mint px-2.5 text-[11px] font-bold text-ink"
                >
                  {simControls.running ? (
                    <>
                      <Pause className="h-3 w-3" /> Pausar
                    </>
                  ) : (
                    <>
                      <Play className="h-3 w-3" /> Seguir
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={simControls.onReset}
                  aria-label="Reiniciar simulación"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-ocean dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              </div>
              <div className="inline-flex gap-1 text-[11px] font-bold">
                {([1, 2, 4] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => simControls.onChangeSpeed(s)}
                    className={`rounded-md px-2 py-0.5 ${
                      simControls.speed === s
                        ? "bg-mint text-ink"
                        : "text-secondary"
                    }`}
                  >
                    {s}x
                  </button>
                ))}
              </div>
            </div>
          )}

          {isDelivered ? (
            <div className="flex h-12 items-center justify-center gap-2 rounded-xl bg-emerald-50 text-sm font-bold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              ¡Entrega completada!
            </div>
          ) : (
            onSubmitPin && (
              <Button
                type="button"
                fullWidth
                size="lg"
                onClick={() => {
                  setPinError(null);
                  setPinSheetOpen(true);
                }}
              >
                <KeyRound className="h-4 w-4" />
                Llegué · Ingresar PIN
              </Button>
            )
          )}
        </div>
      </div>

      {/* BottomSheet para confirmar PIN sin salir de navegación */}
      <BottomSheet
        open={pinSheetOpen}
        onClose={() => setPinSheetOpen(false)}
        title="Confirmar entrega con PIN"
        subtitle={
          expectedDemoPin
            ? `${destination.clientName} · PIN demo: ${expectedDemoPin}`
            : destination.clientName
        }
      >
        <form onSubmit={handlePinSubmit} className="space-y-4">
          <input
            type="text"
            inputMode="numeric"
            maxLength={4}
            placeholder={expectedDemoPin ?? "0000"}
            value={pinInput}
            onChange={(e) =>
              setPinInput(e.target.value.replace(/\D/g, "").slice(0, 4))
            }
            className="price h-14 w-full rounded-xl border border-slate-200 bg-appbg text-center text-2xl font-extrabold tracking-[0.35em] text-ocean focus:border-mint focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            autoFocus
          />

          {pinError && (
            <p className="text-center text-xs font-semibold text-red-600">
              {pinError}
            </p>
          )}

          <Button type="submit" fullWidth size="lg" disabled={submittingPin}>
            <CheckCircle2 className="h-4 w-4" />
            {submittingPin ? "Confirmando..." : "Confirmar entrega"}
          </Button>
        </form>
      </BottomSheet>
    </div>
  );
}
