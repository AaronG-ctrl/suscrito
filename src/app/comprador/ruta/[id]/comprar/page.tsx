import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { RouteBuyClient } from "@/components/comprador/RouteBuyClient";
import { getCurrentUserWithProfile } from "@/lib/auth";
import { formatDayOfWeek, formatSlotRange, roundMoney, usdToBs } from "@/lib/pricing";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Order, ReceiptValidation, Route, ZoneSlot } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function CompradorRouteBuyPage({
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

  if (!route || !current || route.shopper_id !== current.userId) {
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

  const [{ data: slot }, { data: orders }, { data: tasaRow }, { data: validations }] =
    await Promise.all([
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
        .returns<Order[]>(),
      admin
        .from("system_config")
        .select("value")
        .eq("key", "tasa_bcv_bs")
        .maybeSingle<{ value: string }>(),
      admin
        .from("receipt_validations")
        .select("*")
        .eq("route_id", route.id)
        .order("created_at", { ascending: false })
        .returns<ReceiptValidation[]>(),
    ]);

  const parsedTasa = Number(tasaRow?.value);
  const tasaBcv = Number.isFinite(parsedTasa) && parsedTasa > 0 ? parsedTasa : 50;

  const activeOrders = orders ?? [];
  const expectedBottlesQty = activeOrders.reduce(
    (acc, o) => acc + (o.bottles_delivered ?? 2),
    0
  );
  const expectedPlantCostUsd = roundMoney(
    activeOrders.reduce((acc, o) => acc + Number(o.subtotal_products_usd || 0), 0)
  );
  const expectedPlantCostBs = usdToBs(expectedPlantCostUsd, tasaBcv);

  const validationsWithUrls = await Promise.all(
    (validations ?? []).map(async (val) => {
      let signedUrl: string | null = null;
      if (val.receipt_image_url) {
        const { data } = await admin.storage
          .from("receipts")
          .createSignedUrl(val.receipt_image_url, 3600);
        signedUrl = data?.signedUrl ?? null;
      }
      return { ...val, signedUrl };
    })
  );

  const zoneLabel = slot
    ? `${slot.zone_name} · ${formatDayOfWeek(slot.day_of_week)} ${formatSlotRange(
        slot.start_time,
        slot.end_time
      )}`
    : "Ruta asignada";

  return (
    <RouteBuyClient
      userId={current.userId}
      route={route}
      zoneLabel={zoneLabel}
      expectedBottlesQty={expectedBottlesQty}
      expectedPlantCostUsd={expectedPlantCostUsd}
      expectedPlantCostBs={expectedPlantCostBs}
      tasaBcv={tasaBcv}
      initialValidations={validationsWithUrls}
    />
  );
}
