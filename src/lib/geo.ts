export interface Coordinates {
  lat: number;
  lng: number;
}

export interface StreetStep {
  instruction: string;
  maneuverType: string;
  modifier: string;
  streetName: string;
  distanceMeters: number;
  durationSeconds: number;
  location: [number, number]; // [lat, lng]
}

export interface StreetRouteResult {
  points: Array<[number, number]>; // [lat, lng]
  distanceMeters: number;
  durationSeconds: number;
  etaMinutes: number;
  steps: StreetStep[];
  fallback?: boolean;
}

export function parseGpsFromAddress(
  raw: string | null | undefined
): Coordinates | null {
  if (!raw) return null;
  const match = raw.match(
    /\[GPS:\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\]/
  );
  if (!match) return null;

  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }

  return { lat, lng };
}

export function stripGpsFromAddress(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw.replace(/\s*\[GPS:[^\]]+\]/, "").trim();
}

export function haversineKm(a: Coordinates, b: Coordinates): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function computeBearingDeg(from: Coordinates, to: Coordinates): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const dLng = toRad(to.lng - from.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

export function distanceToPolylineKm(
  point: Coordinates,
  polyline: Array<[number, number]>
): number {
  if (polyline.length === 0) return Infinity;
  let minKm = Infinity;
  for (let i = 0; i < polyline.length; i++) {
    const d = haversineKm(point, { lat: polyline[i][0], lng: polyline[i][1] });
    if (d < minKm) minKm = d;
  }
  return minKm;
}

export function estimateEtaMinutes(distanceKm: number): number {
  return Math.max(2, Math.round((distanceKm / 22) * 60 + 2));
}

export function formatDistance(distanceKm: number): string {
  if (distanceKm < 1) {
    return `${Math.max(30, Math.round((distanceKm * 1000) / 10) * 10)} m`;
  }
  return `${distanceKm.toFixed(1)} km`;
}

export function formatMeters(meters: number): string {
  if (meters < 1000) {
    return `${Math.max(20, Math.round(meters / 10) * 10)} m`;
  }
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatArrivalClock(etaMinutes: number): string {
  const arrivalMs = Date.now() + Math.max(1, etaMinutes) * 60_000;
  try {
    return new Intl.DateTimeFormat("es-VE", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZone: "America/Caracas",
    }).format(new Date(arrivalMs));
  } catch {
    return new Intl.DateTimeFormat("es", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(arrivalMs));
  }
}

export function formatRelativeAge(
  iso: string | null | undefined,
  nowMs: number
): string {
  if (!iso) return "sin señal";
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return "sin señal";
  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSec < 10) return "ahora";
  if (diffSec < 60) return `hace ${diffSec}s`;
  if (diffSec < 3600) return `hace ${Math.floor(diffSec / 60)} min`;
  return "hace >1h";
}
