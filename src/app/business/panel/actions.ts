"use server";

import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import {
  isValidB2BRateType,
  resolveB2BRateValue,
  type B2BRateSnapshot,
  type B2BRateType,
} from "@/lib/b2bRates";
import { getB2BRateSnapshot, type B2BRateCurrency } from "@/lib/bcv";
import { calculateB2BOrderTotals, getUserB2BContext } from "@/lib/business";
import { addDaysToIsoDate, roundMoney, usdToBs } from "@/lib/pricing";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  normalizeB2BBusinessType,
  sanitizeHiddenBusinessTypes,
  type B2BBusinessType,
  type B2BClient,
  type B2BClientFollowup,
  type B2BClientPayment,
  type B2BDeliveryStatus,
  type B2BExpenseCategory,
  type B2BFollowupSource,
  type B2BMemberRole,
  type B2BOrder,
  type B2BOrderItem,
  type B2BPaymentMethod,
  type B2BPaymentModality,
  type B2BPaymentStatus,
  type B2BProduct,
  type B2BProductCost,
  type B2BSupplier,
  type B2BWholesaler,
  type B2BWholesalerPurchaseStatus,
} from "@/types/business";

function getCaracasTodayIso(): string {
  const caracasMs = Date.now() - 4 * 60 * 60 * 1000;
  return new Date(caracasMs).toISOString().slice(0, 10);
}

function revalidateAllBusinessRoutes() {
  revalidatePath("/business");
  revalidatePath("/business/cuenta");
  revalidatePath("/business/panel");
}

async function requireSupplierAccess(supplierId: string) {
  const context = await getUserB2BContext(supplierId);
  if (!context.current) {
    return { ok: false as const, error: "Debes iniciar sesión." };
  }
  if (!context.canManageSupplier) {
    return {
      ok: false as const,
      error: "No tienes permisos de proveedor para esta operación.",
    };
  }
  return {
    ok: true as const,
    userId: context.current.userId,
    admin: createAdminClient(),
  };
}

export async function updateB2BAdvancedRatesAction(payload: {
  supplierId: string;
  refreshApi?: boolean;
  syncUsdtFromApi?: boolean;
  tasaUsdt?: number;
  tasaUsdtIsManual?: boolean;
  customRateBs?: number | null;
  showCatalogPrices?: boolean;
}): Promise<{
  ok: boolean;
  snapshot?: B2BRateSnapshot;
  error?: string;
}> {
  const access = await requireSupplierAccess(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const nowIso = new Date().toISOString();
  const upserts: Array<{ key: string; value: string; updated_at: string }> = [];

  if (typeof payload.tasaUsdtIsManual === "boolean") {
    upserts.push({
      key: "tasa_usdt_manual_override",
      value: payload.tasaUsdtIsManual ? "true" : "false",
      updated_at: nowIso,
    });
  }

  if (
    payload.tasaUsdtIsManual &&
    payload.tasaUsdt !== undefined &&
    Number.isFinite(Number(payload.tasaUsdt)) &&
    Number(payload.tasaUsdt) > 0
  ) {
    upserts.push({
      key: "tasa_usdt_bs",
      value: Number(payload.tasaUsdt).toFixed(2),
      updated_at: nowIso,
    });
  }

  if (payload.customRateBs !== undefined) {
    const val = Number(payload.customRateBs);
    upserts.push({
      key: "b2b_custom_rate_bs",
      value: Number.isFinite(val) && val > 0 ? val.toFixed(2) : "",
      updated_at: nowIso,
    });
  }

  if (typeof payload.showCatalogPrices === "boolean") {
    upserts.push({
      key: "b2b_show_catalog_prices",
      value: payload.showCatalogPrices ? "true" : "false",
      updated_at: nowIso,
    });
  }

  if (upserts.length > 0) {
    const { error: cfgErr } = await access.admin
      .from("system_config")
      .upsert(upserts, { onConflict: "key" });
    if (cfgErr) return { ok: false, error: cfgErr.message };
  }

  const snapshot = await getB2BRateSnapshot({
    forceRefresh: Boolean(payload.refreshApi),
    syncUsdtFromApi: Boolean(payload.syncUsdtFromApi),
  });

  revalidateAllBusinessRoutes();
  return { ok: true, snapshot };
}

export async function updateB2BRateConfigAction(payload: {
  supplierId: string;
  rateMode: B2BRateCurrency;
  refreshNow?: boolean;
}): Promise<{
  ok: boolean;
  tasaBcv?: number;
  tasaBcvEur?: number;
  rateMode?: B2BRateCurrency;
  error?: string;
}> {
  const access = await requireSupplierAccess(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const cleanMode: B2BRateCurrency = payload.rateMode === "EUR" ? "EUR" : "USD";

  const { error: cfgErr } = await access.admin.from("system_config").upsert(
    {
      key: "b2b_rate_mode",
      value: cleanMode,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "key" }
  );

  if (cfgErr) {
    return { ok: false, error: cfgErr.message };
  }

  const bcv = await getB2BRateSnapshot({ forceRefresh: Boolean(payload.refreshNow) });
  revalidateAllBusinessRoutes();

  return {
    ok: true,
    tasaBcv: bcv.tasaBcv,
    tasaBcvEur: bcv.tasaBcvEur,
    rateMode: cleanMode,
  };
}

export async function updateB2BOrderDeliveryStatusAction(payload: {
  supplierId: string;
  orderId: string;
  deliveryStatus: B2BDeliveryStatus;
}): Promise<{ ok: boolean; error?: string }> {
  const access = await requireSupplierAccess(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const { data: order } = await access.admin
    .from("b2b_orders")
    .select("id, paid_usd")
    .eq("id", payload.orderId)
    .eq("supplier_id", payload.supplierId)
    .maybeSingle<{ id: string; paid_usd: number }>();

  if (!order) {
    return { ok: false, error: "Pedido no encontrado." };
  }

  const nowIso = new Date().toISOString();
  const patch: Record<string, unknown> = {
    delivery_status: payload.deliveryStatus,
    updated_at: nowIso,
  };

  if (payload.deliveryStatus === "ENTREGADO") {
    patch.delivered_at = nowIso;
  } else if (
    payload.deliveryStatus === "CANCELADO" &&
    Number(order.paid_usd || 0) <= 0
  ) {
    patch.payment_status = "ANULADO";
  }

  const { error } = await access.admin
    .from("b2b_orders")
    .update(patch)
    .eq("id", payload.orderId)
    .eq("supplier_id", payload.supplierId);

  if (error) return { ok: false, error: error.message };

  revalidateAllBusinessRoutes();
  return { ok: true };
}

export async function recordB2BClientPaymentAction(payload: {
  supplierId: string;
  clientId: string;
  orderId?: string | null;
  amountUsd: number;
  rateType?: B2BRateType;
  rateCurrency?: B2BRateCurrency;
  customRateBs?: number | null;
  paymentMethod: B2BPaymentMethod;
  reference?: string;
  notes?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const access = await requireSupplierAccess(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const amountUsd = roundMoney(Number(payload.amountUsd));
  if (!Number.isFinite(amountUsd) || amountUsd <= 0) {
    return { ok: false, error: "Ingresa un monto en USD mayor a 0." };
  }

  const [{ data: clientRow }, snapshot] = await Promise.all([
    access.admin
      .from("b2b_clients")
      .select("preferred_rate_type, custom_rate_bs")
      .eq("id", payload.clientId)
      .maybeSingle<Pick<B2BClient, "preferred_rate_type" | "custom_rate_bs">>(),
    getB2BRateSnapshot(),
  ]);

  const chosenType: B2BRateType = isValidB2BRateType(payload.rateType)
    ? payload.rateType
    : payload.rateCurrency === "EUR" || payload.rateCurrency === "USD"
    ? payload.rateCurrency
    : isValidB2BRateType(clientRow?.preferred_rate_type)
    ? clientRow.preferred_rate_type
    : "USD";

  const resolved = resolveB2BRateValue(
    chosenType,
    snapshot,
    payload.customRateBs ?? clientRow?.custom_rate_bs
  );
  const nowIso = new Date().toISOString();
  const cleanRef = payload.reference?.trim() || null;
  const cleanNotes = payload.notes?.trim() || null;

  if (payload.orderId) {
    const { data: orderRow } = await access.admin
      .from("b2b_orders")
      .select("id, order_number, total_usd, paid_usd, delivery_status, payment_status")
      .eq("id", payload.orderId)
      .eq("supplier_id", payload.supplierId)
      .eq("client_id", payload.clientId)
      .maybeSingle<{
        id: string;
        order_number: number;
        total_usd: number;
        paid_usd: number;
        delivery_status: B2BDeliveryStatus;
        payment_status: B2BPaymentStatus;
      }>();

    if (!orderRow) {
      return { ok: false, error: "Factura no encontrada para este comercio." };
    }

    const currentBalance = Math.max(
      0,
      roundMoney(Number(orderRow.total_usd || 0) - Number(orderRow.paid_usd || 0))
    );
    if (currentBalance <= 0.009) {
      return { ok: false, error: "Esta factura ya está pagada." };
    }
    if (amountUsd > currentBalance + 0.01) {
      return {
        ok: false,
        error: `El abono no puede superar el saldo pendiente de la factura ($${currentBalance.toFixed(2)}).`,
      };
    }

    const appliedUsd = Math.min(amountUsd, currentBalance);
    const { error: payErr } = await access.admin
      .from("b2b_client_payments")
      .insert({
        supplier_id: payload.supplierId,
        client_id: payload.clientId,
        order_id: payload.orderId,
        amount_usd: appliedUsd,
        amount_bs: usdToBs(appliedUsd, resolved.rateBs),
        exchange_rate_bs: resolved.rateBs,
        exchange_rate_type: resolved.rateType,
        exchange_rate_label: resolved.shortLabel,
        payment_method: payload.paymentMethod,
        reference: cleanRef,
        status: "VERIFICADO",
        paid_at: nowIso,
        recorded_by_user_id: access.userId,
        notes: cleanNotes,
      });

    if (payErr) {
      return { ok: false, error: payErr.message };
    }

    const nextPaidUsd = roundMoney(Number(orderRow.paid_usd || 0) + appliedUsd);
    const totalUsd = roundMoney(Number(orderRow.total_usd || 0));
    const nextStatus: B2BPaymentStatus =
      nextPaidUsd >= totalUsd - 0.01 && totalUsd > 0 ? "PAGADO" : "ABONADO";

    const { error: updErr } = await access.admin
      .from("b2b_orders")
      .update({
        paid_usd: nextPaidUsd,
        payment_status: nextStatus,
        updated_at: nowIso,
      })
      .eq("id", orderRow.id)
      .eq("supplier_id", payload.supplierId);

    if (updErr) {
      return { ok: false, error: updErr.message };
    }

    revalidateAllBusinessRoutes();
    return { ok: true };
  }

  // FIFO allocation (oldest invoice first, capped at total pending balance)
  const { data: candidateOrders, error: openErr } = await access.admin
    .from("b2b_orders")
    .select("id, order_number, total_usd, paid_usd, delivery_status, payment_status")
    .eq("supplier_id", payload.supplierId)
    .eq("client_id", payload.clientId)
    .not("delivery_status", "in", "(POR_COTIZAR,COTIZADO,CANCELADO)")
    .neq("payment_status", "ANULADO")
    .order("order_number", { ascending: true })
    .order("created_at", { ascending: true });

  if (openErr) {
    return { ok: false, error: openErr.message };
  }

  const openOrders = (candidateOrders ?? [])
    .map((o) => ({
      id: o.id as string,
      orderNumber: Number(o.order_number),
      totalUsd: roundMoney(Number(o.total_usd || 0)),
      paidUsd: roundMoney(Number(o.paid_usd || 0)),
      balanceUsd: Math.max(
        0,
        roundMoney(Number(o.total_usd || 0) - Number(o.paid_usd || 0))
      ),
    }))
    .filter((o) => o.balanceUsd > 0.009);

  const totalPendingUsd = roundMoney(
    openOrders.reduce((acc, o) => acc + o.balanceUsd, 0)
  );

  if (totalPendingUsd <= 0.009) {
    return {
      ok: false,
      error: "Este comercio no tiene facturas pendientes por cobrar.",
    };
  }

  if (amountUsd > totalPendingUsd + 0.01) {
    return {
      ok: false,
      error: `El abono no puede superar el saldo pendiente total ($${totalPendingUsd.toFixed(2)}).`,
    };
  }

  let remainingUsd = Math.min(amountUsd, totalPendingUsd);
  const allocations: Array<{
    orderId: string;
    orderNumber: number;
    applyUsd: number;
    nextPaidUsd: number;
    nextStatus: B2BPaymentStatus;
  }> = [];

  for (const ord of openOrders) {
    if (remainingUsd <= 0.009) break;
    const applyUsd = roundMoney(Math.min(remainingUsd, ord.balanceUsd));
    if (applyUsd <= 0) continue;

    const nextPaidUsd = roundMoney(ord.paidUsd + applyUsd);
    const nextStatus: B2BPaymentStatus =
      nextPaidUsd >= ord.totalUsd - 0.01 ? "PAGADO" : "ABONADO";

    allocations.push({
      orderId: ord.id,
      orderNumber: ord.orderNumber,
      applyUsd,
      nextPaidUsd,
      nextStatus,
    });
    remainingUsd = roundMoney(remainingUsd - applyUsd);
  }

  const paymentRows = allocations.map((a) => ({
    supplier_id: payload.supplierId,
    client_id: payload.clientId,
    order_id: a.orderId,
    amount_usd: a.applyUsd,
    amount_bs: usdToBs(a.applyUsd, resolved.rateBs),
    exchange_rate_bs: resolved.rateBs,
    exchange_rate_type: resolved.rateType,
    exchange_rate_label: resolved.shortLabel,
    payment_method: payload.paymentMethod,
    reference: cleanRef,
    status: "VERIFICADO" as const,
    paid_at: nowIso,
    recorded_by_user_id: access.userId,
    notes:
      cleanNotes ||
      (allocations.length > 1
        ? `Abono $${amountUsd.toFixed(2)} aplicado por antigüedad`
        : "Aplicado por antigüedad"),
  }));

  const { error: batchPayErr } = await access.admin
    .from("b2b_client_payments")
    .insert(paymentRows);

  if (batchPayErr) {
    return { ok: false, error: batchPayErr.message };
  }

  for (const a of allocations) {
    const { error: updErr } = await access.admin
      .from("b2b_orders")
      .update({
        paid_usd: a.nextPaidUsd,
        payment_status: a.nextStatus,
        updated_at: nowIso,
      })
      .eq("id", a.orderId)
      .eq("supplier_id", payload.supplierId);

    if (updErr) {
      return { ok: false, error: updErr.message };
    }
  }

  revalidateAllBusinessRoutes();
  return { ok: true };
}

async function requireOwnerOrAdminAccess(supplierId: string) {
  const context = await getUserB2BContext(supplierId);
  if (!context.current) {
    return { ok: false as const, error: "Debes iniciar sesión." };
  }
  const isOwnerOrAdmin =
    context.isAdmin || context.memberRecord?.member_role === "owner";
  if (!isOwnerOrAdmin) {
    return {
      ok: false as const,
      error: "Solo una propietaria de Insumos Fasano o administrador puede aprobar pagos.",
    };
  }
  return {
    ok: true as const,
    userId: context.current.userId,
    admin: createAdminClient(),
  };
}

export async function approveB2BClientPaymentAction(payload: {
  supplierId: string;
  paymentId: string;
  adjustedAmountUsd?: number;
}): Promise<{ ok: boolean; error?: string }> {
  const access = await requireOwnerOrAdminAccess(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const { data: payment, error: fetchErr } = await access.admin
    .from("b2b_client_payments")
    .select("*")
    .eq("id", payload.paymentId)
    .eq("supplier_id", payload.supplierId)
    .maybeSingle<B2BClientPayment>();

  if (fetchErr || !payment) {
    return { ok: false, error: "Comprobante de pago no encontrado." };
  }
  if (payment.status !== "EN_REVISION") {
    return { ok: false, error: "Este pago ya fue procesado anteriormente." };
  }

  const requestedAmount = roundMoney(
    Number(payload.adjustedAmountUsd ?? payment.amount_usd)
  );
  if (!Number.isFinite(requestedAmount) || requestedAmount <= 0) {
    return { ok: false, error: "El monto a aplicar debe ser mayor a 0." };
  }

  const rateBs = Number(payment.exchange_rate_bs || 0);
  const nowIso = new Date().toISOString();

  if (payment.order_id) {
    const { data: orderRow } = await access.admin
      .from("b2b_orders")
      .select("id, order_number, total_usd, paid_usd, delivery_status, payment_status")
      .eq("id", payment.order_id)
      .eq("supplier_id", payload.supplierId)
      .eq("client_id", payment.client_id)
      .maybeSingle<{
        id: string;
        order_number: number;
        total_usd: number;
        paid_usd: number;
        delivery_status: B2BDeliveryStatus;
        payment_status: B2BPaymentStatus;
      }>();

    if (!orderRow) {
      return { ok: false, error: "La factura asociada ya no está disponible." };
    }

    const currentBalance = Math.max(
      0,
      roundMoney(Number(orderRow.total_usd || 0) - Number(orderRow.paid_usd || 0))
    );
    if (currentBalance <= 0.009) {
      return { ok: false, error: "Esta factura ya está pagada en su totalidad." };
    }

    const appliedUsd = Math.min(requestedAmount, currentBalance);
    const { data: claimed, error: claimErr } = await access.admin
      .from("b2b_client_payments")
      .update({
        status: "VERIFICADO",
        amount_usd: appliedUsd,
        amount_bs: rateBs > 0 ? usdToBs(appliedUsd, rateBs) : payment.amount_bs,
        reviewed_by_user_id: access.userId,
        reviewed_at: nowIso,
      })
      .eq("id", payment.id)
      .eq("status", "EN_REVISION")
      .select("id");

    if (claimErr) return { ok: false, error: claimErr.message };
    if (!claimed || claimed.length === 0) {
      return { ok: false, error: "Este pago ya fue procesado por otra propietaria." };
    }

    const nextPaidUsd = roundMoney(Number(orderRow.paid_usd || 0) + appliedUsd);
    const totalUsd = roundMoney(Number(orderRow.total_usd || 0));
    const nextStatus: B2BPaymentStatus =
      nextPaidUsd >= totalUsd - 0.01 && totalUsd > 0 ? "PAGADO" : "ABONADO";

    const { error: updErr } = await access.admin
      .from("b2b_orders")
      .update({
        paid_usd: nextPaidUsd,
        payment_status: nextStatus,
        updated_at: nowIso,
      })
      .eq("id", orderRow.id)
      .eq("supplier_id", payload.supplierId);

    if (updErr) return { ok: false, error: updErr.message };

    revalidateAllBusinessRoutes();
    return { ok: true };
  }

  // General FIFO allocation (oldest unpaid invoice first)
  const { data: candidateOrders, error: openErr } = await access.admin
    .from("b2b_orders")
    .select("id, order_number, total_usd, paid_usd, delivery_status, payment_status")
    .eq("supplier_id", payload.supplierId)
    .eq("client_id", payment.client_id)
    .not("delivery_status", "in", "(POR_COTIZAR,COTIZADO,CANCELADO)")
    .neq("payment_status", "ANULADO")
    .order("order_number", { ascending: true })
    .order("created_at", { ascending: true });

  if (openErr) return { ok: false, error: openErr.message };

  const openOrders = (candidateOrders ?? [])
    .map((o) => ({
      id: o.id as string,
      orderNumber: Number(o.order_number),
      totalUsd: roundMoney(Number(o.total_usd || 0)),
      paidUsd: roundMoney(Number(o.paid_usd || 0)),
      balanceUsd: Math.max(
        0,
        roundMoney(Number(o.total_usd || 0) - Number(o.paid_usd || 0))
      ),
    }))
    .filter((o) => o.balanceUsd > 0.009);

  const totalPendingUsd = roundMoney(
    openOrders.reduce((acc, o) => acc + o.balanceUsd, 0)
  );
  if (totalPendingUsd <= 0.009) {
    return { ok: false, error: "Este comercio no tiene facturas pendientes por cobrar." };
  }

  let remainingUsd = Math.min(requestedAmount, totalPendingUsd);
  const allocations: Array<{
    orderId: string;
    orderNumber: number;
    applyUsd: number;
    nextPaidUsd: number;
    nextStatus: B2BPaymentStatus;
  }> = [];

  for (const ord of openOrders) {
    if (remainingUsd <= 0.009) break;
    const applyUsd = roundMoney(Math.min(remainingUsd, ord.balanceUsd));
    if (applyUsd <= 0) continue;
    const nextPaidUsd = roundMoney(ord.paidUsd + applyUsd);
    const nextStatus: B2BPaymentStatus =
      nextPaidUsd >= ord.totalUsd - 0.01 ? "PAGADO" : "ABONADO";
    allocations.push({
      orderId: ord.id,
      orderNumber: ord.orderNumber,
      applyUsd,
      nextPaidUsd,
      nextStatus,
    });
    remainingUsd = roundMoney(remainingUsd - applyUsd);
  }

  if (allocations.length === 0) {
    return { ok: false, error: "No hay saldo pendiente para aplicar este abono." };
  }

  const firstAlloc = allocations[0];
  const appliedTotalUsd = roundMoney(
    allocations.reduce((acc, a) => acc + a.applyUsd, 0)
  );
  const allocNote =
    allocations.length > 1
      ? `Abono $${appliedTotalUsd.toFixed(2)} aplicado por antigüedad`
      : "Aplicado por antigüedad";

  const { data: claimed, error: claimErr } = await access.admin
    .from("b2b_client_payments")
    .update({
      order_id: firstAlloc.orderId,
      amount_usd: firstAlloc.applyUsd,
      amount_bs:
        rateBs > 0 ? usdToBs(firstAlloc.applyUsd, rateBs) : payment.amount_bs,
      status: "VERIFICADO",
      reviewed_by_user_id: access.userId,
      reviewed_at: nowIso,
      notes: payment.notes || allocNote,
    })
    .eq("id", payment.id)
    .eq("status", "EN_REVISION")
    .select("id");

  if (claimErr) return { ok: false, error: claimErr.message };
  if (!claimed || claimed.length === 0) {
    return { ok: false, error: "Este pago ya fue procesado por otra propietaria." };
  }

  if (allocations.length > 1) {
    const extraRows = allocations.slice(1).map((a) => ({
      supplier_id: payload.supplierId,
      client_id: payment.client_id,
      order_id: a.orderId,
      amount_usd: a.applyUsd,
      amount_bs: rateBs > 0 ? usdToBs(a.applyUsd, rateBs) : null,
      exchange_rate_bs: payment.exchange_rate_bs,
      exchange_rate_type: payment.exchange_rate_type ?? "USD",
      exchange_rate_label: payment.exchange_rate_label ?? null,
      payment_method: payment.payment_method,
      reference: payment.reference,
      proof_url: payment.proof_url,
      status: "VERIFICADO" as const,
      paid_at: payment.paid_at,
      recorded_by_user_id: payment.recorded_by_user_id,
      ai_precheck: payment.ai_precheck ?? null,
      reviewed_by_user_id: access.userId,
      reviewed_at: nowIso,
      notes: allocNote,
    }));

    const { error: extraErr } = await access.admin
      .from("b2b_client_payments")
      .insert(extraRows);
    if (extraErr) return { ok: false, error: extraErr.message };
  }

  for (const a of allocations) {
    const { error: updErr } = await access.admin
      .from("b2b_orders")
      .update({
        paid_usd: a.nextPaidUsd,
        payment_status: a.nextStatus,
        updated_at: nowIso,
      })
      .eq("id", a.orderId)
      .eq("supplier_id", payload.supplierId);

    if (updErr) return { ok: false, error: updErr.message };
  }

  revalidateAllBusinessRoutes();
  return { ok: true };
}

export async function rejectB2BClientPaymentAction(payload: {
  supplierId: string;
  paymentId: string;
  reason?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const access = await requireOwnerOrAdminAccess(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const cleanReason =
    payload.reason?.trim() || "Comprobante no verificado por el proveedor.";

  const { data: updated, error } = await access.admin
    .from("b2b_client_payments")
    .update({
      status: "RECHAZADO",
      rejection_reason: cleanReason,
      reviewed_by_user_id: access.userId,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", payload.paymentId)
    .eq("supplier_id", payload.supplierId)
    .eq("status", "EN_REVISION")
    .select("id");

  if (error) return { ok: false, error: error.message };
  if (!updated || updated.length === 0) {
    return { ok: false, error: "Este pago ya fue procesado." };
  }

  revalidateAllBusinessRoutes();
  return { ok: true };
}

export async function createB2BClientAction(payload: {
  supplierId: string;
  businessName: string;
  contactName?: string;
  phone?: string;
  rif?: string;
  address?: string;
  zone?: string;
  businessType?: B2BBusinessType;
  preferredRateType?: B2BRateType;
  customRateBs?: number | null;
  defaultRequiresIva?: boolean;
  paymentTermsDays?: number;
}): Promise<{ ok: boolean; client?: B2BClient; error?: string }> {
  const access = await requireSupplierAccess(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const businessName = payload.businessName.trim();
  if (!businessName) {
    return { ok: false, error: "El nombre del comercio es obligatorio." };
  }

  const termsDays = Math.max(0, Math.round(Number(payload.paymentTermsDays ?? 14)));
  const preferredRateType: B2BRateType = isValidB2BRateType(payload.preferredRateType)
    ? payload.preferredRateType
    : "USD";
  const customRateVal = Number(payload.customRateBs);
  const customRateBs =
    preferredRateType === "CUSTOM" && Number.isFinite(customRateVal) && customRateVal > 0
      ? Math.round(customRateVal * 100) / 100
      : null;

  const { data: client, error } = await access.admin
    .from("b2b_clients")
    .insert({
      supplier_id: payload.supplierId,
      business_name: businessName,
      contact_name: payload.contactName?.trim() || null,
      phone: payload.phone?.trim() || null,
      rif: payload.rif?.trim() || null,
      address: payload.address?.trim() || null,
      zone: payload.zone?.trim() || null,
      business_type: normalizeB2BBusinessType(payload.businessType),
      preferred_rate_type: preferredRateType,
      custom_rate_bs: customRateBs,
      default_requires_iva: Boolean(payload.defaultRequiresIva),
      payment_terms_days: termsDays,
      active: true,
    })
    .select("*")
    .single<B2BClient>();

  if (error || !client) {
    return { ok: false, error: error?.message || "No se pudo crear el comercio." };
  }

  revalidateAllBusinessRoutes();
  return { ok: true, client };
}

export async function updateB2BClientRateAction(payload: {
  supplierId: string;
  clientId: string;
  preferredRateType: B2BRateType;
  customRateBs?: number | null;
}): Promise<{ ok: boolean; error?: string }> {
  const access = await requireSupplierAccess(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const rateType: B2BRateType = isValidB2BRateType(payload.preferredRateType)
    ? payload.preferredRateType
    : "USD";
  const customVal = Number(payload.customRateBs);
  const customRateBs =
    rateType === "CUSTOM" && Number.isFinite(customVal) && customVal > 0
      ? Math.round(customVal * 100) / 100
      : null;

  const { error } = await access.admin
    .from("b2b_clients")
    .update({
      preferred_rate_type: rateType,
      custom_rate_bs: customRateBs,
    })
    .eq("id", payload.clientId)
    .eq("supplier_id", payload.supplierId);

  if (error) return { ok: false, error: error.message };

  revalidateAllBusinessRoutes();
  return { ok: true };
}

export async function regenerateB2BClientMagicTokenAction(payload: {
  supplierId: string;
  clientId: string;
}): Promise<{ ok: boolean; accessToken?: string; error?: string }> {
  const access = await requireSupplierAccess(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const newToken = randomBytes(16).toString("hex");
  const { error } = await access.admin
    .from("b2b_clients")
    .update({ access_token: newToken })
    .eq("id", payload.clientId)
    .eq("supplier_id", payload.supplierId);

  if (error) return { ok: false, error: error.message };

  revalidateAllBusinessRoutes();
  return { ok: true, accessToken: newToken };
}

export async function updateB2BClientBusinessTypeAction(payload: {
  supplierId: string;
  clientId: string;
  businessType: B2BBusinessType;
}): Promise<{ ok: boolean; error?: string }> {
  const access = await requireSupplierAccess(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const { error } = await access.admin
    .from("b2b_clients")
    .update({
      business_type: normalizeB2BBusinessType(payload.businessType),
    })
    .eq("id", payload.clientId)
    .eq("supplier_id", payload.supplierId);

  if (error) return { ok: false, error: error.message };

  revalidateAllBusinessRoutes();
  return { ok: true };
}

export async function updateB2BClientProfileAction(payload: {
  supplierId: string;
  clientId: string;
  businessName: string;
  contactName?: string;
  phone?: string;
  address?: string | null;
  businessType: B2BBusinessType;
  preferredRateType: B2BRateType;
  customRateBs?: number | null;
}): Promise<{ ok: boolean; error?: string }> {
  const access = await requireSupplierAccess(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const businessName = payload.businessName.trim();
  if (!businessName) {
    return { ok: false, error: "El nombre del comercio es obligatorio." };
  }

  const rateType: B2BRateType = isValidB2BRateType(payload.preferredRateType)
    ? payload.preferredRateType
    : "USD";
  const customVal = Number(payload.customRateBs);
  if (rateType === "CUSTOM" && (!Number.isFinite(customVal) || customVal <= 0)) {
    return {
      ok: false,
      error: "Ingresa una tasa personalizada válida mayor a 0.",
    };
  }
  const customRateBs =
    rateType === "CUSTOM" ? Math.round(customVal * 100) / 100 : null;

  const { error } = await access.admin
    .from("b2b_clients")
    .update({
      business_name: businessName,
      contact_name: payload.contactName?.trim() || null,
      phone: payload.phone?.trim() || null,
      address: payload.address?.trim() || null,
      business_type: normalizeB2BBusinessType(payload.businessType),
      preferred_rate_type: rateType,
      custom_rate_bs: customRateBs,
    })
    .eq("id", payload.clientId)
    .eq("supplier_id", payload.supplierId);

  if (error) return { ok: false, error: error.message };

  revalidateAllBusinessRoutes();
  return { ok: true };
}

export async function createB2BOrderForClientAction(payload: {
  supplierId: string;
  clientId: string;
  items: Array<{ productId: string; qty: number }>;
  includesIva: boolean;
  paymentModality: B2BPaymentModality;
  creditDays?: number;
  scheduledDeliveryDate?: string | null;
  rateType?: B2BRateType;
  rateCurrency?: B2BRateCurrency;
  customRateBs?: number | null;
  notes?: string;
}): Promise<{ ok: boolean; orderNumber?: number; error?: string }> {
  const access = await requireSupplierAccess(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const normalizedMap = new Map<string, number>();
  for (const rawItem of payload.items ?? []) {
    const id = String(rawItem.productId || "").trim();
    const qty = Math.round(Number(rawItem.qty));
    if (!id || !Number.isFinite(qty) || qty < 1 || qty > 500) continue;
    normalizedMap.set(id, Math.min(500, (normalizedMap.get(id) ?? 0) + qty));
  }

  if (normalizedMap.size === 0) {
    return { ok: false, error: "Agrega al menos un producto al pedido." };
  }

  const productIds = Array.from(normalizedMap.keys());

  const [
    { data: supplier },
    { data: client },
    { data: productRows },
    { data: costRows },
    rateSnapshot,
  ] = await Promise.all([
    access.admin
      .from("b2b_suppliers")
      .select("id, default_iva_pct")
      .eq("id", payload.supplierId)
      .maybeSingle<Pick<B2BSupplier, "id" | "default_iva_pct">>(),
    access.admin
      .from("b2b_clients")
      .select("id, address, payment_terms_days, preferred_rate_type, custom_rate_bs")
      .eq("id", payload.clientId)
      .eq("supplier_id", payload.supplierId)
      .maybeSingle<
        Pick<
          B2BClient,
          "id" | "address" | "payment_terms_days" | "preferred_rate_type" | "custom_rate_bs"
        >
      >(),
    access.admin
      .from("b2b_products")
      .select("id, name, presentation, sale_price_usd")
      .eq("supplier_id", payload.supplierId)
      .in("id", productIds),
    access.admin
      .from("b2b_product_costs")
      .select("product_id, cost_price_usd, default_wholesaler_id")
      .eq("supplier_id", payload.supplierId)
      .in("product_id", productIds),
    getB2BRateSnapshot(),
  ]);

  if (!supplier || !client) {
    return { ok: false, error: "Proveedor o comercio no encontrado." };
  }

  const productsById = new Map<
    string,
    Pick<B2BProduct, "id" | "name" | "presentation" | "sale_price_usd">
  >();
  for (const p of productRows ?? []) productsById.set(p.id, p);

  if (productsById.size !== productIds.length) {
    return { ok: false, error: "Algunos productos no son válidos." };
  }

  const costsByProductId = new Map<
    string,
    Pick<B2BProductCost, "product_id" | "cost_price_usd" | "default_wholesaler_id">
  >();
  for (const c of costRows ?? []) costsByProductId.set(c.product_id, c);

  let rawSubtotalUsd = 0;
  const orderItemsToInsert: Array<{
    product_id: string;
    product_name: string;
    presentation: string;
    qty: number;
    unit_price_usd: number;
    line_total_usd: number;
  }> = [];

  for (const [productId, qty] of normalizedMap.entries()) {
    const prod = productsById.get(productId)!;
    const unitPriceUsd = roundMoney(Number(prod.sale_price_usd || 0));
    const lineTotalUsd = roundMoney(unitPriceUsd * qty);
    rawSubtotalUsd = roundMoney(rawSubtotalUsd + lineTotalUsd);

    orderItemsToInsert.push({
      product_id: prod.id,
      product_name: prod.name,
      presentation: prod.presentation,
      qty,
      unit_price_usd: unitPriceUsd,
      line_total_usd: lineTotalUsd,
    });
  }

  const ivaPct = Number(supplier.default_iva_pct ?? 16);
  const totals = calculateB2BOrderTotals({
    subtotalUsd: rawSubtotalUsd,
    includesIva: Boolean(payload.includesIva),
    ivaPct,
  });

  const chosenRateType: B2BRateType = isValidB2BRateType(payload.rateType)
    ? payload.rateType
    : payload.rateCurrency === "EUR" || payload.rateCurrency === "USD"
    ? payload.rateCurrency
    : isValidB2BRateType(client.preferred_rate_type)
    ? client.preferred_rate_type
    : "USD";

  const resolvedRate = resolveB2BRateValue(
    chosenRateType,
    rateSnapshot,
    payload.customRateBs ?? client.custom_rate_bs
  );
  const creditDays =
    payload.paymentModality === "CREDITO"
      ? Math.min(
          180,
          Math.max(
            1,
            Math.round(Number(payload.creditDays || client.payment_terms_days || 14))
          )
        )
      : null;
  const dueDate =
    creditDays !== null
      ? addDaysToIsoDate(getCaracasTodayIso(), creditDays)
      : null;

  const scheduledDeliveryDate =
    payload.scheduledDeliveryDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(payload.scheduledDeliveryDate.trim())
      ? payload.scheduledDeliveryDate.trim()
      : getCaracasTodayIso();

  const { data: createdOrder, error: orderErr } = await access.admin
    .from("b2b_orders")
    .insert({
      supplier_id: payload.supplierId,
      client_id: client.id,
      created_by_user_id: access.userId,
      delivery_status: "RECIBIDO",
      payment_status: "POR_COBRAR",
      payment_modality: payload.paymentModality,
      document_type: payload.includesIva ? "FACTURA_FISCAL" : "NOTA_ENTREGA",
      includes_iva: Boolean(payload.includesIva),
      iva_pct: ivaPct,
      subtotal_usd: totals.subtotal_usd,
      iva_amount_usd: totals.iva_amount_usd,
      total_usd: totals.total_usd,
      paid_usd: 0,
      exchange_rate_bs: resolvedRate.rateBs,
      exchange_rate_type: resolvedRate.rateType,
      exchange_rate_label: resolvedRate.shortLabel,
      delivery_address: client.address || null,
      scheduled_delivery_date: scheduledDeliveryDate,
      credit_days: creditDays,
      due_date: dueDate,
      notes: payload.notes?.trim() || null,
    })
    .select("id, order_number")
    .single<{ id: string; order_number: number }>();

  if (orderErr || !createdOrder) {
    return { ok: false, error: orderErr?.message || "No se pudo crear el pedido." };
  }

  const { data: insertedItems, error: itemsErr } = await access.admin
    .from("b2b_order_items")
    .insert(
      orderItemsToInsert.map((item) => ({
        order_id: createdOrder.id,
        ...item,
      }))
    )
    .select("id, product_id, qty");

  if (itemsErr || !insertedItems) {
    await access.admin.from("b2b_orders").delete().eq("id", createdOrder.id);
    return { ok: false, error: itemsErr?.message || "No se pudieron guardar los ítems." };
  }

  await access.admin.from("b2b_order_item_costs").insert(
    insertedItems.map((inserted) => {
      const costInfo = inserted.product_id
        ? costsByProductId.get(inserted.product_id)
        : undefined;
      const unitCostUsd = roundMoney(Number(costInfo?.cost_price_usd ?? 0));
      const lineCostUsd = roundMoney(unitCostUsd * Number(inserted.qty || 0));

      return {
        order_item_id: inserted.id,
        supplier_id: payload.supplierId,
        wholesaler_id: costInfo?.default_wholesaler_id ?? null,
        unit_cost_usd: unitCostUsd,
        line_cost_usd: lineCostUsd,
      };
    })
  );

  revalidateAllBusinessRoutes();
  return { ok: true, orderNumber: createdOrder.order_number };
}

export async function updateB2BProductAction(payload: {
  supplierId: string;
  productId: string;
  name: string;
  presentation: string;
  salePriceUsd: number;
  costPriceUsd: number;
  inStock: boolean;
  active: boolean;
  hiddenForTypes?: B2BBusinessType[];
}): Promise<{ ok: boolean; error?: string }> {
  const access = await requireSupplierAccess(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const name = payload.name.trim();
  const presentation = payload.presentation.trim();
  const salePriceUsd = roundMoney(Number(payload.salePriceUsd));
  const costPriceUsd = roundMoney(Number(payload.costPriceUsd));

  if (!name || !presentation || !Number.isFinite(salePriceUsd) || salePriceUsd < 0) {
    return { ok: false, error: "Nombre, presentación y precio de venta válidos son obligatorios." };
  }

  if (!Number.isFinite(costPriceUsd) || costPriceUsd < 0) {
    return { ok: false, error: "El costo debe ser mayor o igual a 0." };
  }

  const nowIso = new Date().toISOString();

  const { error: prodErr } = await access.admin
    .from("b2b_products")
    .update({
      name,
      presentation,
      sale_price_usd: salePriceUsd,
      in_stock: payload.inStock,
      active: payload.active,
      ...(payload.hiddenForTypes !== undefined
        ? { hidden_for_types: sanitizeHiddenBusinessTypes(payload.hiddenForTypes) }
        : {}),
      updated_at: nowIso,
    })
    .eq("id", payload.productId)
    .eq("supplier_id", payload.supplierId);

  if (prodErr) return { ok: false, error: prodErr.message };

  const { error: costErr } = await access.admin
    .from("b2b_product_costs")
    .upsert(
      {
        product_id: payload.productId,
        supplier_id: payload.supplierId,
        cost_price_usd: costPriceUsd,
        updated_at: nowIso,
      },
      { onConflict: "product_id" }
    );

  if (costErr) return { ok: false, error: costErr.message };

  revalidateAllBusinessRoutes();
  return { ok: true };
}

export async function createB2BProductAction(payload: {
  supplierId: string;
  sku?: string;
  name: string;
  category: string;
  presentation: string;
  salePriceUsd: number;
  costPriceUsd: number;
  description?: string;
  hiddenForTypes?: B2BBusinessType[];
}): Promise<{ ok: boolean; error?: string }> {
  const access = await requireSupplierAccess(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const name = payload.name.trim();
  const category = payload.category.trim();
  const presentation = payload.presentation.trim();
  const salePriceUsd = roundMoney(Number(payload.salePriceUsd));
  const costPriceUsd = roundMoney(Number(payload.costPriceUsd));

  if (!name || !category || !presentation || !Number.isFinite(salePriceUsd) || salePriceUsd < 0) {
    return { ok: false, error: "Completa nombre, categoría, presentación y precio de venta." };
  }

  const { data: created, error: prodErr } = await access.admin
    .from("b2b_products")
    .insert({
      supplier_id: payload.supplierId,
      sku: payload.sku?.trim() || null,
      name,
      category,
      presentation,
      description: payload.description?.trim() || null,
      sale_price_usd: salePriceUsd,
      hidden_for_types: sanitizeHiddenBusinessTypes(payload.hiddenForTypes),
      in_stock: true,
      active: true,
    })
    .select("id")
    .single<{ id: string }>();

  if (prodErr || !created) {
    return { ok: false, error: prodErr?.message || "No se pudo crear el producto." };
  }

  const { error: costErr } = await access.admin
    .from("b2b_product_costs")
    .insert({
      product_id: created.id,
      supplier_id: payload.supplierId,
      cost_price_usd: Number.isFinite(costPriceUsd) && costPriceUsd >= 0 ? costPriceUsd : 0,
    });

  if (costErr) {
    return { ok: false, error: costErr.message };
  }

  revalidateAllBusinessRoutes();
  return { ok: true };
}

export async function createB2BWholesalerAction(payload: {
  supplierId: string;
  name: string;
  phone?: string;
  location?: string;
  notes?: string;
}): Promise<{ ok: boolean; wholesaler?: B2BWholesaler; error?: string }> {
  const access = await requireSupplierAccess(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const name = payload.name.trim();
  if (!name) {
    return { ok: false, error: "El nombre del mayorista es obligatorio." };
  }

  const { data: wholesaler, error } = await access.admin
    .from("b2b_wholesalers")
    .insert({
      supplier_id: payload.supplierId,
      name,
      phone: payload.phone?.trim() || null,
      location: payload.location?.trim() || null,
      notes: payload.notes?.trim() || null,
      active: true,
    })
    .select("*")
    .single<B2BWholesaler>();

  if (error || !wholesaler) {
    return { ok: false, error: error?.message || "No se pudo registrar el mayorista." };
  }

  revalidateAllBusinessRoutes();
  return { ok: true, wholesaler };
}

export async function recordB2BWholesalerPurchaseAction(payload: {
  supplierId: string;
  wholesalerId: string;
  referenceCode?: string;
  totalUsd: number;
  dueDate?: string;
  orderId?: string | null;
  notes?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const access = await requireSupplierAccess(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const totalUsd = roundMoney(Number(payload.totalUsd));
  if (!payload.wholesalerId || !Number.isFinite(totalUsd) || totalUsd <= 0) {
    return { ok: false, error: "Selecciona un mayorista e ingresa un monto mayor a 0." };
  }

  const { error } = await access.admin
    .from("b2b_wholesaler_purchases")
    .insert({
      supplier_id: payload.supplierId,
      wholesaler_id: payload.wholesalerId,
      order_id: payload.orderId || null,
      reference_code: payload.referenceCode?.trim() || null,
      total_usd: totalUsd,
      paid_usd: 0,
      status: "POR_PAGAR",
      purchased_at: new Date().toISOString(),
      due_date: payload.dueDate?.trim() || null,
      notes: payload.notes?.trim() || null,
    });

  if (error) return { ok: false, error: error.message };

  revalidateAllBusinessRoutes();
  return { ok: true };
}

export async function recordB2BWholesalerPaymentAction(payload: {
  supplierId: string;
  wholesalerId: string;
  purchaseId?: string | null;
  amountUsd: number;
  rateType?: B2BRateType;
  rateCurrency?: B2BRateCurrency;
  customRateBs?: number | null;
  paymentMethod: B2BPaymentMethod;
  reference?: string;
  notes?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const access = await requireSupplierAccess(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const amountUsd = roundMoney(Number(payload.amountUsd));
  if (!payload.wholesalerId || !Number.isFinite(amountUsd) || amountUsd <= 0) {
    return { ok: false, error: "Selecciona un mayorista e ingresa un abono mayor a 0." };
  }

  const snapshot = await getB2BRateSnapshot();
  const chosenType: B2BRateType = isValidB2BRateType(payload.rateType)
    ? payload.rateType
    : payload.rateCurrency === "EUR" || payload.rateCurrency === "USD"
    ? payload.rateCurrency
    : "USD";
  const resolved = resolveB2BRateValue(chosenType, snapshot, payload.customRateBs);
  const rateBs = resolved.rateBs;
  const amountBs = usdToBs(amountUsd, rateBs);
  const purchaseId = payload.purchaseId?.trim() || null;

  const { error: payErr } = await access.admin
    .from("b2b_wholesaler_payments")
    .insert({
      supplier_id: payload.supplierId,
      wholesaler_id: payload.wholesalerId,
      purchase_id: purchaseId,
      amount_usd: amountUsd,
      amount_bs: amountBs,
      exchange_rate_bs: rateBs,
      payment_method: payload.paymentMethod,
      reference: payload.reference?.trim() || null,
      paid_at: new Date().toISOString(),
      recorded_by_user_id: access.userId,
      notes: payload.notes?.trim() || null,
    });

  if (payErr) return { ok: false, error: payErr.message };

  if (purchaseId) {
    const [{ data: purchaseRow }, { data: paymentRows }] = await Promise.all([
      access.admin
        .from("b2b_wholesaler_purchases")
        .select("id, total_usd")
        .eq("id", purchaseId)
        .eq("supplier_id", payload.supplierId)
        .maybeSingle<{ id: string; total_usd: number }>(),
      access.admin
        .from("b2b_wholesaler_payments")
        .select("amount_usd")
        .eq("purchase_id", purchaseId),
    ]);

    if (purchaseRow) {
      const paidUsd = roundMoney(
        (paymentRows ?? []).reduce((acc, p) => acc + Number(p.amount_usd || 0), 0)
      );
      const totalUsd = roundMoney(Number(purchaseRow.total_usd || 0));

      let nextStatus: B2BWholesalerPurchaseStatus = "POR_PAGAR";
      if (paidUsd >= totalUsd - 0.01 && totalUsd > 0) {
        nextStatus = "PAGADO";
      } else if (paidUsd > 0) {
        nextStatus = "ABONADO";
      }

      const { error: updErr } = await access.admin
        .from("b2b_wholesaler_purchases")
        .update({
          paid_usd: paidUsd,
          status: nextStatus,
        })
        .eq("id", purchaseId)
        .eq("supplier_id", payload.supplierId);

      if (updErr) return { ok: false, error: updErr.message };
    }
  }

  revalidateAllBusinessRoutes();
  return { ok: true };
}

export async function createB2BExpenseAction(payload: {
  supplierId: string;
  category: B2BExpenseCategory;
  description: string;
  amountUsd: number;
  orderId?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  const access = await requireSupplierAccess(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const description = payload.description.trim();
  const amountUsd = roundMoney(Number(payload.amountUsd));

  if (!description || !Number.isFinite(amountUsd) || amountUsd <= 0) {
    return { ok: false, error: "Ingresa una descripción y un monto mayor a 0." };
  }

  const { error } = await access.admin.from("b2b_expenses").insert({
    supplier_id: payload.supplierId,
    category: payload.category,
    description,
    amount_usd: amountUsd,
    incurred_at: new Date().toISOString(),
    order_id: payload.orderId || null,
    recorded_by_user_id: access.userId,
  });

  if (error) return { ok: false, error: error.message };

  revalidateAllBusinessRoutes();
  return { ok: true };
}

export async function deleteB2BExpenseAction(payload: {
  supplierId: string;
  expenseId: string;
}): Promise<{ ok: boolean; error?: string }> {
  const access = await requireSupplierAccess(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const { error } = await access.admin
    .from("b2b_expenses")
    .delete()
    .eq("id", payload.expenseId)
    .eq("supplier_id", payload.supplierId);

  if (error) return { ok: false, error: error.message };

  revalidateAllBusinessRoutes();
  return { ok: true };
}

export async function updateB2BClientAddressAction(payload: {
  supplierId: string;
  clientId: string;
  address: string;
  orderId?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  const access = await requireSupplierAccess(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const address = payload.address.trim();
  if (!address) {
    return { ok: false, error: "La dirección y el pin GPS no pueden estar vacíos." };
  }

  const { error: clientErr } = await access.admin
    .from("b2b_clients")
    .update({ address })
    .eq("id", payload.clientId)
    .eq("supplier_id", payload.supplierId);

  if (clientErr) return { ok: false, error: clientErr.message };

  if (payload.orderId) {
    const { error: orderErr } = await access.admin
      .from("b2b_orders")
      .update({
        delivery_address: address,
        updated_at: new Date().toISOString(),
      })
      .eq("id", payload.orderId)
      .eq("supplier_id", payload.supplierId);

    if (orderErr) return { ok: false, error: orderErr.message };
  }

  revalidateAllBusinessRoutes();
  return { ok: true };
}

export async function confirmB2BDeliveryByPinAction(payload: {
  supplierId: string;
  orderId: string;
  pin: string;
}): Promise<{ ok: boolean; error?: string }> {
  const access = await requireSupplierAccess(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const cleanPin = payload.pin.trim();
  if (!cleanPin) {
    return { ok: false, error: "Ingresa el PIN de 4 dígitos del comercio." };
  }

  const { data: order } = await access.admin
    .from("b2b_orders")
    .select("id, delivery_pin, delivery_status")
    .eq("id", payload.orderId)
    .eq("supplier_id", payload.supplierId)
    .maybeSingle<{ id: string; delivery_pin: string; delivery_status: string }>();

  if (!order) {
    return { ok: false, error: "Pedido no encontrado." };
  }

  if (order.delivery_pin !== cleanPin) {
    return {
      ok: false,
      error: "PIN incorrecto. Verifica el código con el comercio.",
    };
  }

  const nowIso = new Date().toISOString();
  const { error } = await access.admin
    .from("b2b_orders")
    .update({
      delivery_status: "ENTREGADO",
      delivered_at: nowIso,
      updated_at: nowIso,
    })
    .eq("id", payload.orderId)
    .eq("supplier_id", payload.supplierId);

  if (error) return { ok: false, error: error.message };

  revalidateAllBusinessRoutes();
  return { ok: true };
}

async function requireSupplierOwnerOrAdmin(supplierId: string) {
  const context = await getUserB2BContext(supplierId);
  if (!context.current) {
    return { ok: false as const, error: "Debes iniciar sesión." };
  }
  const isOwner = context.memberRecord?.member_role === "owner";
  if (!context.isAdmin && !isOwner) {
    return {
      ok: false as const,
      error: "Solo administradores o propietarias pueden gestionar el equipo.",
    };
  }
  return {
    ok: true as const,
    userId: context.current.userId,
    admin: createAdminClient(),
  };
}

export async function upsertB2BSupplierMemberAction(payload: {
  supplierId: string;
  fullName: string;
  email: string;
  password?: string;
  memberRole: B2BMemberRole;
}): Promise<{ ok: boolean; error?: string }> {
  const access = await requireSupplierOwnerOrAdmin(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const fullName = payload.fullName.trim();
  const email = payload.email.trim().toLowerCase();
  const password = payload.password ?? "";
  const memberRole: B2BMemberRole =
    payload.memberRole === "manager" || payload.memberRole === "driver"
      ? payload.memberRole
      : "owner";

  if (!fullName || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Ingresa nombre completo y correo válido." };
  }

  const { data: usersPage, error: listErr } =
    await access.admin.auth.admin.listUsers({ page: 1, perPage: 200 });

  if (listErr) {
    return { ok: false, error: listErr.message };
  }

  const existingAuthUser = (usersPage?.users ?? []).find(
    (u) => u.email?.toLowerCase() === email
  );

  let targetUserId: string;

  if (existingAuthUser) {
    targetUserId = existingAuthUser.id;
  } else {
    if (password.length < 6) {
      return {
        ok: false,
        error:
          "Para un usuario nuevo, ingresa una contraseña de al menos 6 caracteres.",
      };
    }

    const { data: createdUser, error: createErr } =
      await access.admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
          role: "cliente",
          account_mode: "business_supplier",
        },
      });

    if (createErr || !createdUser.user) {
      return {
        ok: false,
        error: createErr?.message || "No se pudo crear el usuario.",
      };
    }
    targetUserId = createdUser.user.id;
  }

  const { error: upsertErr } = await access.admin
    .from("b2b_supplier_members")
    .upsert(
      {
        supplier_id: payload.supplierId,
        user_id: targetUserId,
        member_role: memberRole,
      },
      { onConflict: "supplier_id,user_id" }
    );

  if (upsertErr) {
    return { ok: false, error: upsertErr.message };
  }

  revalidateAllBusinessRoutes();
  return { ok: true };
}

export async function removeB2BSupplierMemberAction(payload: {
  supplierId: string;
  memberId: string;
}): Promise<{ ok: boolean; error?: string }> {
  const access = await requireSupplierOwnerOrAdmin(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const { data: targetMember } = await access.admin
    .from("b2b_supplier_members")
    .select("id, user_id")
    .eq("id", payload.memberId)
    .eq("supplier_id", payload.supplierId)
    .maybeSingle<{ id: string; user_id: string }>();

  if (!targetMember) {
    return { ok: false, error: "Miembro no encontrado." };
  }

  if (targetMember.user_id === access.userId) {
    return {
      ok: false,
      error: "No puedes revocar tu propio acceso desde aquí.",
    };
  }

  const { error } = await access.admin
    .from("b2b_supplier_members")
    .delete()
    .eq("id", payload.memberId)
    .eq("supplier_id", payload.supplierId);

  if (error) return { ok: false, error: error.message };

  revalidateAllBusinessRoutes();
  return { ok: true };
}

export async function upsertB2BClientFollowupAction(payload: {
  supplierId: string;
  clientId: string;
  frequencyDays: number;
  nextDueDate?: string;
  suggestedProducts?: string[];
  customNote?: string;
  source?: B2BFollowupSource;
  active?: boolean;
}): Promise<{ ok: boolean; followup?: B2BClientFollowup; error?: string }> {
  const access = await requireSupplierAccess(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const rawFreq = Number(payload.frequencyDays);
  const frequencyDays = Number.isFinite(rawFreq)
    ? Math.max(0, Math.min(180, Math.round(rawFreq)))
    : 14;
  const todayIso = getCaracasTodayIso();
  const cleanDate = payload.nextDueDate?.trim().slice(0, 10);
  const nextDueDate =
    cleanDate && /^\d{4}-\d{2}-\d{2}$/.test(cleanDate)
      ? cleanDate
      : frequencyDays === 0
      ? todayIso
      : addDaysToIsoDate(todayIso, frequencyDays);

  const suggestedProducts = (payload.suggestedProducts ?? [])
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 5);

  const source: B2BFollowupSource =
    payload.source === "smart_suggestion" ? "smart_suggestion" : "manual";

  const { data, error } = await access.admin
    .from("b2b_client_followups")
    .upsert(
      {
        supplier_id: payload.supplierId,
        client_id: payload.clientId,
        frequency_days: frequencyDays,
        next_due_date: nextDueDate,
        suggested_products: suggestedProducts,
        custom_note: payload.customNote?.trim() || null,
        source,
        active: payload.active ?? true,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "supplier_id,client_id" }
    )
    .select("*")
    .single<B2BClientFollowup>();

  if (error) return { ok: false, error: error.message };

  revalidateAllBusinessRoutes();
  return { ok: true, followup: data };
}

export async function markB2BClientFollowupDoneAction(payload: {
  supplierId: string;
  followupId: string;
}): Promise<{ ok: boolean; followup?: B2BClientFollowup; error?: string }> {
  const access = await requireSupplierAccess(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const { data: existing } = await access.admin
    .from("b2b_client_followups")
    .select("*")
    .eq("id", payload.followupId)
    .eq("supplier_id", payload.supplierId)
    .maybeSingle<B2BClientFollowup>();

  if (!existing) {
    return { ok: false, error: "Seguimiento no encontrado." };
  }

  const nowIso = new Date().toISOString();
  const isSingle = existing.frequency_days <= 0;
  const nextDueDate = isSingle
    ? existing.next_due_date
    : addDaysToIsoDate(getCaracasTodayIso(), existing.frequency_days);

  const { data, error } = await access.admin
    .from("b2b_client_followups")
    .update({
      last_contacted_at: nowIso,
      next_due_date: nextDueDate,
      ...(isSingle ? { active: false } : {}),
      updated_at: nowIso,
    })
    .eq("id", payload.followupId)
    .eq("supplier_id", payload.supplierId)
    .select("*")
    .single<B2BClientFollowup>();

  if (error) return { ok: false, error: error.message };

  revalidateAllBusinessRoutes();
  return { ok: true, followup: data };
}

export async function toggleB2BClientFollowupActiveAction(payload: {
  supplierId: string;
  followupId: string;
  active: boolean;
}): Promise<{ ok: boolean; followup?: B2BClientFollowup; error?: string }> {
  const access = await requireSupplierAccess(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const { data, error } = await access.admin
    .from("b2b_client_followups")
    .update({
      active: payload.active,
      updated_at: new Date().toISOString(),
    })
    .eq("id", payload.followupId)
    .eq("supplier_id", payload.supplierId)
    .select("*")
    .single<B2BClientFollowup>();

  if (error) return { ok: false, error: error.message };

  revalidateAllBusinessRoutes();
  return { ok: true, followup: data };
}

export async function deleteB2BClientFollowupAction(payload: {
  supplierId: string;
  followupId: string;
}): Promise<{ ok: boolean; error?: string }> {
  const access = await requireSupplierAccess(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const { error } = await access.admin
    .from("b2b_client_followups")
    .delete()
    .eq("id", payload.followupId)
    .eq("supplier_id", payload.supplierId);

  if (error) return { ok: false, error: error.message };

  revalidateAllBusinessRoutes();
  return { ok: true };
}

export async function confirmB2BOrderQuoteAction(payload: {
  supplierId: string;
  orderId: string;
  includesIva: boolean;
  creditDays?: number;
  scheduledDeliveryDate?: string | null;
  rateType?: B2BRateType;
  rateCurrency?: B2BRateCurrency;
  customRateBs?: number | null;
  quoteNotes?: string;
  updateCatalogPrices?: boolean;
  items: Array<{
    itemId: string;
    productId: string | null;
    qty: number;
    unitPriceUsd: number;
  }>;
}): Promise<{
  ok: boolean;
  orderNumber?: number;
  subtotalUsd?: number;
  ivaAmountUsd?: number;
  totalUsd?: number;
  exchangeRateBs?: number;
  exchangeRateType?: B2BRateType;
  exchangeRateLabel?: string;
  error?: string;
}> {
  const access = await requireSupplierAccess(payload.supplierId);
  if (!access.ok) return { ok: false, error: access.error };

  const [{ data: order }, { data: supplier }, { data: existingItems }, snapshot] =
    await Promise.all([
      access.admin
        .from("b2b_orders")
        .select("id, order_number, client_id, delivery_status, payment_modality, iva_pct")
        .eq("id", payload.orderId)
        .eq("supplier_id", payload.supplierId)
        .maybeSingle<
          Pick<
            B2BOrder,
            | "id"
            | "order_number"
            | "client_id"
            | "delivery_status"
            | "payment_modality"
            | "iva_pct"
          >
        >(),
      access.admin
        .from("b2b_suppliers")
        .select("id, default_iva_pct")
        .eq("id", payload.supplierId)
        .maybeSingle<Pick<B2BSupplier, "id" | "default_iva_pct">>(),
      access.admin
        .from("b2b_order_items")
        .select("id, product_id, qty")
        .eq("order_id", payload.orderId),
      getB2BRateSnapshot(),
    ]);

  if (!order || !supplier) {
    return { ok: false, error: "Pedido o proveedor no encontrado." };
  }

  if (
    order.delivery_status !== "POR_COTIZAR" &&
    order.delivery_status !== "COTIZADO"
  ) {
    return {
      ok: false,
      error: "Solo puedes cotizar pedidos pendientes o presupuestos abiertos.",
    };
  }

  const existingItemMap = new Map<
    string,
    Pick<B2BOrderItem, "id" | "product_id" | "qty">
  >();
  for (const row of existingItems ?? []) {
    existingItemMap.set(row.id, row);
  }

  const validItems: Array<{
    itemId: string;
    productId: string | null;
    qty: number;
    unitPriceUsd: number;
    lineTotalUsd: number;
  }> = [];
  const removedItemIds: string[] = [];

  for (const raw of payload.items ?? []) {
    const existing = existingItemMap.get(raw.itemId);
    if (!existing) continue;

    const qty = Math.round(Number(raw.qty));
    const unitPriceUsd = roundMoney(Number(raw.unitPriceUsd));

    if (!Number.isFinite(qty) || qty <= 0) {
      removedItemIds.push(existing.id);
      continue;
    }

    if (!Number.isFinite(unitPriceUsd) || unitPriceUsd < 0) {
      return {
        ok: false,
        error: "Todos los precios unitarios deben ser válidos (0 o mayor).",
      };
    }

    const clampedQty = Math.min(500, qty);
    const lineTotalUsd = roundMoney(unitPriceUsd * clampedQty);

    validItems.push({
      itemId: existing.id,
      productId: existing.product_id,
      qty: clampedQty,
      unitPriceUsd,
      lineTotalUsd,
    });
  }

  if (validItems.length === 0) {
    return {
      ok: false,
      error: "El presupuesto debe tener al menos 1 producto con cantidad mayor a 0.",
    };
  }

  if (removedItemIds.length > 0) {
    await access.admin
      .from("b2b_order_item_costs")
      .delete()
      .in("order_item_id", removedItemIds);
    await access.admin
      .from("b2b_order_items")
      .delete()
      .in("id", removedItemIds)
      .eq("order_id", order.id);
  }

  const keptIds = validItems.map((v) => v.itemId);
  const { data: costRows } = await access.admin
    .from("b2b_order_item_costs")
    .select("order_item_id, unit_cost_usd")
    .in("order_item_id", keptIds);

  const unitCostByItemId = new Map<string, number>();
  for (const c of costRows ?? []) {
    unitCostByItemId.set(c.order_item_id, Number(c.unit_cost_usd || 0));
  }

  for (const item of validItems) {
    const { error: itemUpdErr } = await access.admin
      .from("b2b_order_items")
      .update({
        qty: item.qty,
        unit_price_usd: item.unitPriceUsd,
        line_total_usd: item.lineTotalUsd,
      })
      .eq("id", item.itemId)
      .eq("order_id", order.id);

    if (itemUpdErr) {
      return { ok: false, error: itemUpdErr.message };
    }

    const unitCost = unitCostByItemId.get(item.itemId);
    if (unitCost !== undefined) {
      await access.admin
        .from("b2b_order_item_costs")
        .update({ line_cost_usd: roundMoney(unitCost * item.qty) })
        .eq("order_item_id", item.itemId);
    }
  }

  if (payload.updateCatalogPrices) {
    const nowProdIso = new Date().toISOString();
    for (const item of validItems) {
      if (!item.productId) continue;
      await access.admin
        .from("b2b_products")
        .update({
          sale_price_usd: item.unitPriceUsd,
          updated_at: nowProdIso,
        })
        .eq("id", item.productId)
        .eq("supplier_id", payload.supplierId);
    }
  }

  const rawSubtotalUsd = roundMoney(
    validItems.reduce((acc, i) => acc + i.lineTotalUsd, 0)
  );
  const ivaPct = Number(order.iva_pct ?? supplier.default_iva_pct ?? 16);
  const totals = calculateB2BOrderTotals({
    subtotalUsd: rawSubtotalUsd,
    includesIva: Boolean(payload.includesIva),
    ivaPct,
  });

  const chosenType: B2BRateType = isValidB2BRateType(payload.rateType)
    ? payload.rateType
    : payload.rateCurrency === "EUR" || payload.rateCurrency === "USD"
    ? payload.rateCurrency
    : "USD";
  const resolved = resolveB2BRateValue(chosenType, snapshot, payload.customRateBs);
  const rateBs = resolved.rateBs;
  const nowIso = new Date().toISOString();
  const quoteNotes = payload.quoteNotes?.trim() || null;
  const creditDays =
    order.payment_modality === "CREDITO"
      ? Math.min(180, Math.max(1, Math.round(Number(payload.creditDays || 14))))
      : null;
  const dueDate =
    creditDays !== null
      ? addDaysToIsoDate(getCaracasTodayIso(), creditDays)
      : null;

  const scheduledDeliveryDate =
    payload.scheduledDeliveryDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(payload.scheduledDeliveryDate.trim())
      ? payload.scheduledDeliveryDate.trim()
      : undefined;

  const { error: orderUpdErr } = await access.admin
    .from("b2b_orders")
    .update({
      delivery_status: "COTIZADO",
      includes_iva: Boolean(payload.includesIva),
      document_type: payload.includesIva ? "FACTURA_FISCAL" : "NOTA_ENTREGA",
      iva_pct: ivaPct,
      subtotal_usd: totals.subtotal_usd,
      iva_amount_usd: totals.iva_amount_usd,
      total_usd: totals.total_usd,
      exchange_rate_bs: rateBs,
      exchange_rate_type: resolved.rateType,
      exchange_rate_label: resolved.shortLabel,
      ...(scheduledDeliveryDate
        ? { scheduled_delivery_date: scheduledDeliveryDate }
        : {}),
      credit_days: creditDays,
      due_date: dueDate,
      quote_notes: quoteNotes,
      quoted_at: nowIso,
      updated_at: nowIso,
    })
    .eq("id", order.id)
    .eq("supplier_id", payload.supplierId)
    .in("delivery_status", ["POR_COTIZAR", "COTIZADO"]);

  if (orderUpdErr) {
    return { ok: false, error: orderUpdErr.message };
  }

  revalidateAllBusinessRoutes();

  return {
    ok: true,
    orderNumber: order.order_number,
    subtotalUsd: totals.subtotal_usd,
    ivaAmountUsd: totals.iva_amount_usd,
    totalUsd: totals.total_usd,
    exchangeRateBs: rateBs,
    exchangeRateType: resolved.rateType,
    exchangeRateLabel: resolved.shortLabel,
  };
}
