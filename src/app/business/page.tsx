import Link from "next/link";
import { redirect } from "next/navigation";
import {
  BusinessCatalogView,
  type B2BAutoRepeatOrder,
  type B2BLastOrderSummary,
  type InitialB2BClientData,
} from "@/components/business/BusinessCatalogView";
import { BusinessWhatsappHeaderButton } from "@/components/business/BusinessWhatsappChannels";
import { BusinessLiveSync } from "@/components/business/BusinessLiveSync";
import {
  normalizeB2BRateType,
  resolveB2BRateValue,
} from "@/lib/b2bRates";
import { getB2BRateSnapshot } from "@/lib/bcv";
import {
  getDefaultB2BSupplier,
  getSupplierWhatsappChannels,
  getUserB2BContext,
} from "@/lib/business";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { B2BOrder, B2BOrderItem, B2BPublicProduct } from "@/types/business";

export const dynamic = "force-dynamic";

export default async function BusinessHomePage({
  searchParams,
}: {
  searchParams: Promise<{ repeat?: string; editQuote?: string }>;
}) {
  const { repeat, editQuote } = await searchParams;
  const supplier = await getDefaultB2BSupplier();
  const context = await getUserB2BContext(supplier?.id ?? null);

  if (context.isSupplierMember && !context.isAdmin) {
    redirect("/business/panel");
  }

  const supabase = await createClient();

  let products: B2BPublicProduct[] = [];
  let catalogPricesById: Record<string, number> | null = null;
  let catalogRate: { rateBs: number; shortLabel: string } | null = null;
  let lastOrder: B2BLastOrderSummary | null = null;
  let autoRepeatOrder: B2BAutoRepeatOrder | null = null;
  let editQuoteOrder: B2BAutoRepeatOrder | null = null;
  let pendingQuotesCount = 0;

  if (supplier) {
    const rateSnapshot = await getB2BRateSnapshot();
    const { data: productRows } = await supabase
      .from("b2b_products")
      .select(
        "id, supplier_id, sku, name, category, presentation, description, image_url, sort_order, in_stock, active, hidden_for_types, created_at, updated_at"
      )
      .eq("supplier_id", supplier.id)
      .eq("active", true)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });

    products = (productRows ?? []) as B2BPublicProduct[];

    if (rateSnapshot.showCatalogPrices) {
      const { data: priceRows } = await supabase
        .from("b2b_products")
        .select("id, sale_price_usd")
        .eq("supplier_id", supplier.id)
        .eq("active", true);
      catalogPricesById = {};
      for (const row of priceRows ?? []) {
        catalogPricesById[row.id] = Number(row.sale_price_usd || 0);
      }
      const clientRateType = normalizeB2BRateType(
        context.clientProfile?.preferred_rate_type ?? "USD"
      );
      const resolved = resolveB2BRateValue(
        clientRateType,
        rateSnapshot,
        context.clientProfile?.custom_rate_bs
      );
      catalogRate = { rateBs: resolved.rateBs, shortLabel: resolved.shortLabel };
    }

    if (context.clientProfile) {
      const clientReader = context.current ? supabase : createAdminClient();
      const [{ data: latestOrder }, { count: quotedCount }] = await Promise.all([
        clientReader
          .from("b2b_orders")
          .select("id, order_number, created_at, includes_iva, payment_modality")
          .eq("client_id", context.clientProfile.id)
          .neq("delivery_status", "CANCELADO")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle<
            Pick<
              B2BOrder,
              "id" | "order_number" | "created_at" | "includes_iva" | "payment_modality"
            >
          >(),
        clientReader
          .from("b2b_orders")
          .select("id", { count: "exact", head: true })
          .eq("client_id", context.clientProfile.id)
          .eq("delivery_status", "COTIZADO"),
      ]);

      pendingQuotesCount = quotedCount ?? 0;

      if (latestOrder) {
        const { data: latestItems } = await clientReader
          .from("b2b_order_items")
          .select("product_id, product_name, presentation, qty")
          .eq("order_id", latestOrder.id)
          .order("created_at", { ascending: true });

        const validItems = (
          (latestItems ?? []) as Array<
            Pick<B2BOrderItem, "product_id" | "product_name" | "presentation" | "qty">
          >
        ).filter((i): i is typeof i & { product_id: string } => Boolean(i.product_id));

        if (validItems.length > 0) {
          lastOrder = {
            id: latestOrder.id,
            orderNumber: latestOrder.order_number,
            createdAt: latestOrder.created_at,
            includesIva: latestOrder.includes_iva,
            paymentModality: latestOrder.payment_modality,
            items: validItems.map((i) => ({
              productId: i.product_id,
              productName: i.product_name,
              presentation: i.presentation,
              qty: i.qty,
            })),
          };
        }
      }

      const repeatId = repeat?.trim();
      if (repeatId) {
        const { data: requestedOrder } = await clientReader
          .from("b2b_orders")
          .select("id, order_number, includes_iva, payment_modality")
          .eq("id", repeatId)
          .eq("client_id", context.clientProfile.id)
          .maybeSingle<
            Pick<
              B2BOrder,
              "id" | "order_number" | "includes_iva" | "payment_modality"
            >
          >();

        if (requestedOrder) {
          const { data: requestedItems } = await clientReader
            .from("b2b_order_items")
            .select("product_id, qty")
            .eq("order_id", requestedOrder.id)
            .order("created_at", { ascending: true });

          const repeatItems = (
            (requestedItems ?? []) as Array<Pick<B2BOrderItem, "product_id" | "qty">>
          )
            .filter((i): i is { product_id: string; qty: number } =>
              Boolean(i.product_id)
            )
            .map((i) => ({ productId: i.product_id, qty: i.qty }));

          if (repeatItems.length > 0) {
            autoRepeatOrder = {
              id: requestedOrder.id,
              orderNumber: requestedOrder.order_number,
              includesIva: requestedOrder.includes_iva,
              paymentModality: requestedOrder.payment_modality,
              items: repeatItems,
            };
          }
        }
      }

      const editQuoteId = editQuote?.trim();
      if (editQuoteId) {
        const { data: quoteOrder } = await clientReader
          .from("b2b_orders")
          .select(
            "id, order_number, includes_iva, payment_modality, scheduled_delivery_date, delivery_address, notes"
          )
          .eq("id", editQuoteId)
          .eq("client_id", context.clientProfile.id)
          .in("delivery_status", ["POR_COTIZAR", "COTIZADO"])
          .maybeSingle<
            Pick<
              B2BOrder,
              | "id"
              | "order_number"
              | "includes_iva"
              | "payment_modality"
              | "scheduled_delivery_date"
              | "delivery_address"
              | "notes"
            >
          >();

        if (quoteOrder) {
          const { data: quoteItems } = await clientReader
            .from("b2b_order_items")
            .select("product_id, qty")
            .eq("order_id", quoteOrder.id)
            .order("created_at", { ascending: true });

          const editItems = (
            (quoteItems ?? []) as Array<Pick<B2BOrderItem, "product_id" | "qty">>
          )
            .filter((i): i is { product_id: string; qty: number } =>
              Boolean(i.product_id)
            )
            .map((i) => ({ productId: i.product_id, qty: i.qty }));

          if (editItems.length > 0) {
            editQuoteOrder = {
              id: quoteOrder.id,
              orderNumber: quoteOrder.order_number,
              includesIva: quoteOrder.includes_iva,
              paymentModality: quoteOrder.payment_modality,
              scheduledDeliveryDate: quoteOrder.scheduled_delivery_date,
              deliveryAddress: quoteOrder.delivery_address,
              notes: quoteOrder.notes,
              items: editItems,
            };
          }
        }
      }
    }
  }

  const initialClientData: InitialB2BClientData | null =
    context.current || context.clientProfile
      ? {
          businessName:
            context.clientProfile?.business_name ??
            context.current?.profile?.full_name ??
            "",
          contactName:
            context.clientProfile?.contact_name ??
            context.current?.profile?.full_name ??
            "",
          phone:
            context.clientProfile?.phone ??
            context.current?.profile?.phone ??
            "",
          rif: context.clientProfile?.rif ?? "",
          address:
            context.clientProfile?.address ??
            context.current?.profile?.address ??
            "",
          defaultRequiresIva: Boolean(
            context.clientProfile?.default_requires_iva
          ),
        }
      : null;

  const whatsappChannels = await getSupplierWhatsappChannels(supplier);

  return (
    <div className="space-y-3.5">
      {(context.current || context.clientProfile) && (
        <BusinessLiveSync scope="client" />
      )}
      <div className="flex items-center justify-between gap-3 px-0.5">
        <div className="min-w-0">
          <h1 className="truncate text-lg font-extrabold tracking-tight text-ocean sm:text-xl dark:text-slate-100">
            {supplier?.name ?? "Insumos Fasano"}
          </h1>
          <p className="truncate text-xs text-secondary">
            {context.clientProfile
              ? `Hola, ${context.clientProfile.business_name}`
              : `${supplier?.city ?? "Caracas"} · ${
                  supplier?.schedule_text ?? "Lun–Sáb 8:00 am – 6:00 pm"
                }`}
          </p>
          {!context.current && !context.clientProfile && (
            <Link
              href="/business/registro"
              className="mt-0.5 inline-block text-[11px] font-semibold text-ocean underline decoration-mint decoration-2 underline-offset-2 dark:text-mint"
            >
              ¿Eres comercio? Crea tu cuenta en 20s →
            </Link>
          )}
        </div>

        <BusinessWhatsappHeaderButton
          supplierName={supplier?.name ?? "Insumos Fasano"}
          channels={whatsappChannels}
        />
      </div>

      <BusinessCatalogView
        supplierId={supplier?.id ?? ""}
        products={products}
        ivaPct={Number(supplier?.default_iva_pct ?? 16)}
        whatsappChannels={whatsappChannels}
        supplierName={supplier?.name ?? "Insumos Fasano"}
        isAuthenticated={Boolean(context.current || context.clientProfile)}
        clientBusinessType={context.clientProfile?.business_type ?? "general"}
        pendingQuotesCount={pendingQuotesCount}
        initialClientData={initialClientData}
        lastOrder={lastOrder}
        autoRepeatOrder={autoRepeatOrder}
        editQuoteOrder={editQuoteOrder}
        catalogPricesById={catalogPricesById}
        catalogRate={catalogRate}
      />
    </div>
  );
}
