import { NextResponse } from "next/server";
import { getAppUrl } from "@/lib/appUrl";
import { getLiveBcvRate } from "@/lib/bcv";
import {
  calculateOrderTotals,
  formatDayOfWeek,
  formatSlotRange,
  usdToBs,
} from "@/lib/pricing";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { sendWhatsAppTemplate } from "@/lib/whatsapp/client";
import type {
  Order,
  Product,
  Subscription,
  UserProfile,
  UserRole,
  ZoneSlot,
} from "@/types/database";
import type { WhatsAppSendResult } from "@/types/domain";

function getCaracasDateOffset(daysOffset: number): string {
  const caracasMs = Date.now() - 4 * 60 * 60 * 1000;
  const dt = new Date(caracasMs);
  const target = new Date(
    Date.UTC(
      dt.getUTCFullYear(),
      dt.getUTCMonth(),
      dt.getUTCDate() + daysOffset
    )
  );
  return target.toISOString().slice(0, 10);
}

async function isAuthorizedCronOrAdmin(request: Request): Promise<boolean> {
  const authHeader = request.headers.get("authorization") ?? "";
  const secret = process.env.CRON_SECRET?.trim();

  if (secret && authHeader === `Bearer ${secret}`) {
    return true;
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return false;

    const { data: profile } = await supabase
      .from("users")
      .select("role")
      .eq("id", user.id)
      .maybeSingle<{ role: UserRole }>();

    const role: UserRole =
      profile?.role ??
      ((user.user_metadata?.role as UserRole | undefined) || "cliente");
    return role === "admin";
  } catch {
    return false;
  }
}

async function runT24hJob(includeAllActive: boolean) {
  const admin = createAdminClient();
  const { tasaBcv } = await getLiveBcvRate();

  const todayIso = getCaracasDateOffset(0);
  const tomorrowIso = getCaracasDateOffset(1);

  const [
    { data: subs },
    { data: products },
    { data: slots },
    { data: openOrders },
  ] = await Promise.all([
    admin
      .from("subscriptions")
      .select("*")
      .eq("status", "activa")
      .returns<Subscription[]>(),
    admin
      .from("products")
      .select("*")
      .eq("active", true)
      .returns<Product[]>(),
    admin.from("zones_slots").select("*").returns<ZoneSlot[]>(),
    admin
      .from("orders")
      .select("*")
      .in("status", [
        "PROGRAMADO",
        "PENDIENTE_CONFIRMACION",
        "PAGO_EN_REVISION",
        "CONFIRMADO_PAGADO",
        "EN_RUTA",
      ])
      .returns<Order[]>(),
  ]);

  const activeSubs = subs ?? [];
  const targetSubs = includeAllActive
    ? activeSubs
    : activeSubs.filter(
        (s) => s.next_run_date === tomorrowIso || s.next_run_date === todayIso
      );

  const clientIds = Array.from(new Set(targetSubs.map((s) => s.client_id)));
  const { data: clients } =
    clientIds.length > 0
      ? await admin
          .from("users")
          .select("id, full_name, phone")
          .in("id", clientIds)
          .returns<Array<Pick<UserProfile, "id" | "full_name" | "phone">>>()
      : { data: [] };

  const clientMap = new Map((clients ?? []).map((c) => [c.id, c]));
  const slotMap = new Map((slots ?? []).map((s) => [s.id, s]));

  const activeProducts = products ?? [];
  const refillProduct =
    activeProducts.find((p) => p.is_swap_item) ?? activeProducts[0] ?? null;
  const containerProduct =
    activeProducts.find((p) => !p.is_swap_item) ?? null;

  const notifications: WhatsAppSendResult[] = [];
  let createdOrders = 0;

  for (const sub of targetSubs) {
    const qty = Math.max(2, Number(sub.items_json?.[0]?.qty ?? 2));
    const existingOpen = (openOrders ?? []).find(
      (o) => o.subscription_id === sub.id
    );

    let orderForSub: Order | null = existingOpen ?? null;

    if (!orderForSub) {
      const totals = calculateOrderTotals({
        bottlesQty: qty,
        newContainersQty: 0,
        refillProduct,
        containerProduct,
      });

      const { data: inserted } = await admin
        .from("orders")
        .insert({
          subscription_id: sub.id,
          client_id: sub.client_id,
          status: "PENDIENTE_CONFIRMACION",
          ...totals,
          exchange_rate_bs: tasaBcv,
          bottles_delivered: qty,
          bottles_returned: 0,
        })
        .select("*")
        .single<Order>();

      if (inserted) {
        orderForSub = inserted;
        createdOrders += 1;
      }
    } else if (orderForSub.status === "PROGRAMADO") {
      const { data: updated } = await admin
        .from("orders")
        .update({
          status: "PENDIENTE_CONFIRMACION",
          exchange_rate_bs: tasaBcv,
        })
        .eq("id", orderForSub.id)
        .select("*")
        .single<Order>();
      if (updated) orderForSub = updated;
    }

    if (!orderForSub) continue;

    const client = clientMap.get(sub.client_id);
    const slot = slotMap.get(sub.zone_slot_id);
    const slotLabel = slot
      ? `${formatDayOfWeek(slot.day_of_week).toLowerCase()} entre ${formatSlotRange(
          slot.start_time,
          slot.end_time
        )}`
      : "tu bloque programado";

    const totalUsd = Number(orderForSub.total_amount_usd);
    const totalBs = usdToBs(totalUsd, tasaBcv);

    const waResult = await sendWhatsAppTemplate({
      to: client?.phone ?? "",
      templateName: "suscrito_confirmacion_t24h",
      variables: [
        client?.full_name?.split(" ")[0] || "Vecino",
        `${orderForSub.bottles_delivered ?? qty} botellones de 20L`,
        slotLabel,
        totalUsd.toFixed(2),
        totalBs.toFixed(2),
        `${getAppUrl()}/cliente/pagar/${orderForSub.id}`,
      ],
    });

    notifications.push(waResult);
  }

  return {
    ok: true,
    tasaBcv,
    processedCount: notifications.length,
    createdOrders,
    notifications,
  };
}

export async function GET(request: Request) {
  if (!(await isAuthorizedCronOrAdmin(request))) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  const result = await runT24hJob(false);
  return NextResponse.json(result);
}

export async function POST(request: Request) {
  if (!(await isAuthorizedCronOrAdmin(request))) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  let includeAllActive = false;
  try {
    const body = (await request.json()) as { includeAllActive?: boolean };
    includeAllActive = Boolean(body?.includeAllActive);
  } catch {
    includeAllActive = false;
  }
  const result = await runT24hJob(includeAllActive);
  return NextResponse.json(result);
}
