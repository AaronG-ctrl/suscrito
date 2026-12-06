"use client";

import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Crosshair, MapPin, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
  CARTO_TILE_OPTIONS,
  destinationPinHtml,
  getCartoTileUrl,
  isDocumentDark,
} from "@/lib/mapStyle";

interface GeoResult {
  displayName: string;
  shortName: string;
  lat: number;
  lon: number;
}

interface AddressMapPickerProps {
  initialAddress: string;
  onChange: (fullAddress: string) => void;
  compact?: boolean;
}

const DEFAULT_LAT = 10.4835;
const DEFAULT_LON = -66.9065;

function parseExistingAddress(raw: string): {
  street: string;
  details: string;
  lat: number;
  lon: number;
} {
  const gpsMatch = raw.match(/\[GPS:\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\]/);
  const lat = gpsMatch ? Number(gpsMatch[1]) : DEFAULT_LAT;
  const lon = gpsMatch ? Number(gpsMatch[2]) : DEFAULT_LON;
  const withoutGps = raw.replace(/\s*\[GPS:[^\]]+\]/, "").trim();

  const parts = withoutGps.split("·").map((p) => p.trim());
  return {
    street: parts[0] ?? "",
    details: parts.slice(1).join(" · "),
    lat: Number.isFinite(lat) ? lat : DEFAULT_LAT,
    lon: Number.isFinite(lon) ? lon : DEFAULT_LON,
  };
}

export function AddressMapPicker({
  initialAddress,
  onChange,
  compact = false,
}: AddressMapPickerProps) {
  const parsed = parseExistingAddress(initialAddress);

  const [query, setQuery] = useState(parsed.street);
  const [streetLabel, setStreetLabel] = useState(parsed.street);
  const [buildingDetails, setBuildingDetails] = useState(parsed.details);
  const [coords, setCoords] = useState<{ lat: number; lon: number }>({
    lat: parsed.lat,
    lon: parsed.lon,
  });

  const [suggestions, setSuggestions] = useState<GeoResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geoMessage, setGeoMessage] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);

  // Compose final address whenever fields or coords change
  useEffect(() => {
    const baseParts = [streetLabel.trim(), buildingDetails.trim()].filter(Boolean);
    if (baseParts.length === 0) {
      onChange("");
      return;
    }
    const gpsTag = `[GPS: ${coords.lat.toFixed(5)}, ${coords.lon.toFixed(5)}]`;
    onChange(`${baseParts.join(" · ")} ${gpsTag}`);
  }, [streetLabel, buildingDetails, coords, onChange]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [coords.lat, coords.lon],
      zoom: 15,
      zoomControl: false,
    });

    L.tileLayer(getCartoTileUrl(isDocumentDark()), CARTO_TILE_OPTIONS).addTo(map);

    const pinIcon = L.divIcon({
      className: "",
      html: destinationPinHtml(),
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });

    const marker = L.marker([coords.lat, coords.lon], {
      draggable: true,
      icon: pinIcon,
    }).addTo(map);

    async function handlePointPicked(lat: number, lon: number) {
      setCoords({ lat, lon });
      try {
        const res = await fetch(`/api/geo/reverse?lat=${lat}&lon=${lon}`);
        const data = (await res.json()) as { result?: GeoResult | null };
        if (data.result?.shortName) {
          setStreetLabel(data.result.shortName);
          setQuery(data.result.shortName);
        }
      } catch {
        // Keep current street text if reverse fails
      }
    }

    marker.on("dragend", () => {
      const pos = marker.getLatLng();
      void handlePointPicked(pos.lat, pos.lng);
    });

    map.on("click", (ev: L.LeafletMouseEvent) => {
      marker.setLatLng(ev.latlng);
      void handlePointPicked(ev.latlng.lat, ev.latlng.lng);
    });

    mapRef.current = map;
    markerRef.current = marker;

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Move map & marker cleanly when coords change programmatically
  function focusMap(lat: number, lon: number) {
    setCoords({ lat, lon });
    if (mapRef.current && markerRef.current) {
      markerRef.current.setLatLng([lat, lon]);
      mapRef.current.setView([lat, lon], 16, { animate: true });
    }
  }

  // Autocomplete search with debounce
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 3 || trimmed === streetLabel) {
      setSuggestions([]);
      return;
    }

    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(
          `/api/geo/search?q=${encodeURIComponent(trimmed)}`
        );
        const data = (await res.json()) as { results?: GeoResult[] };
        setSuggestions(data.results ?? []);
      } catch {
        setSuggestions([]);
      } finally {
        setSearching(false);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [query, streetLabel]);

  function handleSelectSuggestion(item: GeoResult) {
    setStreetLabel(item.shortName);
    setQuery(item.shortName);
    setSuggestions([]);
    setGeoMessage(null);
    focusMap(item.lat, item.lon);
  }

  function handleUseMyLocation() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoMessage("Tu navegador no permite geolocalización automática.");
      return;
    }

    setLocating(true);
    setGeoMessage(null);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        focusMap(lat, lon);
        try {
          const res = await fetch(`/api/geo/reverse?lat=${lat}&lon=${lon}`);
          const data = (await res.json()) as { result?: GeoResult | null };
          if (data.result?.shortName) {
            setStreetLabel(data.result.shortName);
            setQuery(data.result.shortName);
          } else {
            setStreetLabel("Ubicación marcada en el mapa");
            setQuery("Ubicación marcada en el mapa");
          }
        } catch {
          setStreetLabel("Ubicación marcada en el mapa");
        } finally {
          setLocating(false);
        }
      },
      () => {
        setGeoMessage(
          "No pudimos obtener tu ubicación. Busca tu calle o toca el mapa."
        );
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  return (
    <div className={compact ? "space-y-2.5" : "space-y-3"}>
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor="address-search"
          className="block text-xs font-semibold uppercase tracking-wide text-secondary"
        >
          Calle o urbanización
        </label>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={locating}
          onClick={handleUseMyLocation}
        >
          <Crosshair className="h-3.5 w-3.5 text-mint-hover" />
          {locating ? "Ubicando..." : "Usar mi ubicación"}
        </Button>
      </div>

      <div className="relative">
        <div className="relative">
          <Search
            className={`pointer-events-none absolute left-3 h-4 w-4 text-slate-400 ${
              compact ? "top-3" : "top-3.5"
            }`}
          />
          <input
            id="address-search"
            type="text"
            placeholder="Ej. Av. Victoria, Terrazas de las Acacias"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setStreetLabel(e.target.value);
            }}
            className={`w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3.5 text-sm text-ocean placeholder:text-slate-400 focus:border-mint focus:outline-none focus:ring-2 focus:ring-mint/30 ${
              compact ? "h-10 sm:h-11" : "h-11"
            }`}
          />
        </div>

        {searching && (
          <p className="mt-1 text-[11px] text-secondary">Buscando direcciones...</p>
        )}

        {suggestions.length > 0 && (
          <div className="absolute z-20 mt-1 max-h-44 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
            {suggestions.map((item, idx) => (
              <button
                key={`${item.lat}-${item.lon}-${idx}`}
                type="button"
                onClick={() => handleSelectSuggestion(item)}
                className="flex w-full items-start gap-2 border-b border-slate-100 px-3.5 py-2.5 text-left text-xs last:border-b-0 hover:bg-appbg"
              >
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mint-hover" />
                <div>
                  <p className="font-bold text-ocean">{item.shortName}</p>
                  <p className="line-clamp-1 text-[11px] text-secondary">
                    {item.displayName}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Interactive Map */}
      <div className="overflow-hidden rounded-xl border border-slate-200">
        <div
          ref={mapContainerRef}
          className={`w-full bg-slate-100 ${compact ? "h-36 sm:h-48" : "h-48"}`}
        />
        {!compact && (
          <p className="bg-appbg px-3 py-1.5 text-[11px] text-secondary">
            Toca el mapa o arrastra el punto verde para marcar tu edificio o casa exacta.
          </p>
        )}
      </div>

      {geoMessage && (
        <p className="text-xs font-medium text-amber-700">{geoMessage}</p>
      )}

      <div className="space-y-1">
        <label
          htmlFor="building-details"
          className="block text-xs font-semibold uppercase tracking-wide text-secondary"
        >
          Edificio / Casa, Piso y Apto
        </label>
        <input
          id="building-details"
          type="text"
          placeholder="Ej. Res. Las Acacias, Torre B, Piso 4, Apto 4-C"
          value={buildingDetails}
          onChange={(e) => setBuildingDetails(e.target.value)}
          required
          className={`w-full rounded-lg border border-slate-200 bg-white px-3.5 text-sm text-ocean placeholder:text-slate-400 focus:border-mint focus:outline-none focus:ring-2 focus:ring-mint/30 ${
            compact ? "h-10 sm:h-11" : "h-11"
          }`}
        />
      </div>
    </div>
  );
}
