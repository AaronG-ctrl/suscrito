import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Route, UserRole } from "@/types/database";

async function getAuthenticatedUserWithRole() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("users")
    .select("role")
    .eq("id", user.id)
    .maybeSingle<{ role: UserRole }>();

  const role: UserRole =
    profile?.role ??
    ((user.user_metadata?.role as UserRole | undefined) || "cliente");

  return { user, role, admin };
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getAuthenticatedUserWithRole();
    if (!auth) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }

    const { id: routeId } = await params;
    let body: { lat?: unknown; lng?: unknown };
    try {
      body = (await request.json()) as { lat?: unknown; lng?: unknown };
    } catch {
      return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
    }

    const lat = Number(body.lat);
    const lng = Number(body.lng);

    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      return NextResponse.json(
        { error: "Coordenadas lat/lng inválidas" },
        { status: 400 }
      );
    }

    const { data: route } = await auth.admin
      .from("routes")
      .select("id, shopper_id, status")
      .eq("id", routeId)
      .maybeSingle<Pick<Route, "id" | "shopper_id" | "status">>();

    if (!route) {
      return NextResponse.json({ error: "Ruta no encontrada" }, { status: 404 });
    }

    const isAdmin = auth.role === "admin";
    const isAssignedShopper = route.shopper_id === auth.user.id;
    if (!isAdmin && !isAssignedShopper) {
      return NextResponse.json(
        { error: "No autorizado para actualizar esta ruta" },
        { status: 403 }
      );
    }

    if (route.status !== "en_ruta" && !isAdmin) {
      return NextResponse.json(
        { error: "La ruta no está activa en reparto" },
        { status: 409 }
      );
    }

    const nowIso = new Date().toISOString();
    const { error: updateErr } = await auth.admin
      .from("routes")
      .update({
        current_lat: lat,
        current_lng: lng,
        location_updated_at: nowIso,
      })
      .eq("id", route.id);

    if (updateErr) {
      return NextResponse.json(
        { error: "No se pudo guardar la ubicación" },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, lat, lng, updatedAt: nowIso });
  } catch (error) {
    console.error("[API /routes/[id]/location POST]", error);
    return NextResponse.json(
      { error: "Error actualizando ubicación" },
      { status: 500 }
    );
  }
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getAuthenticatedUserWithRole();
    if (!auth) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }

    const { id: routeId } = await params;
    const { data: route } = await auth.admin
      .from("routes")
      .select("id, shopper_id, status, current_lat, current_lng, location_updated_at")
      .eq("id", routeId)
      .maybeSingle<
        Pick<
          Route,
          | "id"
          | "shopper_id"
          | "status"
          | "current_lat"
          | "current_lng"
          | "location_updated_at"
        >
      >();

    if (!route) {
      return NextResponse.json({ error: "Ruta no encontrada" }, { status: 404 });
    }

    const isAdmin = auth.role === "admin";
    const isAssignedShopper = route.shopper_id === auth.user.id;

    if (!isAdmin && !isAssignedShopper) {
      const { data: clientOrder } = await auth.admin
        .from("orders")
        .select("id")
        .eq("route_id", route.id)
        .eq("client_id", auth.user.id)
        .eq("status", "EN_RUTA")
        .limit(1)
        .maybeSingle<{ id: string }>();

      if (!clientOrder) {
        return NextResponse.json(
          { error: "No autorizado para ver esta ruta" },
          { status: 403 }
        );
      }
    }

    return NextResponse.json({
      status: route.status,
      lat: route.current_lat ?? null,
      lng: route.current_lng ?? null,
      updatedAt: route.location_updated_at ?? null,
    });
  } catch (error) {
    console.error("[API /routes/[id]/location GET]", error);
    return NextResponse.json(
      { error: "Error consultando ubicación" },
      { status: 500 }
    );
  }
}
