"use server";

import { revalidatePath } from "next/cache";
import {
  getB2BRatePreference,
  getLiveBcvRate,
  type B2BRateCurrency,
} from "@/lib/bcv";
import {
  calculateB2BOrderTotals,
  getDefaultB2BSupplier,
} from "@/lib/business";
import { addDaysToIsoDate, roundMoney, usdToBs } from "@/lib/pricing";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  normalizeB2BBusinessType,
  type B2BBusinessType,
  type B2BClient,
  type B2BPaymentModality,
  type B2BProduct,
  type B2BProductCost,
  type B2BSupplier,
} from "@/types/business";

export interface CreateB2BOrderPayload {
  supplierId: string;
  items: Array<{ productId: string; qty: number }>;
  includesIva: boolean;
  paymentModality: B2BPaymentModality;
  rateCurrency?: B2BRateCurrency;
  businessName: string;
  contactName: string;
  phone: string;
  rif?: string;
  deliveryAddress: string;
  notes?: string;
}

export interface CreateB2BOrderResult {
  ok: boolean;
  orderId?: string;
  orderNumber?: number;
  deliveryPin?: string;
  subtotalUsd?: number;
  ivaAmountUsd?: number;
  includesIva?: boolean;
  totalUsd?: number;
  totalBs?: number;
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

    if (!user) {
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

    const [{ data: productRows }, { data: costRows }, bcv, preferredCurrency] =
      await Promise.all([
        admin
          .from("b2b_products")
          .select("id, name, presentation, sale_price_usd")
          .eq("supplier_id", supplier.id)
          .eq("active", true)
          .in("id", productIds),
        admin
          .from("b2b_product_costs")
          .select("product_id, cost_price_usd, default_wholesaler_id")
          .eq("supplier_id", supplier.id)
          .in("product_id", productIds),
        getLiveBcvRate(),
        getB2BRatePreference(),
      ]);

    const selectedCurrency: B2BRateCurrency =
      payload.rateCurrency === "EUR" || payload.rateCurrency === "USD"
        ? payload.rateCurrency
        : preferredCurrency;
    const effectiveRateBs =
      selectedCurrency === "EUR" ? bcv.tasaBcvEur : bcv.tasaBcv;

    const productsById = new Map<
      string,
      Pick<B2BProduct, "id" | "name" | "presentation" | "sale_price_usd">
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

    const { data: existingClient } = await admin
      .from("b2b_clients")
      .select("*")
      .eq("supplier_id", supplier.id)
      .eq("user_id", user.id)
      .maybeSingle<B2BClient>();

    let clientRecord: B2BClient;

    if (existingClient) {
      const { data: updatedClient, error: updClientErr } = await admin
        .from("b2b_clients")
        .update({
          business_name: businessName,
          contact_name: contactName || existingClient.contact_name,
          phone,
          rif: rif ?? existingClient.rif,
          address: deliveryAddress,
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
            payment_terms_days: 7,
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

    let rawSubtotalUsd = 0;

    for (const [productId, qty] of normalizedMap.entries()) {
      const product = productsById.get(productId)!;
      const unitPriceUsd = roundMoney(Number(product.sale_price_usd || 0));
      const lineTotalUsd = roundMoney(unitPriceUsd * qty);
      rawSubtotalUsd = roundMoney(rawSubtotalUsd + lineTotalUsd);

      orderItemsToInsert.push({
        product_id: product.id,
        product_name: product.name,
        presentation: product.presentation,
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

    const dueDate =
      validModality === "CREDITO"
        ? addDaysToIsoDate(
            getCaracasTodayIso(),
            Math.max(1, Number(clientRecord.payment_terms_days || 7))
          )
        : null;

    const { data: createdOrder, error: orderErr } = await admin
      .from("b2b_orders")
      .insert({
        supplier_id: supplier.id,
        client_id: clientRecord.id,
        created_by_user_id: user.id,
        delivery_status: "RECIBIDO",
        payment_status: "POR_COBRAR",
        payment_modality: validModality,
        document_type: payload.includesIva ? "FACTURA_FISCAL" : "NOTA_ENTREGA",
        includes_iva: Boolean(payload.includesIva),
        iva_pct: ivaPct,
        subtotal_usd: totals.subtotal_usd,
        iva_amount_usd: totals.iva_amount_usd,
        total_usd: totals.total_usd,
        paid_usd: 0,
        exchange_rate_bs: effectiveRateBs,
        delivery_address: deliveryAddress,
        due_date: dueDate,
        notes,
      })
      .select("id, order_number, delivery_pin, total_usd")
      .single<{
        id: string;
        order_number: number;
        delivery_pin: string;
        total_usd: number;
      }>();

    if (orderErr || !createdOrder) {
      return {
        ok: false,
        error: orderErr?.message || "No se pudo crear el pedido B2B.",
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

    revalidatePath("/business");
    revalidatePath("/business/cuenta");
    revalidatePath("/business/panel");

    return {
      ok: true,
      orderId: createdOrder.id,
      orderNumber: createdOrder.order_number,
      deliveryPin: createdOrder.delivery_pin,
      subtotalUsd: totals.subtotal_usd,
      ivaAmountUsd: totals.iva_amount_usd,
      includesIva: Boolean(payload.includesIva),
      totalUsd: Number(createdOrder.total_usd),
      totalBs: usdToBs(Number(createdOrder.total_usd), effectiveRateBs),
    };
  } catch (err) {
    console.error("[B2B createB2BOrderAction]", err);
    return {
      ok: false,
      error: "Ocurrió un error inesperado al registrar tu pedido.",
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
        payment_terms_days: 7,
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

    if (!user) {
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
    const { data: existing } = await admin
      .from("b2b_clients")
      .select("id")
      .eq("supplier_id", supplier.id)
      .eq("user_id", user.id)
      .maybeSingle<{ id: string }>();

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
          payment_terms_days: 7,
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
