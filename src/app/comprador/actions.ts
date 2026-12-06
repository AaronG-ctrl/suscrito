"use server";

import { revalidatePath } from "next/cache";
import { getAppUrl } from "@/lib/appUrl";
import {
  addDaysToIsoDate,
  formatDayOfWeek,
  formatIsoDateEs,
  formatSlotRange,
} from "@/lib/pricing";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  TX_TYPE_CREDIT,
  WALLET_TYPE_EARNINGS,
} from "@/lib/wallets";
import { sendWhatsAppTemplate } from "@/lib/whatsapp/client";
import type {
  Order,
  Route,
  Subscription,
  UserProfile,
  UserRole,
  ZoneSlot,
} from "@/types/database";
import type { WhatsAppSendResult } from "@/types/domain";

async function requireShopperRoute(routeId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("No autenticado.");
  }

  const { data: shopper } = await supabase
    .from("users")
    .select("*")
    .eq("id", user.id)
    .maybeSingle<UserProfile>();

  const role: UserRole =
    shopper?.role ??
    ((user.user_metadata?.role as UserRole | undefined) || "cliente");

  if (role !== "comprador" || !shopper) {
    throw new Error("Solo compradores autorizados pueden ejecutar esta acción.");
  }

  const admin = createAdminClient();
  const { data: route } = await admin
    .from("routes")
    .select("*")
    .eq("id", routeId)
    .maybeSingle<Route>();

  if (!route || route.shopper_id !== user.id) {
    throw new Error("Ruta no encontrada o no asignada a tu cuenta.");
  }

  return { user, shopper, route, admin };
}

async function syncRouteCompletionIfDone(
  admin: ReturnType<typeof createAdminClient>,
  route: Route
) {
  const { data: openOrders } = await admin
    .from("orders")
    .select("id")
    .eq("route_id", route.id)
    .in("status", [
      "PROGRAMADO",
      "PENDIENTE_CONFIRMACION",
      "PAGO_EN_REVISION",
      "CONFIRMADO_PAGADO",
      "EN_RUTA",
    ])
    .limit(1);

  if (!openOrders || openOrders.length === 0) {
    await admin
      .from("routes")
      .update({
        status: "completada",
        current_lat: null,
        current_lng: null,
        location_updated_at: null,
      })
      .eq("id", route.id);

    if (route.shopper_id) {
      const { data: deliveredOrders } = await admin
        .from("orders")
        .select("id, shopper_fee_usd")
        .eq("route_id", route.id)
        .eq("status", "ENTREGADO")
        .returns<Array<Pick<Order, "id" | "shopper_fee_usd">>>();

      const deliveredList = deliveredOrders ?? [];
      if (deliveredList.length > 0) {
        const sumFees = deliveredList.reduce(
          (acc, o) => acc + Number(o.shopper_fee_usd || 0),
          0
        );
        const minPay = Number(route.guaranteed_min_pay_usd ?? 0);
        const bonus = Math.round((minPay - sumFees) * 100) / 100;

        if (bonus > 0) {
          const { error: bonusErr } = await admin.from("wallets_ledger").insert({
            user_id: route.shopper_id,
            wallet_type: WALLET_TYPE_EARNINGS,
            amount_usd: bonus,
            tx_type: TX_TYPE_CREDIT,
            reference_order_id: null,
            description: `Bono pago mínimo garantizado ruta ${route.scheduled_date}`,
          });
          if (bonusErr) {
            console.error("[Suscrito][Guaranteed Min Pay Error]", bonusErr);
          }
        }
      }
    }
  }
}

export async function checkInRouteAction(
  routeId: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { route, admin } = await requireShopperRoute(routeId);

    const nextStatus = route.status === "planificada" ? "comprando" : route.status;
    const { error } = await admin
      .from("routes")
      .update({
        shopper_checked_in: true,
        status: nextStatus,
      })
      .eq("id", route.id);

    if (error) return { ok: false, error: error.message };

    revalidatePath("/comprador/dashboard");
    revalidatePath(`/comprador/ruta/${route.id}/comprar`);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error al hacer check-in.",
    };
  }
}

export async function startRouteDeliveryAction(routeId: string): Promise<{
  ok: boolean;
  notifications?: WhatsAppSendResult[];
  error?: string;
}> {
  try {
    const { shopper, route, admin } = await requireShopperRoute(routeId);

    await admin
      .from("routes")
      .update({
        status: "en_ruta",
        shopper_checked_in: true,
      })
      .eq("id", route.id);

    const { data: orders } = await admin
      .from("orders")
      .select("*")
      .eq("route_id", route.id)
      .in("status", ["CONFIRMADO_PAGADO", "EN_RUTA"])
      .returns<Order[]>();

    const targetOrders = orders ?? [];
    const toUpdateIds = targetOrders
      .filter((o) => o.status === "CONFIRMADO_PAGADO")
      .map((o) => o.id);

    if (toUpdateIds.length > 0) {
      await admin
        .from("orders")
        .update({ status: "EN_RUTA" })
        .in("id", toUpdateIds);
    }

    const clientIds = Array.from(new Set(targetOrders.map((o) => o.client_id)));
    const { data: clients } =
      clientIds.length > 0
        ? await admin
            .from("users")
            .select("id, full_name, phone")
            .in("id", clientIds)
            .returns<Array<Pick<UserProfile, "id" | "full_name" | "phone">>>()
        : { data: [] };

    const clientMap = new Map((clients ?? []).map((c) => [c.id, c]));
    const vehicleLabel = [shopper.vehicle_model, shopper.vehicle_plate]
      .filter(Boolean)
      .join(" · ") || "Vehículo verificado Suscrito";

    const notifications = await Promise.all(
      targetOrders.map((ord) => {
        const client = clientMap.get(ord.client_id);
        return sendWhatsAppTemplate({
          to: client?.phone ?? "",
          templateName: "suscrito_en_camino",
          variables: [
            client?.full_name?.split(" ")[0] || "Vecino",
            shopper.full_name,
            vehicleLabel,
            ord.delivery_pin,
          ],
        });
      })
    );

    revalidatePath("/comprador/dashboard");
    revalidatePath(`/comprador/ruta/${route.id}/reparto`);
    revalidatePath("/cliente/dashboard");
    return { ok: true, notifications };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "No se pudo iniciar la ruta.",
    };
  }
}

export async function completeDeliveryAction(params: {
  routeId: string;
  orderId: string;
  pin: string;
  bottlesDelivered: number;
  bottlesReturned: number;
}): Promise<{
  ok: boolean;
  notification?: WhatsAppSendResult;
  error?: string;
}> {
  try {
    const { user, route, admin } = await requireShopperRoute(params.routeId);

    const { data: order } = await admin
      .from("orders")
      .select("*")
      .eq("id", params.orderId)
      .eq("route_id", route.id)
      .maybeSingle<Order>();

    if (!order) {
      return { ok: false, error: "Pedido no encontrado en esta ruta." };
    }

    if (order.status !== "EN_RUTA" && order.status !== "CONFIRMADO_PAGADO") {
      return { ok: false, error: "Este pedido ya fue cerrado." };
    }

    if (params.pin.trim() !== order.delivery_pin.trim()) {
      return {
        ok: false,
        error:
          "PIN incorrecto. Verifica el código de 4 dígitos con el cliente.",
      };
    }

    const bottlesDelivered = Math.max(0, Math.round(params.bottlesDelivered));
    const bottlesReturned = Math.max(0, Math.round(params.bottlesReturned));

    const { error: updErr } = await admin
      .from("orders")
      .update({
        status: "ENTREGADO",
        bottles_delivered: bottlesDelivered,
        bottles_returned: bottlesReturned,
      })
      .eq("id", order.id);

    if (updErr) return { ok: false, error: updErr.message };

    const { data: client } = await admin
      .from("users")
      .select("id, full_name, phone, bottle_balance")
      .eq("id", order.client_id)
      .maybeSingle<Pick<UserProfile, "id" | "full_name" | "phone" | "bottle_balance">>();

    if (client) {
      const nextBalance =
        (client.bottle_balance ?? 0) + (bottlesDelivered - bottlesReturned);
      await admin
        .from("users")
        .update({ bottle_balance: Math.max(0, nextBalance) })
        .eq("id", client.id);
    }

    let nextDateLabel = "próxima semana";
    if (order.subscription_id) {
      const { data: sub } = await admin
        .from("subscriptions")
        .select("id, frequency_days, next_run_date")
        .eq("id", order.subscription_id)
        .maybeSingle<Pick<Subscription, "id" | "frequency_days" | "next_run_date">>();

      if (sub) {
        const nextIso = addDaysToIsoDate(sub.next_run_date, sub.frequency_days || 7);
        await admin
          .from("subscriptions")
          .update({ next_run_date: nextIso })
          .eq("id", sub.id);
        nextDateLabel = formatIsoDateEs(nextIso);
      }
    }

    const shopperFee = Number(order.shopper_fee_usd ?? 0);
    if (shopperFee > 0) {
      const { error: ledgerErr } = await admin.from("wallets_ledger").insert({
        user_id: user.id,
        wallet_type: WALLET_TYPE_EARNINGS,
        amount_usd: shopperFee,
        tx_type: TX_TYPE_CREDIT,
        reference_order_id: order.id,
        description: `Entrega completada pedido #${order.id.slice(0, 8)}`,
      });
      if (ledgerErr) {
        console.error("[Suscrito][Delivery Ledger Error]", ledgerErr);
      }
    }

    await syncRouteCompletionIfDone(admin, route);

    const notification = await sendWhatsAppTemplate({
      to: client?.phone ?? "",
      templateName: "suscrito_entregado",
      variables: [
        client?.full_name?.split(" ")[0] || "Vecino",
        bottlesDelivered,
        bottlesReturned,
        nextDateLabel,
      ],
    });

    revalidatePath(`/comprador/ruta/${route.id}/reparto`);
    revalidatePath("/comprador/dashboard");
    revalidatePath("/comprador/billetera");
    revalidatePath("/cliente/dashboard");
    return { ok: true, notification };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error completando entrega.",
    };
  }
}

export async function reportNoShowAction(params: {
  routeId: string;
  orderId: string;
  noShowPhotoPath: string;
}): Promise<{
  ok: boolean;
  notification?: WhatsAppSendResult;
  error?: string;
}> {
  try {
    const { route, admin } = await requireShopperRoute(params.routeId);

    const { data: order } = await admin
      .from("orders")
      .select("*")
      .eq("id", params.orderId)
      .eq("route_id", route.id)
      .maybeSingle<Order>();

    if (!order) {
      return { ok: false, error: "Pedido no encontrado en esta ruta." };
    }

    const { error: updErr } = await admin
      .from("orders")
      .update({
        status: "AUSENTE",
        no_show_photo_url: params.noShowPhotoPath,
      })
      .eq("id", order.id);

    if (updErr) return { ok: false, error: updErr.message };

    const [{ data: client }, { data: slots }] = await Promise.all([
      admin
        .from("users")
        .select("id, full_name, phone")
        .eq("id", order.client_id)
        .maybeSingle<Pick<UserProfile, "id" | "full_name" | "phone">>(),
      admin
        .from("zones_slots")
        .select("*")
        .eq("active", true)
        .returns<ZoneSlot[]>(),
    ]);

    const altSlot =
      (slots ?? []).find((s) => s.id !== route.zone_slot_id) ?? slots?.[0];
    const nextSlotLabel = altSlot
      ? `${formatDayOfWeek(altSlot.day_of_week).toLowerCase()} ${formatSlotRange(
          altSlot.start_time,
          altSlot.end_time
        )}`
      : "próximo bloque disponible";

    await syncRouteCompletionIfDone(admin, route);

    const notification = await sendWhatsAppTemplate({
      to: client?.phone ?? "",
      templateName: "suscrito_cliente_ausente",
      variables: [
        client?.full_name?.split(" ")[0] || "Vecino",
        nextSlotLabel,
        Number(order.shopper_fee_usd ?? 0).toFixed(2),
        `${getAppUrl()}/cliente/dashboard`,
      ],
    });

    revalidatePath(`/comprador/ruta/${route.id}/reparto`);
    revalidatePath("/comprador/dashboard");
    revalidatePath("/cliente/dashboard");
    return { ok: true, notification };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error reportando ausencia.",
    };
  }
}

export async function updateShopperVehicleAction(params: {
  vehicleModel: string;
  vehiclePlate: string;
}): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, error: "No autenticado." };

  const { error } = await supabase
    .from("users")
    .update({
      vehicle_model: params.vehicleModel.trim(),
      vehicle_plate: params.vehiclePlate.trim().toUpperCase(),
    })
    .eq("id", user.id);

  if (error) return { ok: false, error: error.message };

  revalidatePath("/comprador/billetera");
  revalidatePath("/comprador/dashboard");
  return { ok: true };
}
