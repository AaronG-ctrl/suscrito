"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Crosshair } from "lucide-react";
import {
  computeBearingDeg,
  estimateEtaMinutes,
  formatDistance,
  formatRelativeAge,
  haversineKm,
  type StreetRouteResult,
} from "@/lib/geo";
import {
  CARTO_TILE_OPTIONS,
  destinationPinHtml,
  driverArrowHtml,
  getCartoTileUrl,
  useDocumentDark,
} from "@/lib/mapStyle";
import { createClient } from "@/lib/supabase/client";

interface LiveDeliveryMapProps {
  routeId: string;
  shopperName: string;
  initialLat: number | null;
  initialLng: number | null;
  initialUpdatedAt: string | null;
  clientLat: number | null;
  clientLng: number | null;
}

const DEFAULT_CENTER: [number, number] = [10.4835, -66.9065];

export function LiveDeliveryMap({
  routeId,
  shopperName,
  initialLat,
  initialLng,
  initialUpdatedAt,
  clientLat,
  clientLng,
}: LiveDeliveryMapProps) {
  const isDark = useDocumentDark();
  const [driverLat, setDriverLat] = useState<number | null>(initialLat);
  const [driverLng, setDriverLng] = useState<number | null>(initialLng);
  const [heading, setHeading] = useState<number>(0);
  const [streetRoute, setStreetRoute] = useState<StreetRouteResult | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(initialUpdatedAt);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const driverMarkerRef = useRef<L.Marker | null>(null);
  const clientMarkerRef = useRef<L.Marker | null>(null);
  const casingRef = useRef<L.Polyline | null>(null);
  const lineRef = useRef<L.Polyline | null>(null);
  const prevDriverRef = useRef<{ lat: number; lng: number } | null>(
    initialLat != null && initialLng != null
      ? { lat: initialLat, lng: initialLng }
      : null
  );
  const lastRouteOriginRef = useRef<{ lat: number; lng: number } | null>(null);
  const lastRouteFetchMsRef = useRef(0);
  const hasFittedRef = useRef(false);

  const applyDriverFix = useCallback(
    (lat: number, lng: number, updated: string | null) => {
      if (prevDriverRef.current) {
        const movedKm = haversineKm(prevDriverRef.current, { lat, lng });
        if (movedKm > 0.008) {
          setHeading(computeBearingDeg(prevDriverRef.current, { lat, lng }));
        }
      } else if (clientLat != null && clientLng != null) {
        setHeading(
          computeBearingDeg({ lat, lng }, { lat: clientLat, lng: clientLng })
        );
      }
      prevDriverRef.current = { lat, lng };
      setDriverLat(lat);
      setDriverLng(lng);
      if (updated) setUpdatedAt(updated);
      setNowMs(Date.now());
    },
    [clientLat, clientLng]
  );

  // Supabase Realtime subscription + 20s fallback poll
  useEffect(() => {
    const supabase = createClient();

    const channel = supabase
      .channel(`route-live-${routeId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "routes",
          filter: `id=eq.${routeId}`,
        },
        (payload) => {
          const row = payload.new as {
            current_lat?: number | null;
            current_lng?: number | null;
            location_updated_at?: string | null;
          };
          if (
            typeof row.current_lat === "number" &&
            typeof row.current_lng === "number"
          ) {
            applyDriverFix(
              row.current_lat,
              row.current_lng,
              row.location_updated_at ?? new Date().toISOString()
            );
          }
        }
      )
      .subscribe();

    const pollInterval = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/routes/${routeId}/location`);
        if (!res.ok) return;
        const data = (await res.json()) as {
          lat?: number | null;
          lng?: number | null;
          updatedAt?: string | null;
        };
        if (typeof data.lat === "number" && typeof data.lng === "number") {
          applyDriverFix(data.lat, data.lng, data.updatedAt ?? null);
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 20000);

    const ageTicker = window.setInterval(() => setNowMs(Date.now()), 5000);

    return () => {
      void supabase.removeChannel(channel);
      window.clearInterval(pollInterval);
      window.clearInterval(ageTicker);
    };
  }, [routeId, applyDriverFix]);

  // Fetch real street polyline when driver moves >80m (throttled to 15s)
  useEffect(() => {
    if (
      driverLat == null ||
      driverLng == null ||
      clientLat == null ||
      clientLng == null
    ) {
      return;
    }

    const now = Date.now();
    const movedEnough =
      !lastRouteOriginRef.current ||
      haversineKm(lastRouteOriginRef.current, { lat: driverLat, lng: driverLng }) >
        0.08;

    if (!movedEnough || now - lastRouteFetchMsRef.current < 15000) return;

    lastRouteFetchMsRef.current = now;
    lastRouteOriginRef.current = { lat: driverLat, lng: driverLng };

    void (async () => {
      try {
        const res = await fetch(
          `/api/geo/route?fromLat=${driverLat}&fromLng=${driverLng}&toLat=${clientLat}&toLng=${clientLng}`
        );
        if (!res.ok) return;
        const json = (await res.json()) as StreetRouteResult;
        if (json.points?.length >= 2) {
          setStreetRoute(json);
        }
      } catch {
        // Fallback straight line remains
      }
    })();
  }, [driverLat, driverLng, clientLat, clientLng]);

  // Initialize Leaflet map once with CARTO minimalista
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const initialCenter: [number, number] =
      driverLat != null && driverLng != null
        ? [driverLat, driverLng]
        : clientLat != null && clientLng != null
        ? [clientLat, clientLng]
        : DEFAULT_CENTER;

    const map = L.map(mapContainerRef.current, {
      center: initialCenter,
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
      clientMarkerRef.current = null;
      casingRef.current = null;
      lineRef.current = null;
      hasFittedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Swap CARTO tiles cleanly on theme change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) tileLayerRef.current.remove();
    tileLayerRef.current = L.tileLayer(
      getCartoTileUrl(isDark),
      CARTO_TILE_OPTIONS
    ).addTo(map);
  }, [isDark]);

  // Sync markers and real street polyline
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (clientLat != null && clientLng != null && !clientMarkerRef.current) {
      clientMarkerRef.current = L.marker([clientLat, clientLng], {
        icon: L.divIcon({
          className: "",
          html: destinationPinHtml(),
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        }),
      }).addTo(map);
    }

    if (driverLat != null && driverLng != null) {
      const icon = L.divIcon({
        className: "",
        html: driverArrowHtml(heading),
        iconSize: [38, 38],
        iconAnchor: [19, 19],
      });
      if (!driverMarkerRef.current) {
        driverMarkerRef.current = L.marker([driverLat, driverLng], {
          icon,
          zIndexOffset: 500,
        }).addTo(map);
      } else {
        driverMarkerRef.current.setLatLng([driverLat, driverLng]);
        driverMarkerRef.current.setIcon(icon);
      }
    }

    const pts: Array<[number, number]> =
      streetRoute?.points && streetRoute.points.length >= 2
        ? streetRoute.points
        : driverLat != null &&
          driverLng != null &&
          clientLat != null &&
          clientLng != null
        ? [
            [driverLat, driverLng],
            [clientLat, clientLng],
          ]
        : [];

    if (pts.length >= 2) {
      if (casingRef.current) casingRef.current.remove();
      if (lineRef.current) lineRef.current.remove();

      casingRef.current = L.polyline(pts, {
        color: "#0A2540",
        weight: 6,
        opacity: 0.25,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(map);

      lineRef.current = L.polyline(pts, {
        color: "#00D4B2",
        weight: 4,
        opacity: 0.95,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(map);

      if (!hasFittedRef.current) {
        map.fitBounds(L.latLngBounds(pts), { padding: [36, 36], maxZoom: 17.5 });
        hasFittedRef.current = true;
      }
    } else if (!hasFittedRef.current && driverLat != null && driverLng != null) {
      map.setView([driverLat, driverLng], 17);
      hasFittedRef.current = true;
    }
  }, [driverLat, driverLng, clientLat, clientLng, heading, streetRoute]);

  function handleRecenter() {
    const map = mapRef.current;
    if (!map) return;

    const pts: Array<[number, number]> = [];
    if (driverLat != null && driverLng != null) pts.push([driverLat, driverLng]);
    if (clientLat != null && clientLng != null) pts.push([clientLat, clientLng]);

    if (pts.length === 1) {
      map.setView(pts[0], 17.5, { animate: true });
    } else if (pts.length === 2) {
      map.fitBounds(L.latLngBounds(pts), { padding: [36, 36], maxZoom: 17.5 });
    }
  }

  const hasDriverSignal = driverLat != null && driverLng != null;
  const distKm =
    streetRoute && !streetRoute.fallback
      ? streetRoute.distanceMeters / 1000
      : hasDriverSignal && clientLat != null && clientLng != null
      ? haversineKm(
          { lat: driverLat, lng: driverLng },
          { lat: clientLat, lng: clientLng }
        )
      : null;

  const etaMin =
    streetRoute && !streetRoute.fallback
      ? streetRoute.etaMinutes
      : distKm != null
      ? estimateEtaMinutes(distKm)
      : null;

  return (
    <div className="relative overflow-hidden rounded-xl border border-white/15 bg-[#071A2F]">
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 text-xs">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              hasDriverSignal ? "animate-pulse bg-mint" : "bg-amber-400"
            }`}
          />
          <span className="truncate font-semibold text-white">
            {distKm != null && etaMin != null
              ? `En camino · ~${etaMin} min (${formatDistance(distKm)})`
              : hasDriverSignal
              ? `${shopperName.split(" ")[0]} en vivo`
              : "Esperando señal GPS del repartidor..."}
          </span>
        </div>
        {hasDriverSignal && updatedAt && (
          <span className="shrink-0 text-[11px] font-medium text-mint">
            {formatRelativeAge(updatedAt, nowMs)}
          </span>
        )}
      </div>

      <div className="relative">
        <div ref={mapContainerRef} className="h-52 w-full bg-slate-900" />
        {(hasDriverSignal || (clientLat != null && clientLng != null)) && (
          <button
            type="button"
            onClick={handleRecenter}
            aria-label="Centrar mapa"
            className="absolute right-2.5 top-2.5 z-[400] flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white/95 text-ocean shadow-sm hover:bg-white dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100 dark:hover:bg-slate-900"
          >
            <Crosshair className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
