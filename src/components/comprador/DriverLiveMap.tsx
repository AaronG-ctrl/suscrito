"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Crosshair, Navigation, Pause, Radio } from "lucide-react";
import { computeBearingDeg, formatRelativeAge, haversineKm } from "@/lib/geo";
import {
  CARTO_TILE_OPTIONS,
  driverArrowHtml,
  getCartoTileUrl,
  stopPinHtml,
  useDocumentDark,
} from "@/lib/mapStyle";
import type { OrderStatus, RouteStatus } from "@/types/database";

export interface DriverMapStop {
  orderId: string;
  index: number;
  clientName: string;
  address: string;
  status: OrderStatus;
  lat: number | null;
  lng: number | null;
}

interface DriverLiveMapProps {
  routeId: string;
  routeStatus: RouteStatus;
  initialLat: number | null;
  initialLng: number | null;
  initialUpdatedAt: string | null;
  autoStartSignal?: number;
  stops: DriverMapStop[];
}

const DEFAULT_CENTER: [number, number] = [10.4835, -66.9065];

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function DriverLiveMap({
  routeId,
  routeStatus,
  initialLat,
  initialLng,
  initialUpdatedAt,
  autoStartSignal = 0,
  stops,
}: DriverLiveMapProps) {
  const isDark = useDocumentDark();
  const [tracking, setTracking] = useState(routeStatus === "en_ruta");
  const [driverPos, setDriverPos] = useState<{ lat: number; lng: number } | null>(
    initialLat != null && initialLng != null
      ? { lat: initialLat, lng: initialLng }
      : null
  );
  const [heading, setHeading] = useState(0);
  const [updatedAt, setUpdatedAt] = useState<string | null>(initialUpdatedAt);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const driverMarkerRef = useRef<L.Marker | null>(null);
  const stopMarkersRef = useRef<L.Marker[]>([]);
  const prevPosRef = useRef<{ lat: number; lng: number } | null>(null);
  const hasFittedRef = useRef(false);
  const lastPostMsRef = useRef(0);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  const stopsWithCoords = useMemo(
    () =>
      stops.filter(
        (s): s is DriverMapStop & { lat: number; lng: number } =>
          s.lat != null && s.lng != null
      ),
    [stops]
  );

  useEffect(() => {
    if (autoStartSignal > 0 && routeStatus !== "completada") {
      setTracking(true);
    }
  }, [autoStartSignal, routeStatus]);

  useEffect(() => {
    if (routeStatus === "completada") {
      setTracking(false);
    }
  }, [routeStatus]);

  useEffect(() => {
    if (!updatedAt) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, [updatedAt]);

  // Initialize CARTO minimalista map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const firstStop = stopsWithCoords[0];
    const center: [number, number] = driverPos
      ? [driverPos.lat, driverPos.lng]
      : firstStop
      ? [firstStop.lat, firstStop.lng]
      : DEFAULT_CENTER;

    const map = L.map(mapContainerRef.current, {
      center,
      zoom: 15,
      zoomControl: false,
    });

    tileLayerRef.current = L.tileLayer(
      getCartoTileUrl(isDark),
      CARTO_TILE_OPTIONS
    ).addTo(map);

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      driverMarkerRef.current = null;
      stopMarkersRef.current = [];
      hasFittedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) tileLayerRef.current.remove();
    tileLayerRef.current = L.tileLayer(
      getCartoTileUrl(isDark),
      CARTO_TILE_OPTIONS
    ).addTo(map);
  }, [isDark]);

  // Render clean stop markers (zero external links)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    stopMarkersRef.current.forEach((m) => m.remove());
    stopMarkersRef.current = [];

    const boundsPoints: Array<[number, number]> = [];

    stopsWithCoords.forEach((stop) => {
      const isDone = stop.status === "ENTREGADO" || stop.status === "AUSENTE";
      const icon = L.divIcon({
        className: "",
        html: stopPinHtml(stop.index, isDone),
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      const popupHtml = `<div style="font-size:12px;line-height:1.4;min-width:140px;">
        <strong style="color:#0A2540;">#${stop.index} ${escapeHtml(stop.clientName)}</strong><br/>
        <span style="color:#425466;">${escapeHtml(stop.address)}</span>
      </div>`;

      const marker = L.marker([stop.lat, stop.lng], { icon })
        .addTo(map)
        .bindPopup(popupHtml);

      stopMarkersRef.current.push(marker);
      boundsPoints.push([stop.lat, stop.lng]);
    });

    if (driverPos) {
      boundsPoints.push([driverPos.lat, driverPos.lng]);
    }

    if (!hasFittedRef.current && boundsPoints.length > 0) {
      if (boundsPoints.length === 1) {
        map.setView(boundsPoints[0], 16);
      } else {
        map.fitBounds(L.latLngBounds(boundsPoints), { padding: [36, 36], maxZoom: 16 });
      }
      hasFittedRef.current = true;
    }
  }, [stopsWithCoords, driverPos]);

  // Update directional driver arrow marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !driverPos) return;

    const icon = L.divIcon({
      className: "",
      html: driverArrowHtml(heading),
      iconSize: [38, 38],
      iconAnchor: [19, 19],
    });

    if (!driverMarkerRef.current) {
      driverMarkerRef.current = L.marker([driverPos.lat, driverPos.lng], {
        icon,
        zIndexOffset: 500,
      }).addTo(map);
    } else {
      driverMarkerRef.current.setLatLng([driverPos.lat, driverPos.lng]);
      driverMarkerRef.current.setIcon(icon);
    }
  }, [driverPos, heading]);

  const postLocation = useCallback(
    async (lat: number, lng: number) => {
      try {
        const res = await fetch(`/api/routes/${routeId}/location`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lat, lng }),
        });
        if (res.ok) {
          const data = (await res.json()) as { updatedAt?: string };
          setUpdatedAt(data.updatedAt ?? new Date().toISOString());
          setNowMs(Date.now());
          setGpsError(null);
        }
      } catch {
        // Silent retry on next fix
      }
    },
    [routeId]
  );

  useEffect(() => {
    if (!tracking || routeStatus === "completada") return;

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsError("Tu navegador no soporta GPS en vivo.");
      setTracking(false);
      return;
    }

    let cancelled = false;

    async function acquireWakeLock() {
      try {
        if ("wakeLock" in navigator && !wakeLockRef.current) {
          wakeLockRef.current = await navigator.wakeLock.request("screen");
        }
      } catch {
        // Wake lock optional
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

        if (typeof pos.coords.heading === "number" && Number.isFinite(pos.coords.heading)) {
          setHeading(pos.coords.heading);
        } else if (prevPosRef.current) {
          if (haversineKm(prevPosRef.current, nextPos) > 0.008) {
            setHeading(computeBearingDeg(prevPosRef.current, nextPos));
          }
        }
        prevPosRef.current = nextPos;
        setDriverPos(nextPos);

        const now = Date.now();
        if (now - lastPostMsRef.current >= 5000) {
          lastPostMsRef.current = now;
          void postLocation(nextPos.lat, nextPos.lng);
        }
      },
      (err) => {
        if (cancelled) return;
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError("Activa el permiso de ubicación en tu teléfono para compartir tu ruta.");
          setTracking(false);
        } else {
          setGpsError("Buscando señal GPS...");
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 5000,
        timeout: 15000,
      }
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
  }, [tracking, routeStatus, postLocation]);

  function handleRecenter() {
    const map = mapRef.current;
    if (!map) return;

    const pts: Array<[number, number]> = stopsWithCoords.map((s) => [s.lat, s.lng]);
    if (driverPos) pts.push([driverPos.lat, driverPos.lng]);

    if (pts.length === 1) {
      map.setView(pts[0], 16, { animate: true });
    } else if (pts.length > 1) {
      map.fitBounds(L.latLngBounds(pts), { padding: [36, 36], maxZoom: 16 });
    }
  }

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#111b2e]">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2.5 dark:border-slate-800">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`h-2.5 w-2.5 shrink-0 rounded-full ${
              tracking ? "animate-pulse bg-mint" : "bg-slate-300 dark:bg-slate-600"
            }`}
          />
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-ocean dark:text-slate-100">
              {tracking ? "GPS en vivo activo" : "GPS en pausa"}
            </p>
            <p className="truncate text-[11px] text-secondary dark:text-slate-400">
              {updatedAt
                ? `Última señal ${formatRelativeAge(updatedAt, nowMs)}`
                : "Los clientes ven tu recorrido en tiempo real"}
            </p>
          </div>
        </div>

        {routeStatus !== "completada" && (
          <button
            type="button"
            onClick={() => {
              setGpsError(null);
              lastPostMsRef.current = 0;
              setTracking((prev) => !prev);
            }}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
              tracking
                ? "border border-slate-200 bg-appbg text-ocean hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                : "bg-mint text-ink hover:bg-mint-hover"
            }`}
          >
            {tracking ? (
              <>
                <Pause className="h-3.5 w-3.5" />
                Pausar GPS
              </>
            ) : (
              <>
                <Radio className="h-3.5 w-3.5" />
                Activar GPS
              </>
            )}
          </button>
        )}
      </div>

      <div className="relative">
        <div ref={mapContainerRef} className="h-56 w-full bg-slate-100 dark:bg-slate-900" />
        <button
          type="button"
          onClick={handleRecenter}
          aria-label="Centrar mapa"
          className="absolute right-2.5 top-2.5 z-[400] flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white/95 text-ocean shadow-sm hover:bg-white dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100"
        >
          <Crosshair className="h-4 w-4" />
        </button>
      </div>

      {gpsError && (
        <div className="flex items-center gap-1.5 border-t border-amber-200 bg-amber-50 px-3.5 py-2 text-[11px] font-medium text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
          <Navigation className="h-3.5 w-3.5 shrink-0" />
          <span>{gpsError}</span>
        </div>
      )}
    </div>
  );
}
