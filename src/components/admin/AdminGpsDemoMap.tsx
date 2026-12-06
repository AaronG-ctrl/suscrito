"use client";

import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Crosshair } from "lucide-react";
import {
  CARTO_TILE_OPTIONS,
  destinationPinHtml,
  driverArrowHtml,
  getCartoTileUrl,
  stopPinHtml,
  useDocumentDark,
} from "@/lib/mapStyle";

export interface DemoMapProps {
  mode: "conductor" | "cliente";
  origin: { lat: number; lng: number; label: string };
  destination: { lat: number; lng: number; label: string };
  pathPoints: Array<[number, number]>;
  driverPos: { lat: number; lng: number };
  heading: number;
  completed: boolean;
}

export function AdminGpsDemoMap({
  mode,
  origin,
  destination,
  pathPoints,
  driverPos,
  heading,
  completed,
}: DemoMapProps) {
  const isDark = useDocumentDark();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const originMarkerRef = useRef<L.Marker | null>(null);
  const destMarkerRef = useRef<L.Marker | null>(null);
  const driverMarkerRef = useRef<L.Marker | null>(null);
  const casingRef = useRef<L.Polyline | null>(null);
  const routeLineRef = useRef<L.Polyline | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [driverPos.lat, driverPos.lng],
      zoom: 15,
      zoomControl: false,
    });

    tileLayerRef.current = L.tileLayer(
      getCartoTileUrl(isDark),
      CARTO_TILE_OPTIONS
    ).addTo(map);

    map.fitBounds(
      L.latLngBounds([
        [origin.lat, origin.lng],
        [destination.lat, destination.lng],
      ]),
      { padding: [36, 36], maxZoom: 17.5 }
    );

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      originMarkerRef.current = null;
      destMarkerRef.current = null;
      driverMarkerRef.current = null;
      casingRef.current = null;
      routeLineRef.current = null;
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

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (mode === "conductor") {
      if (!originMarkerRef.current) {
        const originIcon = L.divIcon({
          className: "",
          html: `<div style="width:12px;height:12px;border-radius:9999px;background:#6358FF;border:2.5px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.3);"></div>`,
          iconSize: [12, 12],
          iconAnchor: [6, 6],
        });
        originMarkerRef.current = L.marker([origin.lat, origin.lng], {
          icon: originIcon,
        })
          .addTo(map)
          .bindTooltip(origin.label, { direction: "top" });
      }
    } else if (originMarkerRef.current) {
      originMarkerRef.current.remove();
      originMarkerRef.current = null;
    }

    if (destMarkerRef.current) {
      destMarkerRef.current.remove();
    }
    const destIcon = L.divIcon({
      className: "",
      html: mode === "conductor" ? stopPinHtml(1, completed) : destinationPinHtml(),
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });

    destMarkerRef.current = L.marker([destination.lat, destination.lng], {
      icon: destIcon,
    })
      .addTo(map)
      .bindTooltip(destination.label, { direction: "top" });

    if (pathPoints.length >= 2) {
      if (casingRef.current) casingRef.current.remove();
      if (routeLineRef.current) routeLineRef.current.remove();

      casingRef.current = L.polyline(pathPoints, {
        color: "#0A2540",
        weight: 6,
        opacity: 0.24,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(map);

      routeLineRef.current = L.polyline(pathPoints, {
        color: "#00D4B2",
        weight: 4,
        opacity: 0.95,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(map);
    }

    const driverIcon = L.divIcon({
      className: "",
      html: driverArrowHtml(heading),
      iconSize: [38, 38],
      iconAnchor: [19, 19],
    });

    if (!driverMarkerRef.current) {
      driverMarkerRef.current = L.marker([driverPos.lat, driverPos.lng], {
        icon: driverIcon,
        zIndexOffset: 500,
      }).addTo(map);
    } else {
      driverMarkerRef.current.setLatLng([driverPos.lat, driverPos.lng]);
      driverMarkerRef.current.setIcon(driverIcon);
    }
  }, [mode, origin, destination, pathPoints, driverPos, heading, completed]);

  function handleRecenter() {
    const map = mapRef.current;
    if (!map) return;
    map.fitBounds(
      L.latLngBounds([
        [driverPos.lat, driverPos.lng],
        [destination.lat, destination.lng],
      ]),
      { padding: [36, 36], maxZoom: 17.5 }
    );
  }

  return (
    <div className="relative">
      <div ref={containerRef} className="h-60 w-full bg-slate-900" />
      <button
        type="button"
        onClick={handleRecenter}
        aria-label="Centrar mapa"
        className="absolute right-2.5 top-2.5 z-[400] flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white/95 text-ocean shadow-sm hover:bg-white dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100"
      >
        <Crosshair className="h-4 w-4" />
      </button>
    </div>
  );
}
