"use server";

import { revalidatePath } from "next/cache";
import {
  isValidB2BRateType,
  resolveB2BRateValue,
  type B2BRateType,
} from "@/lib/b2bRates";
import { getB2BRateSnapshot } from "@/lib/bcv";
import { getVerifiedB2BMagicClient } from "@/lib/b2bMagicSession";
import { getDefaultB2BSupplier, getUserB2BContext } from "@/lib/business";
import { addDaysToIsoDate, roundMoney, usdToBs } from "@/lib/pricing";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  isB2BOrderBillable,
  normalizeB2BBusinessType,
  type B2BBusinessType,
  type B2BClient,
  type B2BOrder,
  type B2BPaymentModality,
  type B2BProduct,
  type B2BProductCost,
  type B2BSupplier,
} from "@/types/business";
import type { PaymentProofPrecheckResult } from "@/types/domain";

export interface CreateB2BOrderPayload {
  supplierId: string;
  items: Array<{ productId: string; qty: number }>;
  includesIva: boolean;
  paymentModality: B2BPaymentModality;
  rateType?: B2BRateType;
  rateCurrency?: "USD" | "EUR";
  businessName: string;
  contactName: string;
  phone: string;
  rif?: string;
  deliveryAddress: string;
  scheduledDeliveryDate?: string | null;
  notes?: string;
  replaceOrderId?: string | null;
}

export interface CreateB2BOrderResult {
  ok: boolean;
  orderId?: string;
  orderNumber?: number;
  includesIva?: boolean;
  error?: string;
}

function getCaracasTodayIso(): string {
  const caracasMs = Date.now() - 4 * 60 * 60 * 1000;
  return new Date(caracasMs).toISOString().slice(0, 10);
}

function normalizePhoneDigits(phone: string | null | undefined): string {
  const digits = String(phone ?? "").replace(/[^0-9]/g, "");
  if (digits.startsWith("58") && digits.length > 10) {
    return digits.slice(2);
  }
  return digits.replace(/^0+/, "");
}

async function findUnlinkedClientByPhone(
  admin: ReturnType<typeof createAdminClient>,
  supplierId: string,
  phone: string
): Promise<B2BClient | null> {
  const normalizedPhone = normalizePhoneDigits(phone);
  if (normalizedPhone.length < 7) return null;

  const { data: unlinkedClients } = await admin
    .from("b2b_clients")
    .select("*")
    .eq("supplier_id", supplierId)
    .is("user_id", null)
    .order("created_at", { ascending: true });

  const matched = (unlinkedClients ?? []).find(
    (c) => normalizePhoneDigits((c as B2BClient).phone) === normalizedPhone
  );

  return (matched as B2BClient | undefined) ?? null;
}

/**
 * Creates a B2B order from the catalog cart, validating prices server-side,
 * upserting the business client profile, and snapshotting private costs.
 */
export async function createB2BOrderAction(
  payload: CreateB2BOrderPayload
): Promise<CreateB2BOrderResult> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const magicClient = !user
      ? await getVerifiedB2BMagicClient(payload.supplierId)
      : null;

    if (!user && !magicClient) {
      return { ok: false, error: "Debes iniciar sesión para registrar tu pedido." };
    }

    const businessName = payload.businessName.trim();
    const contactName = payload.contactName.trim();
    const phone = payload.phone.trim();
    const rif = payload.rif?.trim() || null;
    const deliveryAddress = payload.deliveryAddress.trim();
    const notes = payload.notes?.trim() || null;

    if (!businessName || !phone || !deliveryAddress) {
      return {
        ok: false,
        error: "Completa el nombre del comercio, teléfono y dirección de entrega.",
      };
    }

    const validModality: B2BPaymentModality =
      payload.paymentModality === "INMEDIATO" ||
      payload.paymentModality === "CREDITO" ||
      payload.paymentModality === "CONTRA_ENTREGA"
        ? payload.paymentModality
        : "CONTRA_ENTREGA";

    const normalizedMap = new Map<string, number>();
    for (const rawItem of payload.items ?? []) {
      const id = String(rawItem.productId || "").trim();
      const qty = Math.round(Number(rawItem.qty));
      if (!id || !Number.isFinite(qty) || qty < 1 || qty > 500) {
        continue;
      }
      normalizedMap.set(id, Math.min(500, (normalizedMap.get(id) ?? 0) + qty));
    }

    if (normalizedMap.size === 0) {
      return { ok: false, error: "Agrega al menos un producto válido al pedido." };
    }

    const productIds = Array.from(normalizedMap.keys());
    const admin = createAdminClient();

    const { data: supplier } = await admin
      .from("b2b_suppliers")
      .select("id, name, default_iva_pct, whatsapp_primary, active")
      .eq("id", payload.supplierId)
      .eq("active", true)
      .maybeSingle<
        Pick<
          B2BSupplier,
          "id" | "name" | "default_iva_pct" | "whatsapp_primary" | "active"
        >
      >();

    if (!supplier) {
      return { ok: false, error: "Proveedor no encontrado o inactivo." };
    }

    const [{ data: productRows }, { data: costRows }, rateSnapshot] =
      await Promise.all([
        admin
          .from("b2b_products")
          .select("id, name, presentation")
          .eq("supplier_id", supplier.id)
          .eq("active", true)
          .in("id", productIds),
        admin
          .from("b2b_product_costs")
          .select("product_id, cost_price_usd, default_wholesaler_id")
          .eq("supplier_id", supplier.id)
          .in("product_id", productIds),
        getB2BRateSnapshot(),
      ]);

    const productsById = new Map<
      string,
      Pick<B2BProduct, "id" | "name" | "presentation">
    >();
    for (const row of productRows ?? []) {
      productsById.set(row.id, row);
    }

    if (productsById.size !== productIds.length) {
      return {
        ok: false,
        error:
          "Algunos productos del carrito ya no están disponibles. Actualiza la página e intenta de nuevo.",
      };
    }

    const costsByProductId = new Map<
      string,
      Pick<B2BProductCost, "product_id" | "cost_price_usd" | "default_wholesaler_id">
    >();
    for (const row of costRows ?? []) {
      costsByProductId.set(row.product_id, row);
    }

    const existingClient = user
      ? (
          await admin
            .from("b2b_clients")
            .select("*")
            .eq("supplier_id", supplier.id)
            .eq("user_id", user.id)
            .maybeSingle<B2BClient>()
        ).data
      : magicClient;

    let clientRecord: B2BClient;

    if (existingClient) {
      const preservedBusinessName =
        existingClient.business_name?.trim() || businessName;
      const { data: updatedClient, error: updClientErr } = await admin
        .from("b2b_clients")
        .update({
          business_name: preservedBusinessName,
          contact_name: contactName || existingClient.contact_name,
          phone: phone || existingClient.phone,
          rif: rif || existingClient.rif,
          address: deliveryAddress || existingClient.address,
          default_requires_iva: Boolean(payload.includesIva),
        })
        .eq("id", existingClient.id)
        .select("*")
        .single<B2BClient>();

      if (updClientErr || !updatedClient) {
        return {
          ok: false,
          error:
            updClientErr?.message ||
            "No se pudo actualizar tu ficha de comercio.",
        };
      }
      clientRecord = updatedClient;
    } else {
      if (!user) {
        return { ok: false, error: "Comercio no encontrado." };
      }
      const unlinkedClient = await findUnlinkedClientByPhone(
        admin,
        supplier.id,
        phone
      );

      if (unlinkedClient) {
        const { data: linkedClient, error: linkClientErr } = await admin
          .from("b2b_clients")
          .update({
            user_id: user.id,
            business_name: businessName,
            contact_name: contactName || unlinkedClient.contact_name,
            phone,
            rif: rif ?? unlinkedClient.rif,
            address: deliveryAddress,
            default_requires_iva: Boolean(payload.includesIva),
          })
          .eq("id", unlinkedClient.id)
          .is("user_id", null)
          .select("*")
          .single<B2BClient>();

        if (linkClientErr || !linkedClient) {
          return {
            ok: false,
            error:
              linkClientErr?.message ||
              "No se pudo vincular tu ficha de comercio.",
          };
        }
        clientRecord = linkedClient;
      } else {
        const { data: insertedClient, error: insClientErr } = await admin
          .from("b2b_clients")
          .insert({
            supplier_id: supplier.id,
            user_id: user.id,
            business_name: businessName,
            contact_name: contactName || null,
            phone,
            rif,
            address: deliveryAddress,
            default_requires_iva: Boolean(payload.includesIva),
            payment_terms_days: 14,
            active: true,
          })
          .select("*")
          .single<B2BClient>();

        if (insClientErr || !insertedClient) {
          return {
            ok: false,
            error:
              insClientErr?.message ||
              "No se pudo registrar tu ficha de comercio.",
          };
        }
        clientRecord = insertedClient;
      }
    }

    const orderItemsToInsert: Array<{
      product_id: string;
      product_name: string;
      presentation: string;
      qty: number;
      unit_price_usd: number;
      line_total_usd: number;
    }> = [];

    for (const [productId, qty] of normalizedMap.entries()) {
      const product = productsById.get(productId)!;

      orderItemsToInsert.push({
        product_id: product.id,
        product_name: product.name,
        presentation: product.presentation,
        qty,
        unit_price_usd: 0,
        line_total_usd: 0,
      });
    }

    const ivaPct = Number(supplier.default_iva_pct ?? 16);
    const chosenRateType: B2BRateType = isValidB2BRateType(payload.rateType)
      ? payload.rateType
      : payload.rateCurrency === "EUR" || payload.rateCurrency === "USD"
      ? payload.rateCurrency
      : isValidB2BRateType(clientRecord.preferred_rate_type)
      ? clientRecord.preferred_rate_type
      : "USD";

    const resolvedRate = resolveB2BRateValue(
      chosenRateType,
      rateSnapshot,
      clientRecord.custom_rate_bs
    );

    const scheduledDeliveryDate =
      payload.scheduledDeliveryDate &&
      /^\d{4}-\d{2}-\d{2}$/.test(payload.scheduledDeliveryDate.trim())
        ? payload.scheduledDeliveryDate.trim()
        : getCaracasTodayIso();

    const { data: createdOrder, error: orderErr } = await admin
      .from("b2b_orders")
      .insert({
        supplier_id: supplier.id,
        client_id: clientRecord.id,
        created_by_user_id: user?.id ?? null,
        delivery_status: "POR_COTIZAR",
        payment_status: "POR_COBRAR",
        payment_modality: validModality,
        document_type: payload.includesIva ? "FACTURA_FISCAL" : "NOTA_ENTREGA",
        includes_iva: Boolean(payload.includesIva),
        iva_pct: ivaPct,
        subtotal_usd: 0,
        iva_amount_usd: 0,
        total_usd: 0,
        paid_usd: 0,
        exchange_rate_bs: resolvedRate.rateBs,
        exchange_rate_type: resolvedRate.rateType,
        exchange_rate_label: resolvedRate.shortLabel,
        delivery_address: deliveryAddress,
        scheduled_delivery_date: scheduledDeliveryDate,
        due_date: null,
        notes,
      })
      .select("id, order_number")
      .single<{
        id: string;
        order_number: number;
      }>();

    if (orderErr || !createdOrder) {
      return {
        ok: false,
        error: orderErr?.message || "No se pudo crear la solicitud de presupuesto.",
      };
    }

    const { data: insertedItems, error: itemsErr } = await admin
      .from("b2b_order_items")
      .insert(
        orderItemsToInsert.map((item) => ({
          order_id: createdOrder.id,
          ...item,
        }))
      )
      .select("id, product_id, qty");

    if (itemsErr || !insertedItems) {
      await admin.from("b2b_orders").delete().eq("id", createdOrder.id);
      return {
        ok: false,
        error:
          itemsErr?.message || "No se pudieron guardar los productos del pedido.",
      };
    }

    const itemCostsToInsert = insertedItems.map((inserted) => {
      const costInfo = inserted.product_id
        ? costsByProductId.get(inserted.product_id)
        : undefined;
      const unitCostUsd = roundMoney(Number(costInfo?.cost_price_usd ?? 0));
      const lineCostUsd = roundMoney(unitCostUsd * Number(inserted.qty || 0));

      return {
        order_item_id: inserted.id,
        supplier_id: supplier.id,
        wholesaler_id: costInfo?.default_wholesaler_id ?? null,
        unit_cost_usd: unitCostUsd,
        line_cost_usd: lineCostUsd,
      };
    });

    const { error: costsInsertErr } = await admin
      .from("b2b_order_item_costs")
      .insert(itemCostsToInsert);

    if (costsInsertErr) {
      console.error("[B2B createB2BOrderAction][item_costs]", costsInsertErr);
    }

    const replaceOrderId = payload.replaceOrderId?.trim();
    if (replaceOrderId && replaceOrderId !== createdOrder.id) {
      await admin
        .from("b2b_orders")
        .update({
          delivery_status: "CANCELADO",
          payment_status: "ANULADO",
          updated_at: new Date().toISOString(),
        })
        .eq("id", replaceOrderId)
        .eq("client_id", clientRecord.id)
        .in("delivery_status", ["POR_COTIZAR", "COTIZADO"]);
    }

    revalidatePath("/business");
    revalidatePath("/business/cuenta");
    revalidatePath("/business/panel");

    return {
      ok: true,
      orderId: createdOrder.id,
      orderNumber: createdOrder.order_number,
      includesIva: Boolean(payload.includesIva),
    };
  } catch (err) {
    console.error("[B2B createB2BOrderAction]", err);
    return {
      ok: false,
      error: "Ocurrió un error inesperado al registrar tu solicitud.",
    };
  }
}

export async function respondToB2BQuoteAction(payload: {
  orderId: string;
  decision: "APPROVE" | "REJECT";
}): Promise<{
  ok: boolean;
  decision?: "APPROVE" | "REJECT";
  orderNumber?: number;
  deliveryPin?: string;
  totalUsd?: number;
  error?: string;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const magicClient = !user ? await getVerifiedB2BMagicClient() : null;

    if (!user && !magicClient) {
      return {
        ok: false,
        error: "Debes iniciar sesión para responder a este presupuesto.",
      };
    }

    const orderId = String(payload.orderId || "").trim();
    if (!orderId) {
      return { ok: false, error: "Presupuesto no especificado." };
    }

    const decision = payload.decision;
    if (decision !== "APPROVE" && decision !== "REJECT") {
      return { ok: false, error: "Decisión inválida." };
    }

    const admin = createAdminClient();
    const { data: order } = await admin
      .from("b2b_orders")
      .select(
        "id, order_number, client_id, delivery_status, payment_modality, delivery_pin, total_usd, credit_days"
      )
      .eq("id", orderId)
      .maybeSingle<
        Pick<
          B2BOrder,
          | "id"
          | "order_number"
          | "client_id"
          | "delivery_status"
          | "payment_modality"
          | "delivery_pin"
          | "total_usd"
          | "credit_days"
        >
      >();

    if (!order) {
      return { ok: false, error: "Presupuesto no encontrado." };
    }

    const { data: client } = await admin
      .from("b2b_clients")
      .select("id, user_id, payment_terms_days")
      .eq("id", order.client_id)
      .maybeSingle<Pick<B2BClient, "id" | "user_id" | "payment_terms_days">>();

    const isOwner = Boolean(
      client &&
        ((user && client.user_id === user.id) ||
          (magicClient && client.id === magicClient.id))
    );
    if (!client || !isOwner) {
      return {
        ok: false,
        error: "No tienes permisos para responder a este presupuesto.",
      };
    }

    if (order.delivery_status !== "COTIZADO") {
      return {
        ok: false,
        error: "Este presupuesto ya fue respondido o aún está en revisión.",
      };
    }

    const nowIso = new Date().toISOString();

    if (decision === "APPROVE") {
      const dueDate =
        order.payment_modality === "CREDITO"
          ? addDaysToIsoDate(
              getCaracasTodayIso(),
              Math.max(
                1,
                Number(order.credit_days || client.payment_terms_days || 14)
              )
            )
          : null;

      const { error: updErr } = await admin
        .from("b2b_orders")
        .update({
          delivery_status: "RECIBIDO",
          payment_status: "POR_COBRAR",
          client_approved_at: nowIso,
          due_date: dueDate,
          updated_at: nowIso,
        })
        .eq("id", order.id)
        .eq("delivery_status", "COTIZADO");

      if (updErr) {
        return { ok: false, error: updErr.message };
      }

      revalidatePath("/business");
      revalidatePath("/business/cuenta");
      revalidatePath("/business/panel");

      return {
        ok: true,
        decision: "APPROVE",
        orderNumber: order.order_number,
        deliveryPin: order.delivery_pin,
        totalUsd: Number(order.total_usd || 0),
      };
    }

    const { error: rejErr } = await admin
      .from("b2b_orders")
      .update({
        delivery_status: "CANCELADO",
        payment_status: "ANULADO",
        client_rejected_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", order.id)
      .eq("delivery_status", "COTIZADO");

    if (rejErr) {
      return { ok: false, error: rejErr.message };
    }

    revalidatePath("/business");
    revalidatePath("/business/cuenta");
    revalidatePath("/business/panel");

    return {
      ok: true,
      decision: "REJECT",
      orderNumber: order.order_number,
      totalUsd: Number(order.total_usd || 0),
    };
  } catch (err) {
    console.error("[B2B respondToB2BQuoteAction]", err);
    return {
      ok: false,
      error: "Ocurrió un error inesperado al procesar tu respuesta.",
    };
  }
}

export async function registerB2BClientAction(payload: {
  businessName: string;
  phone: string;
  email: string;
  password: string;
  businessType?: B2BBusinessType;
}): Promise<{ ok: boolean; userId?: string; error?: string }> {
  try {
    const businessName = payload.businessName.trim();
    const phone = payload.phone.trim();
    const email = payload.email.trim().toLowerCase();
    const password = payload.password;
    const normalizedType = normalizeB2BBusinessType(payload.businessType);

    if (!businessName || !phone || !email) {
      return {
        ok: false,
        error: "Completa el nombre del comercio, WhatsApp y correo.",
      };
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { ok: false, error: "Ingresa un correo electrónico válido." };
    }

    if (!password || password.length < 6) {
      return {
        ok: false,
        error: "La contraseña debe tener al menos 6 caracteres.",
      };
    }

    const supplier = await getDefaultB2BSupplier();
    if (!supplier) {
      return {
        ok: false,
        error: "No se encontró el proveedor activo.",
      };
    }

    const admin = createAdminClient();
    const { data: createdAuth, error: createAuthErr } =
      await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: businessName,
          phone,
          role: "cliente",
          account_mode: "business",
        },
      });

    if (createAuthErr || !createdAuth.user) {
      const msg = String(createAuthErr?.message || "").toLowerCase();
      if (msg.includes("already") || msg.includes("registered")) {
        return {
          ok: false,
          error:
            "Ya existe una cuenta con ese correo. Inicia sesión para entrar.",
        };
      }
      return {
        ok: false,
        error:
          createAuthErr?.message || "No se pudo crear la cuenta del comercio.",
      };
    }

    const newUserId = createdAuth.user.id;
    const matchedClient = await findUnlinkedClientByPhone(
      admin,
      supplier.id,
      phone
    );

    if (matchedClient) {
      const resolvedType =
        normalizedType !== "general"
          ? normalizedType
          : normalizeB2BBusinessType(matchedClient.business_type);
      const { error: linkErr } = await admin
        .from("b2b_clients")
        .update({
          user_id: newUserId,
          business_name: matchedClient.business_name?.trim() || businessName,
          phone,
          business_type: resolvedType,
        })
        .eq("id", matchedClient.id)
        .is("user_id", null);

      if (linkErr) {
        return {
          ok: false,
          error:
            linkErr.message || "Cuenta creada pero falló vincular tu negocio.",
        };
      }
    } else {
      const { error: clientErr } = await admin.from("b2b_clients").insert({
        supplier_id: supplier.id,
        user_id: newUserId,
        business_name: businessName,
        phone,
        business_type: normalizedType,
        default_requires_iva: false,
        payment_terms_days: 14,
        active: true,
      });

      if (clientErr) {
        return {
          ok: false,
          error:
            clientErr.message || "Cuenta creada pero falló vincular tu negocio.",
        };
      }
    }

    revalidatePath("/business");
    revalidatePath("/business/cuenta");
    revalidatePath("/business/panel");

    return { ok: true, userId: newUserId };
  } catch (err) {
    console.error("[B2B registerB2BClientAction]", err);
    return {
      ok: false,
      error: "Ocurrió un error inesperado al registrar tu comercio.",
    };
  }
}

export async function updateOwnB2BClientProfileAction(payload: {
  businessName: string;
  contactName?: string;
  phone: string;
  rif?: string;
  address?: string;
  defaultRequiresIva: boolean;
  businessType?: B2BBusinessType;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const magicClient = !user ? await getVerifiedB2BMagicClient() : null;

    if (!user && !magicClient) {
      return { ok: false, error: "Debes iniciar sesión." };
    }

    const businessName = payload.businessName.trim();
    const phone = payload.phone.trim();
    if (!businessName || !phone) {
      return {
        ok: false,
        error: "Nombre del comercio y WhatsApp son obligatorios.",
      };
    }

    const supplier = await getDefaultB2BSupplier();
    if (!supplier) {
      return { ok: false, error: "Proveedor no disponible." };
    }

    const admin = createAdminClient();
    const existing = user
      ? (
          await admin
            .from("b2b_clients")
            .select("id")
            .eq("supplier_id", supplier.id)
            .eq("user_id", user.id)
            .maybeSingle<{ id: string }>()
        ).data
      : magicClient && magicClient.supplier_id === supplier.id
      ? { id: magicClient.id }
      : null;

    const nextBusinessType =
      payload.businessType !== undefined
        ? normalizeB2BBusinessType(payload.businessType)
        : undefined;

    if (existing) {
      const { error } = await admin
        .from("b2b_clients")
        .update({
          business_name: businessName,
          contact_name: payload.contactName?.trim() || null,
          phone,
          rif: payload.rif?.trim() || null,
          address: payload.address?.trim() || null,
          default_requires_iva: Boolean(payload.defaultRequiresIva),
          ...(nextBusinessType !== undefined
            ? { business_type: nextBusinessType }
            : {}),
        })
        .eq("id", existing.id);

      if (error) return { ok: false, error: error.message };
    } else {
      if (!user) {
        return { ok: false, error: "Comercio no encontrado." };
      }
      const unlinkedClient = await findUnlinkedClientByPhone(
        admin,
        supplier.id,
        phone
      );

      if (unlinkedClient) {
        const { error } = await admin
          .from("b2b_clients")
          .update({
            user_id: user.id,
            business_name: businessName,
            contact_name:
              payload.contactName?.trim() ||
              unlinkedClient.contact_name ||
              null,
            phone,
            rif: payload.rif?.trim() || unlinkedClient.rif || null,
            address: payload.address?.trim() || unlinkedClient.address || null,
            default_requires_iva: Boolean(payload.defaultRequiresIva),
            ...(nextBusinessType !== undefined
              ? { business_type: nextBusinessType }
              : {}),
          })
          .eq("id", unlinkedClient.id)
          .is("user_id", null);

        if (error) return { ok: false, error: error.message };
      } else {
        const { error } = await admin.from("b2b_clients").insert({
          supplier_id: supplier.id,
          user_id: user.id,
          business_name: businessName,
          contact_name: payload.contactName?.trim() || null,
          phone,
          rif: payload.rif?.trim() || null,
          address: payload.address?.trim() || null,
          default_requires_iva: Boolean(payload.defaultRequiresIva),
          business_type: nextBusinessType ?? "general",
          payment_terms_days: 14,
          active: true,
        });

        if (error) return { ok: false, error: error.message };
      }
    }

    revalidatePath("/business");
    revalidatePath("/business/cuenta");
    revalidatePath("/business/panel");
    return { ok: true };
  } catch (err) {
    console.error("[B2B updateOwnB2BClientProfileAction]", err);
    return { ok: false, error: "No se pudieron guardar los datos." };
  }
}

/**
 * Allows a client browsing via their direct link to optionally create
 * an email + password login linked to their existing commerce profile.
 */
export async function upgradeMagicClientToAccountAction(payload: {
  email: string;
  password: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const magicClient = await getVerifiedB2BMagicClient();
    if (!magicClient) {
      return { ok: false, error: "Enlace de comercio no válido." };
    }
    if (magicClient.user_id) {
      return { ok: false, error: "Este comercio ya tiene una cuenta asociada." };
    }

    const email = payload.email.trim().toLowerCase();
    const password = payload.password;
    if (!email || !email.includes("@")) {
      return { ok: false, error: "Ingresa un correo electrónico válido." };
    }
    if (!password || password.length < 6) {
      return { ok: false, error: "La contraseña debe tener al menos 6 caracteres." };
    }

    const admin = createAdminClient();
    const { data: createdUser, error: authErr } =
      await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          role: "cliente",
          full_name: magicClient.business_name,
          phone: magicClient.phone || undefined,
        },
      });

    if (authErr || !createdUser.user) {
      return {
        ok: false,
        error:
          authErr?.message?.toLowerCase().includes("already")
            ? "Ese correo ya está registrado. Inicia sesión con tu clave."
            : authErr?.message || "No se pudo crear la cuenta.",
      };
    }

    const userId = createdUser.user.id;
    await admin.from("users").upsert(
      {
        id: userId,
        email,
        full_name: magicClient.business_name,
        phone: magicClient.phone || null,
        role: "cliente",
      },
      { onConflict: "id" }
    );

    const { error: linkErr } = await admin
      .from("b2b_clients")
      .update({ user_id: userId })
      .eq("id", magicClient.id)
      .is("user_id", null);

    if (linkErr) {
      return { ok: false, error: linkErr.message };
    }

    revalidatePath("/business");
    revalidatePath("/business/cuenta");
    revalidatePath("/business/panel");
    return { ok: true };
  } catch (err) {
    console.error("[B2B upgradeMagicClientToAccountAction]", err);
    return { ok: false, error: "No se pudo crear la cuenta." };
  }
}

export interface SubmitB2BClientPaymentPayload {
  orderId?: string | null;
  amountUsd: number;
  proofPath: string;
  reference?: string;
  notes?: string;
  precheck?: PaymentProofPrecheckResult | null;
}

/**
 * Allows a B2B client (authenticated or magic-link session) to submit a Pago Móvil
 * proof as EN_REVISION, either for a specific invoice or as a general FIFO payment.
 */
export async function submitB2BClientPaymentAction(
  payload: SubmitB2BClientPaymentPayload
): Promise<{ ok: boolean; paymentId?: string; error?: string }> {
  try {
    const supplier = await getDefaultB2BSupplier();
    if (!supplier) {
      return { ok: false, error: "Proveedor no disponible." };
    }

    const context = await getUserB2BContext(supplier.id);
    const client = context.clientProfile;
    if (!client) {
      return {
        ok: false,
        error: "No se pudo identificar tu comercio. Usa tu enlace o inicia sesión.",
      };
    }

    const amountUsd = roundMoney(Number(payload.amountUsd));
    if (!Number.isFinite(amountUsd) || amountUsd <= 0) {
      return { ok: false, error: "Ingresa un monto en USD mayor a 0." };
    }

    const proofPath = payload.proofPath?.trim();
    if (
      !proofPath ||
      !proofPath.startsWith(`b2b/${supplier.id}/${client.id}/`)
    ) {
      return { ok: false, error: "Debes adjuntar un comprobante de pago válido." };
    }

    const admin = createAdminClient();
    const cleanOrderId = payload.orderId?.trim() || null;

    let targetOrderNumber: number | null = null;
    if (cleanOrderId) {
      const { data: orderRow } = await admin
        .from("b2b_orders")
        .select("id, order_number, total_usd, paid_usd, delivery_status, payment_status")
        .eq("id", cleanOrderId)
        .eq("supplier_id", supplier.id)
        .eq("client_id", client.id)
        .maybeSingle<
          Pick<
            B2BOrder,
            "id" | "order_number" | "total_usd" | "paid_usd" | "delivery_status" | "payment_status"
          >
        >();

      if (!orderRow || !isB2BOrderBillable(orderRow)) {
        return { ok: false, error: "Factura no encontrada o no disponible para abono." };
      }

      const balanceUsd = Math.max(
        0,
        roundMoney(Number(orderRow.total_usd || 0) - Number(orderRow.paid_usd || 0))
      );
      if (balanceUsd <= 0.009) {
        return { ok: false, error: "Esta factura ya está pagada." };
      }
      if (amountUsd > balanceUsd + 0.01) {
        return {
          ok: false,
          error: `El abono no puede superar el saldo pendiente de la factura ($${balanceUsd.toFixed(2)}).`,
        };
      }
      targetOrderNumber = orderRow.order_number;
    } else {
      const { data: openRows } = await admin
        .from("b2b_orders")
        .select("total_usd, paid_usd, delivery_status, payment_status")
        .eq("supplier_id", supplier.id)
        .eq("client_id", client.id);

      const totalPendingUsd = roundMoney(
        (openRows ?? [])
          .filter((o) =>
            isB2BOrderBillable(
              o as Pick<B2BOrder, "delivery_status" | "payment_status">
            )
          )
          .reduce(
            (acc, o) =>
              acc +
              Math.max(
                0,
                roundMoney(Number(o.total_usd || 0) - Number(o.paid_usd || 0))
              ),
            0
          )
      );

      if (totalPendingUsd <= 0.009) {
        return { ok: false, error: "Tu cuenta no tiene saldo pendiente." };
      }
      if (amountUsd > totalPendingUsd + 0.01) {
        return {
          ok: false,
          error: `El abono no puede superar tu saldo pendiente total ($${totalPendingUsd.toFixed(2)}).`,
        };
      }
    }

    const snapshot = await getB2BRateSnapshot();
    const chosenType: B2BRateType = isValidB2BRateType(client.preferred_rate_type)
      ? client.preferred_rate_type
      : "USD";
    const resolved = resolveB2BRateValue(chosenType, snapshot, client.custom_rate_bs);

    const detectedRef = payload.precheck?.reference_number?.trim() || "";
    const cleanRef = payload.reference?.trim() || detectedRef || null;
    const defaultNote = cleanOrderId && targetOrderNumber
      ? `Pago móvil reportado para Factura #${String(targetOrderNumber).padStart(3, "0")}`
      : "Abono general reportado (por aplicar por antigüedad)";
    const cleanNotes = payload.notes?.trim() || defaultNote;

    const { data: inserted, error: insertErr } = await admin
      .from("b2b_client_payments")
      .insert({
        supplier_id: supplier.id,
        client_id: client.id,
        order_id: cleanOrderId,
        amount_usd: amountUsd,
        amount_bs: usdToBs(amountUsd, resolved.rateBs),
        exchange_rate_bs: resolved.rateBs,
        exchange_rate_type: resolved.rateType,
        exchange_rate_label: resolved.shortLabel,
        payment_method: "PAGO_MOVIL",
        reference: cleanRef,
        proof_url: proofPath,
        status: "EN_REVISION",
        paid_at: new Date().toISOString(),
        recorded_by_user_id: context.current?.userId ?? null,
        notes: cleanNotes,
        ai_precheck: payload.precheck ?? null,
      })
      .select("id")
      .single<{ id: string }>();

    if (insertErr || !inserted) {
      return {
        ok: false,
        error: insertErr?.message || "No se pudo registrar el comprobante.",
      };
    }

    revalidatePath("/business/cuenta");
    revalidatePath("/business/panel");
    return { ok: true, paymentId: inserted.id };
  } catch (err) {
    console.error("[B2B submitB2BClientPaymentAction]", err);
    return { ok: false, error: "Error inesperado al registrar tu pago." };
  }
}
