import { NextResponse } from "next/server";

interface NominatimReverse {
  display_name?: string;
  lat?: string;
  lon?: string;
  address?: {
    road?: string;
    neighbourhood?: string;
    suburb?: string;
    city?: string;
  };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const lat = Number(searchParams.get("lat"));
  const lon = Number(searchParams.get("lon"));

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return NextResponse.json({ result: null }, { status: 400 });
  }

  try {
    const url = new URL("https://nominatim.openstreetmap.org/reverse");
    url.searchParams.set("format", "json");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("accept-language", "es");
    url.searchParams.set("lat", String(lat));
    url.searchParams.set("lon", String(lon));

    const response = await fetch(url.toString(), {
      headers: {
        "User-Agent": "SuscritoCaracas/1.0",
      },
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });

    if (!response.ok) {
      return NextResponse.json({ result: null });
    }

    const item = (await response.json()) as NominatimReverse;
    const a = item.address;
    const shortName = a
      ? [a.road, a.neighbourhood || a.suburb, a.city || "Caracas"]
          .filter(Boolean)
          .join(", ")
      : item.display_name ?? "";

    return NextResponse.json({
      result: {
        displayName: item.display_name ?? shortName,
        shortName: shortName || item.display_name || "Ubicación en Caracas",
        lat,
        lon,
      },
    });
  } catch {
    return NextResponse.json({ result: null });
  }
}
