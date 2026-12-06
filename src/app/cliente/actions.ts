"use server";

import { revalidatePath } from "next/cache";
import { getLiveBcvRate } from "@/lib/bcv";
import { createClient } from "@/lib/supabase/server";
import {
  addDaysToIsoDate,
  calculateOrderTotals,
  getNextRunDateForSlot,
} from "@/lib/pricing";
import type {
  Order,
  Product,
  Subscription,
  SubscriptionItemJson,
  ZoneSlot,
} from "@/types/database";

async function loadPricingContext() {
  const supabase = await createClient();
  const [{ data: products }, { tasaBcv }] = await Promise.all([
    supabase
      .from("products")
      .select("*")
      .eq("active", true)
      .returns<Product[]>(),
    getLiveBcvRate(),
  ]);

  const activeProducts = products ?? [];
  const refillProduct =
    activeProducts.find((p) => p.is_swap_item) ?? activeProducts[0] ?? null;
  const containerProduct =
    activeProducts.find((p) => !p.is_swap_item) ?? null;

  return { supabase, refillProduct, containerProduct, tasaBcv };
}

export async function activateSubscriptionAction(payload: {
  fullName: string;
  phone: string;
  address: string;
  zoneSlotId: string;
  hasElevator: boolean;
  bottlesQty: number;
  frequencyDays: 7 | 14 | 30;
  newContainersQty: number;
}): Promise<{ ok: boolean; orderId?: string; subscriptionId?: string; error?: string }> {
  const { supabase, refillProduct, containerProduct, tasaBcv } =
    await loadPricingContext();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Debes iniciar sesión para continuar." };
  }

  const bottlesQty = Math.max(2, Math.round(payload.bottlesQty));
  const newContainersQty = Math.max(0, Math.round(payload.newContainersQty));
  const frequencyDays: 7 | 14 | 30 =
    payload.frequencyDays === 14 || payload.frequencyDays === 30
      ? payload.frequencyDays
      : 7;

  const { data: slot } = await supabase
    .from("zones_slots")
    .select("*")
    .eq("id", payload.zoneSlotId)
    .maybeSingle<ZoneSlot>();

  if (!slot) {
    return { ok: false, error: "El bloque horario seleccionado no es válido." };
  }

  const { error: userErr } = await supabase
    .from("users")
    .update({
      full_name: payload.fullName.trim(),
      phone: payload.phone.trim(),
      address: payload.address.trim(),
      zone_id: slot.id,
      has_elevator: payload.hasElevator,
    })
    .eq("id", user.id);

  if (userErr) {
    return { ok: false, error: userErr.message };
  }

  const unitPriceUsd = refillProduct
    ? Number(refillProduct.base_price_usd) +
      Number(refillProduct.service_fee_shopper_usd) +
      Number(refillProduct.platform_fee_usd)
    : 2.5;

  const itemsJson: SubscriptionItemJson[] = [
    {
      product_id: refillProduct?.id,
      product_name: refillProduct?.name ?? "Recarga Botellón Agua Potable 20L",
      qty: bottlesQty,
      unit_price_usd: unitPriceUsd,
    },
  ];

  const nextRunDate = getNextRunDateForSlot(slot.day_of_week, slot.cutoff_time);

  const { data: existingSub } = await supabase
    .from("subscriptions")
    .select("id")
    .eq("client_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ id: string }>();

  let subscriptionId: string;

  if (existingSub) {
    const { error: subErr } = await supabase
      .from("subscriptions")
      .update({
        frequency_days: frequencyDays,
        zone_slot_id: slot.id,
        next_run_date: nextRunDate,
        status: "activa",
        items_json: itemsJson,
      })
      .eq("id", existingSub.id)
      .eq("client_id", user.id);

    if (subErr) {
      return { ok: false, error: subErr.message };
    }
    subscriptionId = existingSub.id;
  } else {
    const { data: createdSub, error: subErr } = await supabase
      .from("subscriptions")
      .insert({
        client_id: user.id,
        frequency_days: frequencyDays,
        zone_slot_id: slot.id,
        next_run_date: nextRunDate,
        status: "activa",
        items_json: itemsJson,
      })
      .select("id")
      .single<{ id: string }>();

    if (subErr || !createdSub) {
      return {
        ok: false,
        error: subErr?.message || "No se pudo crear la suscripción.",
      };
    }
    subscriptionId = createdSub.id;
  }

  const totals = calculateOrderTotals({
    bottlesQty,
    newContainersQty,
    refillProduct,
    containerProduct,
  });

  const { data: existingOrder } = await supabase
    .from("orders")
    .select("id")
    .eq("client_id", user.id)
    .eq("subscription_id", subscriptionId)
    .eq("status", "PENDIENTE_CONFIRMACION")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ id: string }>();

  let orderId: string;

  if (existingOrder) {
    const { error: ordErr } = await supabase
      .from("orders")
      .update({
        ...totals,
        exchange_rate_bs: tasaBcv,
        bottles_delivered: bottlesQty,
      })
      .eq("id", existingOrder.id)
      .eq("client_id", user.id);

    if (ordErr) {
      return { ok: false, error: ordErr.message };
    }
    orderId = existingOrder.id;
  } else {
    const { data: createdOrder, error: ordErr } = await supabase
      .from("orders")
      .insert({
        subscription_id: subscriptionId,
        client_id: user.id,
        status: "PENDIENTE_CONFIRMACION",
        ...totals,
        exchange_rate_bs: tasaBcv,
        bottles_delivered: bottlesQty,
        bottles_returned: 0,
      })
      .select("id")
      .single<{ id: string }>();

    if (ordErr || !createdOrder) {
      return {
        ok: false,
        error: ordErr?.message || "No se pudo generar la primera orden.",
      };
    }
    orderId = createdOrder.id;
  }

  revalidatePath("/cliente/dashboard");
  return { ok: true, orderId, subscriptionId };
}

export async function toggleSubscriptionPauseAction(
  subscriptionId: string
): Promise<{ ok: boolean; newStatus?: string; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, error: "No autenticado." };

  const { data: sub } = await supabase
    .from("subscriptions")
    .select("id, status")
    .eq("id", subscriptionId)
    .eq("client_id", user.id)
    .maybeSingle<Pick<Subscription, "id" | "status">>();

  if (!sub) return { ok: false, error: "Suscripción no encontrada." };

  const newStatus = sub.status === "activa" ? "pausada" : "activa";
  const { error } = await supabase
    .from("subscriptions")
    .update({ status: newStatus })
    .eq("id", subscriptionId)
    .eq("client_id", user.id);

  if (error) return { ok: false, error: error.message };

  revalidatePath("/cliente/dashboard");
  return { ok: true, newStatus };
}

export async function skipNextDeliveryAction(
  subscriptionId: string,
  pendingOrderId?: string | null
): Promise<{ ok: boolean; nextRunDate?: string; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, error: "No autenticado." };

  const { data: sub } = await supabase
    .from("subscriptions")
    .select("id, frequency_days, next_run_date")
    .eq("id", subscriptionId)
    .eq("client_id", user.id)
    .maybeSingle<Pick<Subscription, "id" | "frequency_days" | "next_run_date">>();

  if (!sub) return { ok: false, error: "Suscripción no encontrada." };

  const nextRunDate = addDaysToIsoDate(sub.next_run_date, sub.frequency_days || 7);

  const { error: subErr } = await supabase
    .from("subscriptions")
    .update({ next_run_date: nextRunDate })
    .eq("id", subscriptionId)
    .eq("client_id", user.id);

  if (subErr) return { ok: false, error: subErr.message };

  if (pendingOrderId) {
    await supabase
      .from("orders")
      .update({ status: "SALTADO" })
      .eq("id", pendingOrderId)
      .eq("client_id", user.id)
      .in("status", ["PROGRAMADO", "PENDIENTE_CONFIRMACION"]);
    revalidatePath(`/cliente/pagar/${pendingOrderId}`);
  }

  revalidatePath("/cliente/dashboard");
  return { ok: true, nextRunDate };
}

export async function updatePendingOrderQtyAction(
  orderId: string,
  bottlesQty: number,
  newContainersQty: number
): Promise<{ ok: boolean; error?: string }> {
  const { supabase, refillProduct, containerProduct, tasaBcv } =
    await loadPricingContext();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, error: "No autenticado." };

  const { data: order } = await supabase
    .from("orders")
    .select("id, subscription_id, status")
    .eq("id", orderId)
    .eq("client_id", user.id)
    .maybeSingle<Pick<Order, "id" | "subscription_id" | "status">>();

  if (!order) return { ok: false, error: "Pedido no encontrado." };
  if (order.status !== "PENDIENTE_CONFIRMACION") {
    return { ok: false, error: "Solo puedes editar cantidades antes de reportar el pago." };
  }

  const safeBottles = Math.max(2, Math.round(bottlesQty));
  const safeContainers = Math.max(0, Math.round(newContainersQty));

  const totals = calculateOrderTotals({
    bottlesQty: safeBottles,
    newContainersQty: safeContainers,
    refillProduct,
    containerProduct,
  });

  const { error: updErr } = await supabase
    .from("orders")
    .update({
      ...totals,
      exchange_rate_bs: tasaBcv,
      bottles_delivered: safeBottles,
    })
    .eq("id", orderId)
    .eq("client_id", user.id);

  if (updErr) return { ok: false, error: updErr.message };

  if (order.subscription_id) {
    const unitPriceUsd = refillProduct
      ? Number(refillProduct.base_price_usd) +
        Number(refillProduct.service_fee_shopper_usd) +
        Number(refillProduct.platform_fee_usd)
      : 2.5;
    await supabase
      .from("subscriptions")
      .update({
        items_json: [
          {
            product_id: refillProduct?.id,
            product_name: refillProduct?.name ?? "Recarga Botellón Agua Potable 20L",
            qty: safeBottles,
            unit_price_usd: unitPriceUsd,
          },
        ],
      })
      .eq("id", order.subscription_id)
      .eq("client_id", user.id);
  }

  revalidatePath(`/cliente/pagar/${orderId}`);
  revalidatePath("/cliente/dashboard");
  return { ok: true };
}

export async function submitPaymentProofAction(
  orderId: string,
  paymentProofPath: string
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, error: "No autenticado." };

  const { data: order } = await supabase
    .from("orders")
    .select("id, status")
    .eq("id", orderId)
    .eq("client_id", user.id)
    .maybeSingle<Pick<Order, "id" | "status">>();

  if (!order) return { ok: false, error: "Pedido no encontrado." };
  if (
    order.status !== "PENDIENTE_CONFIRMACION" &&
    order.status !== "PAGO_EN_REVISION"
  ) {
    return { ok: false, error: "Este pedido ya fue procesado." };
  }

  const { tasaBcv } = await getLiveBcvRate();

  const { error } = await supabase
    .from("orders")
    .update({
      payment_proof_url: paymentProofPath,
      status: "PAGO_EN_REVISION",
      exchange_rate_bs: tasaBcv,
    })
    .eq("id", orderId)
    .eq("client_id", user.id);

  if (error) return { ok: false, error: error.message };

  revalidatePath(`/cliente/pagar/${orderId}`);
  revalidatePath("/cliente/dashboard");
  return { ok: true };
}

export async function rateDeliveredOrderAction(
  orderId: string,
  rating: number
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, error: "No autenticado." };

  const cleanRating = Math.min(5, Math.max(1, Math.round(rating)));

  const { error } = await supabase
    .from("orders")
    .update({ client_rating: cleanRating })
    .eq("id", orderId)
    .eq("client_id", user.id)
    .eq("status", "ENTREGADO");

  if (error) return { ok: false, error: error.message };

  revalidatePath("/cliente/dashboard");
  return { ok: true };
}
