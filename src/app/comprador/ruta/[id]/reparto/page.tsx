import Link from "next/link";
import { Card } from "@/components/ui/Card";
import {
  RouteDeliveryClient,
  type DeliveryStop,
} from "@/components/comprador/RouteDeliveryClient";
import { getCurrentUserWithProfile } from "@/lib/auth";
import { formatDayOfWeek, formatSlotRange } from "@/lib/pricing";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Order, Route, UserProfile, ZoneSlot } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function CompradorRouteDeliveryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const current = await getCurrentUserWithProfile();
  const admin = createAdminClient();

  const { data: route } = await admin
    .from("routes")
    .select("*")
    .eq("id", id)
    .maybeSingle<Route>();

  const isAdmin = current?.profile?.role === "admin";
  if (!route || !current || (!isAdmin && route.shopper_id !== current.userId)) {
    return (
      <Card className="space-y-3 text-center">
        <h1 className="text-lg font-extrabold text-ocean">Ruta no disponible</h1>
        <p className="text-xs text-secondary">
          Esta ruta no existe o no está asignada a tu cuenta de comprador.
        </p>
        <Link
          href="/comprador/dashboard"
          className="inline-flex h-10 items-center justify-center rounded-lg bg-ocean px-4 text-xs font-bold text-white"
        >
          Volver a mis rutas
        </Link>
      </Card>
    );
  }

  const [{ data: slot }, { data: orders }] = await Promise.all([
    admin
      .from("zones_slots")
      .select("*")
      .eq("id", route.zone_slot_id)
      .maybeSingle<ZoneSlot>(),
    admin
      .from("orders")
      .select("*")
      .eq("route_id", route.id)
      .neq("status", "SALTADO")
      .order("created_at", { ascending: true })
      .returns<Order[]>(),
  ]);

  const routeOrders = orders ?? [];
  const clientIds = Array.from(new Set(routeOrders.map((o) => o.client_id)));

  const { data: clients } =
    clientIds.length > 0
      ? await admin
          .from("users")
          .select("id, full_name, phone, address, has_elevator, bottle_balance")
          .in("id", clientIds)
          .returns<
            Array<
              Pick<
                UserProfile,
                | "id"
                | "full_name"
                | "phone"
                | "address"
                | "has_elevator"
                | "bottle_balance"
              >
            >
          >()
      : { data: [] };

  const clientMap = new Map((clients ?? []).map((c) => [c.id, c]));
  const stops: DeliveryStop[] = routeOrders.map((order) => ({
    order,
    client: clientMap.get(order.client_id) ?? null,
  }));

  const zoneLabel = slot
    ? `${slot.zone_name} · ${formatDayOfWeek(slot.day_of_week)} ${formatSlotRange(
        slot.start_time,
        slot.end_time
      )}`
    : "Ruta asignada";

  return (
    <RouteDeliveryClient
      userId={current.userId}
      route={route}
      zoneLabel={zoneLabel}
      stops={stops}
    />
  );
}
