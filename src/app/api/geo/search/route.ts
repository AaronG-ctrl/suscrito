import { NextResponse } from "next/server";

interface NominatimItem {
  display_name?: string;
  lat?: string;
  lon?: string;
  address?: {
    road?: string;
    neighbourhood?: string;
    suburb?: string;
    city_district?: string;
    city?: string;
    state?: string;
  };
}

function buildShortName(item: NominatimItem): string {
  const a = item.address;
  if (!a) return item.display_name ?? "";
  const parts = [a.road, a.neighbourhood || a.suburb, a.city || "Caracas"].filter(
    Boolean
  );
  return parts.length > 0 ? parts.join(", ") : item.display_name ?? "";
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim() ?? "";

  if (q.length < 3) {
    return NextResponse.json({ results: [] });
  }

  try {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("format", "json");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("countrycodes", "ve");
    url.searchParams.set("viewbox", "-67.05,10.55,-66.75,10.38");
    url.searchParams.set("bounded", "0");
    url.searchParams.set("limit", "5");
    url.searchParams.set("accept-language", "es");
    url.searchParams.set("q", q);

    const response = await fetch(url.toString(), {
      headers: {
        "User-Agent": "SuscritoCaracas/1.0",
      },
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });

    if (!response.ok) {
      return NextResponse.json({ results: [] });
    }

    const items = (await response.json()) as NominatimItem[];
    const results = items
      .filter((i) => i.lat && i.lon)
      .map((item) => ({
        displayName: item.display_name ?? "",
        shortName: buildShortName(item),
        lat: Number(item.lat),
        lon: Number(item.lon),
      }));

    return NextResponse.json({ results });
  } catch {
    return NextResponse.json({ results: [] });
  }
}
