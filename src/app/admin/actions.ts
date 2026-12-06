"use server";

import { revalidatePath } from "next/cache";
import { getLiveBcvRate } from "@/lib/bcv";
import { formatDayOfWeek, formatSlotRange } from "@/lib/pricing";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  TX_TYPE_CREDIT,
  TX_TYPE_DEBIT,
  WALLET_TYPE_OPERATING,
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

async function requireAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("No autenticado.");
  }

  const { data: profile } = await supabase
    .from("users")
    .select("role")
    .eq("id", user.id)
    .maybeSingle<{ role: UserRole }>();

  const role: UserRole =
    profile?.role ??
    ((user.user_metadata?.role as UserRole | undefined) || "cliente");

  if (role !== "admin") {
    throw new Error("Solo administradores pueden ejecutar esta acción.");
  }

  return { user, admin: createAdminClient() };
}

export async function syncBcvRateAction(): Promise<{
  ok: boolean;
  tasaBcv?: number;
  error?: string;
}> {
  try {
    await requireAdmin();
    const result = await getLiveBcvRate({ forceRefresh: true });
    revalidatePath("/admin/dashboard");
    revalidatePath("/");
    revalidatePath("/cliente/dashboard");
    return { ok: true, tasaBcv: result.tasaBcv };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error sincronizando tasa BCV.",
    };
  }
}

export async function updateSystemConfigAction(params: {
  tasaBcvBs: string;
  pagoMovilInfo: string;
  binancePayInfo: string;
  binanceQrPath?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const { admin } = await requireAdmin();
    const nowIso = new Date().toISOString();

    const parsedTasa = Number(params.tasaBcvBs);
    if (!Number.isFinite(parsedTasa) || parsedTasa <= 0) {
      return { ok: false, error: "La tasa BCV debe ser un número mayor a 0." };
    }

    const rows: Array<{ key: string; value: string; updated_at: string }> = [
      {
        key: "tasa_bcv_bs",
        value: parsedTasa.toFixed(2),
        updated_at: nowIso,
      },
      {
        key: "pago_movil_info",
        value: params.pagoMovilInfo.trim(),
        updated_at: nowIso,
      },
      {
        key: "binance_pay_info",
        value: params.binancePayInfo.trim(),
        updated_at: nowIso,
      },
    ];

    if (params.binanceQrPath !== undefined && params.binanceQrPath !== null) {
      rows.push({
        key: "binance_qr_path",
        value: params.binanceQrPath,
        updated_at: nowIso,
      });
    }

    const { error } = await admin
      .from("system_config")
      .upsert(rows, { onConflict: "key" });

    if (error) return { ok: false, error: error.message };

    revalidatePath("/admin/dashboard");
    revalidatePath("/");
    revalidatePath("/cliente/dashboard");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error guardando configuración.",
    };
  }
}

export async function approveOrderPaymentAction(orderId: string): Promise<{
  ok: boolean;
  notification?: WhatsAppSendResult;
  error?: string;
}> {
  try {
    const { admin } = await requireAdmin();

    const { data: order } = await admin
      .from("orders")
      .select("*")
      .eq("id", orderId)
      .maybeSingle<Order>();

    if (!order) return { ok: false, error: "Pedido no encontrado." };

    const { error: updErr } = await admin
      .from("orders")
      .update({ status: "CONFIRMADO_PAGADO" })
      .eq("id", order.id);

    if (updErr) return { ok: false, error: updErr.message };

    await admin
      .from("receipt_validations")
      .update({ validation_status: "aprobado" })
      .eq("order_id", order.id);

    const [{ data: client }, { data: sub }] = await Promise.all([
      admin
        .from("users")
        .select("id, full_name, phone, zone_id")
        .eq("id", order.client_id)
        .maybeSingle<Pick<UserProfile, "id" | "full_name" | "phone" | "zone_id">>(),
      order.subscription_id
        ? admin
            .from("subscriptions")
            .select("zone_slot_id")
            .eq("id", order.subscription_id)
            .maybeSingle<Pick<Subscription, "zone_slot_id">>()
        : Promise.resolve({ data: null }),
    ]);

    let slotLabel = "tu próximo bloque programado";
    const slotId = sub?.zone_slot_id ?? client?.zone_id;
    if (slotId) {
      const { data: slot } = await admin
        .from("zones_slots")
        .select("*")
        .eq("id", slotId)
        .maybeSingle<ZoneSlot>();
      if (slot) {
        slotLabel = `${formatDayOfWeek(slot.day_of_week).toLowerCase()} de ${formatSlotRange(
          slot.start_time,
          slot.end_time
        )}`;
      }
    }

    const notification = await sendWhatsAppTemplate({
      to: client?.phone ?? "",
      templateName: "suscrito_pago_aprobado",
      variables: [
        client?.full_name?.split(" ")[0] || "Vecino",
        slotLabel,
        order.bottles_delivered ?? 2,
      ],
    });

    revalidatePath("/admin/dashboard");
    revalidatePath("/cliente/dashboard");
    revalidatePath(`/cliente/pagar/${order.id}`);
    return { ok: true, notification };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error aprobando pago.",
    };
  }
}

export async function rejectOrderPaymentAction(orderId: string): Promise<{
  ok: boolean;
  error?: string;
}> {
  try {
    const { admin } = await requireAdmin();

    const { error } = await admin
      .from("orders")
      .update({
        status: "PENDIENTE_CONFIRMACION",
        payment_proof_url: null,
      })
      .eq("id", orderId);

    if (error) return { ok: false, error: error.message };

    await admin
      .from("receipt_validations")
      .update({ validation_status: "incidencia" })
      .eq("order_id", orderId);

    revalidatePath("/admin/dashboard");
    revalidatePath("/cliente/dashboard");
    revalidatePath(`/cliente/pagar/${orderId}`);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error rechazando comprobante.",
    };
  }
}

export async function createRouteAction(params: {
  shopperId: string;
  zoneSlotId: string;
  scheduledDate: string;
  guaranteedMinPayUsd: number;
  operatingBudgetUsd: number;
  orderIds: string[];
}): Promise<{ ok: boolean; routeId?: string; error?: string }> {
  try {
    const { admin } = await requireAdmin();

    if (!params.shopperId || !params.zoneSlotId || !params.scheduledDate) {
      return { ok: false, error: "Selecciona comprador, zona y fecha." };
    }

    const { data: route, error: routeErr } = await admin
      .from("routes")
      .insert({
        shopper_id: params.shopperId,
        zone_slot_id: params.zoneSlotId,
        scheduled_date: params.scheduledDate,
        status: "planificada",
        guaranteed_min_pay_usd: Math.max(0, Number(params.guaranteedMinPayUsd) || 15),
        operating_budget_assigned_usd: Math.max(
          0,
          Number(params.operatingBudgetUsd) || 0
        ),
        shopper_checked_in: false,
      })
      .select("id")
      .single<Pick<Route, "id">>();

    if (routeErr || !route) {
      return {
        ok: false,
        error: routeErr?.message || "No se pudo crear la ruta.",
      };
    }

    if (params.orderIds.length > 0) {
      await admin
        .from("orders")
        .update({ route_id: route.id })
        .in("id", params.orderIds);
    }

    const budget = Number(params.operatingBudgetUsd) || 0;
    if (budget > 0) {
      const { error: ledgerErr } = await admin.from("wallets_ledger").insert({
        user_id: params.shopperId,
        wallet_type: WALLET_TYPE_OPERATING,
        amount_usd: budget,
        tx_type: TX_TYPE_CREDIT,
        reference_order_id: null,
        description: `Fondo operativo ruta ${params.scheduledDate}`,
      });
      if (ledgerErr) {
        console.error("[Suscrito][Route Budget Ledger Error]", ledgerErr);
      }
    }

    revalidatePath("/admin/dashboard");
    revalidatePath("/comprador/dashboard");
    revalidatePath("/comprador/billetera");
    return { ok: true, routeId: route.id };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error creando la ruta.",
    };
  }
}

export async function assignOrdersToRouteAction(params: {
  routeId: string;
  orderIds: string[];
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const { admin } = await requireAdmin();
    if (params.orderIds.length === 0) {
      return { ok: false, error: "Selecciona al menos un pedido." };
    }

    const { error } = await admin
      .from("orders")
      .update({ route_id: params.routeId })
      .in("id", params.orderIds);

    if (error) return { ok: false, error: error.message };

    revalidatePath("/admin/dashboard");
    revalidatePath("/comprador/dashboard");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error asignando pedidos.",
    };
  }
}

export async function resolveReceiptValidationAction(
  validationId: string,
  status: "aprobado" | "incidencia"
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { admin } = await requireAdmin();

    const { error } = await admin
      .from("receipt_validations")
      .update({ validation_status: status })
      .eq("id", validationId);

    if (error) return { ok: false, error: error.message };

    revalidatePath("/admin/dashboard");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error actualizando factura.",
    };
  }
}

export async function addWalletLedgerEntryAction(params: {
  userId: string;
  walletType: string;
  amountUsd: number;
  txType: string;
  description: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const { admin } = await requireAdmin();
    const amount = Number(params.amountUsd);
    if (!params.userId || !Number.isFinite(amount) || amount === 0) {
      return { ok: false, error: "Ingresa un usuario y monto válido." };
    }

    const txType = amount >= 0 ? TX_TYPE_CREDIT : TX_TYPE_DEBIT;
    const { error } = await admin.from("wallets_ledger").insert({
      user_id: params.userId,
      wallet_type: params.walletType,
      amount_usd: Math.abs(amount),
      tx_type: txType,
      reference_order_id: null,
      description: params.description.trim() || txType,
    });

    if (error) return { ok: false, error: error.message };

    revalidatePath("/admin/dashboard");
    revalidatePath("/comprador/billetera");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error registrando movimiento.",
    };
  }
}

export async function adjustClientBottleBalanceAction(
  clientId: string,
  newBalance: number
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { admin } = await requireAdmin();
    const clean = Math.max(0, Math.round(newBalance));

    const { error } = await admin
      .from("users")
      .update({ bottle_balance: clean })
      .eq("id", clientId);

    if (error) return { ok: false, error: error.message };

    revalidatePath("/admin/dashboard");
    revalidatePath("/cliente/dashboard");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error ajustando envases.",
    };
  }
}

export async function toggleShopperVerifiedAction(
  shopperId: string,
  isVerified: boolean
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { admin } = await requireAdmin();

    const { error } = await admin
      .from("users")
      .update({ is_verified_shopper: isVerified })
      .eq("id", shopperId);

    if (error) return { ok: false, error: error.message };

    revalidatePath("/admin/dashboard");
    revalidatePath("/comprador/dashboard");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error verificando comprador.",
    };
  }
}

export async function updateUserRoleAction(
  userId: string,
  role: UserRole
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { admin } = await requireAdmin();

    const { error } = await admin
      .from("users")
      .update({ role })
      .eq("id", userId);

    if (error) return { ok: false, error: error.message };

    revalidatePath("/admin/dashboard");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error actualizando rol.",
    };
  }
}
