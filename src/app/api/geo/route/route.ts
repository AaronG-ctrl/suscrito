import { NextResponse } from "next/server";
import {
  estimateEtaMinutes,
  haversineKm,
  type StreetRouteResult,
  type StreetStep,
} from "@/lib/geo";
import { createClient } from "@/lib/supabase/server";

interface OsrmStepRaw {
  distance?: number;
  duration?: number;
  name?: string;
  maneuver?: {
    type?: string;
    modifier?: string;
    location?: [number, number];
  };
}

interface OsrmResponseRaw {
  code?: string;
  routes?: Array<{
    distance?: number;
    duration?: number;
    geometry?: {
      coordinates?: Array<[number, number]>;
    };
    legs?: Array<{
      steps?: OsrmStepRaw[];
    }>;
  }>;
}

const OSRM_BASES = [
  "https://routing.openstreetmap.de/routed-car/route/v1/driving",
  "https://router.project-osrm.org/route/v1/driving",
];

function translateManeuverToEs(step: OsrmStepRaw): string {
  const type = step.maneuver?.type ?? "continue";
  const mod = step.maneuver?.modifier ?? "";
  const street = step.name?.trim() ? ` en ${step.name.trim()}` : "";
  const ontoStreet = step.name?.trim() ? ` hacia ${step.name.trim()}` : "";

  if (type === "arrive") return "Llegaste a tu destino";
  if (type === "depart") {
    return step.name?.trim()
      ? `Sal por ${step.name.trim()}`
      : "Inicia el recorrido";
  }
  if (type === "roundabout" || type === "rotary") {
    return `Toma la redoma${ontoStreet}`;
  }
  if (type === "uturn") {
    return `Haz retorno en U${street}`;
  }
  if (type === "merge") {
    return `Incorpórate${ontoStreet}`;
  }
  if (type === "fork") {
    if (mod.includes("left")) return `Mantente a la izquierda${ontoStreet}`;
    if (mod.includes("right")) return `Mantente a la derecha${ontoStreet}`;
    return `Sigue por la bifurcación${ontoStreet}`;
  }

  switch (mod) {
    case "left":
      return `Gira a la izquierda${street}`;
    case "sharp left":
      return `Gira cerrado a la izquierda${street}`;
    case "slight left":
      return `Desvío leve a la izquierda${street}`;
    case "right":
      return `Gira a la derecha${street}`;
    case "sharp right":
      return `Gira cerrado a la derecha${street}`;
    case "slight right":
      return `Desvío leve a la derecha${street}`;
    case "uturn":
      return `Haz retorno en U${street}`;
    case "straight":
    default:
      return step.name?.trim()
        ? `Continúa por ${step.name.trim()}`
        : "Sigue recto";
  }
}

export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const fromLat = Number(searchParams.get("fromLat"));
    const fromLng = Number(searchParams.get("fromLng"));
    const toLat = Number(searchParams.get("toLat"));
    const toLng = Number(searchParams.get("toLng"));

    const valid =
      Number.isFinite(fromLat) &&
      Number.isFinite(fromLng) &&
      Number.isFinite(toLat) &&
      Number.isFinite(toLng) &&
      fromLat >= -90 &&
      fromLat <= 90 &&
      toLat >= -90 &&
      toLat <= 90 &&
      fromLng >= -180 &&
      fromLng <= 180 &&
      toLng >= -180 &&
      toLng <= 180;

    if (!valid) {
      return NextResponse.json(
        { error: "Parámetros de coordenadas inválidos" },
        { status: 400 }
      );
    }

    for (const base of OSRM_BASES) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const url = `${base}/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson&steps=true`;
        const res = await fetch(url, {
          signal: controller.signal,
          headers: { Accept: "application/json" },
          cache: "no-store",
        });
        clearTimeout(timer);

        if (!res.ok) continue;
        const json = (await res.json()) as OsrmResponseRaw;
        const route = json.routes?.[0];
        const coords = route?.geometry?.coordinates;
        if (!route || !coords || coords.length < 2) continue;

        const points: Array<[number, number]> = coords.map(([lng, lat]) => [
          lat,
          lng,
        ]);

        const rawSteps = route.legs?.[0]?.steps ?? [];
        const steps: StreetStep[] = rawSteps.map((s) => {
          const loc = s.maneuver?.location;
          return {
            instruction: translateManeuverToEs(s),
            maneuverType: s.maneuver?.type ?? "continue",
            modifier: s.maneuver?.modifier ?? "straight",
            streetName: s.name?.trim() ?? "",
            distanceMeters: Math.round(s.distance ?? 0),
            durationSeconds: Math.round(s.duration ?? 0),
            location: loc ? [loc[1], loc[0]] : [toLat, toLng],
          };
        });

        const distanceMeters = Math.round(route.distance ?? 0);
        const durationSeconds = Math.round(route.duration ?? 0);
        const etaMinutes = Math.max(2, Math.round((durationSeconds * 1.35) / 60));

        const result: StreetRouteResult = {
          points,
          distanceMeters,
          durationSeconds,
          etaMinutes,
          steps,
          fallback: false,
        };
        return NextResponse.json(result);
      } catch {
        // Try next OSRM mirror
      }
    }

    const distKm = haversineKm(
      { lat: fromLat, lng: fromLng },
      { lat: toLat, lng: toLng }
    );
    const etaMinutes = estimateEtaMinutes(distKm);
    const fallbackResult: StreetRouteResult = {
      points: [
        [fromLat, fromLng],
        [toLat, toLng],
      ],
      distanceMeters: Math.round(distKm * 1000),
      durationSeconds: etaMinutes * 60,
      etaMinutes,
      steps: [
        {
          instruction: "Dirígete hacia el punto de entrega",
          maneuverType: "depart",
          modifier: "straight",
          streetName: "",
          distanceMeters: Math.round(distKm * 1000),
          durationSeconds: etaMinutes * 60,
          location: [fromLat, fromLng],
        },
        {
          instruction: "Llegaste a tu destino",
          maneuverType: "arrive",
          modifier: "straight",
          streetName: "",
          distanceMeters: 0,
          durationSeconds: 0,
          location: [toLat, toLng],
        },
      ],
      fallback: true,
    };

    return NextResponse.json(fallbackResult);
  } catch (error) {
    console.error("[API /geo/route]", error);
    return NextResponse.json(
      { error: "Error calculando ruta" },
      { status: 500 }
    );
  }
}
