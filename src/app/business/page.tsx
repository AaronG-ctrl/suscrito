import Link from "next/link";
import { redirect } from "next/navigation";
import {
  BusinessCatalogView,
  type B2BAutoRepeatOrder,
  type B2BLastOrderSummary,
  type InitialB2BClientData,
} from "@/components/business/BusinessCatalogView";
import { BusinessWhatsappHeaderButton } from "@/components/business/BusinessWhatsappChannels";
import {
  normalizeVenezuelanWhatsappDigits,
  type B2BWhatsappChannel,
} from "@/lib/b2bWhatsapp";
import { getB2BRatePreference, getLiveBcvRate } from "@/lib/bcv";
import { getDefaultB2BSupplier, getUserB2BContext } from "@/lib/business";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { B2BOrder, B2BOrderItem, B2BProduct } from "@/types/business";

export const dynamic = "force-dynamic";

export default async function BusinessHomePage({
  searchParams,
}: {
  searchParams: Promise<{ repeat?: string }>;
}) {
  const { repeat } = await searchParams;
  const supplier = await getDefaultB2BSupplier();
  const [context, bcv, defaultRateCurrency] = await Promise.all([
    getUserB2BContext(supplier?.id ?? null),
    getLiveBcvRate(),
    getB2BRatePreference(),
  ]);

  if (context.isSupplierMember && !context.isAdmin) {
    redirect("/business/panel");
  }

  const supabase = await createClient();

  let products: B2BProduct[] = [];
  let lastOrder: B2BLastOrderSummary | null = null;
  let autoRepeatOrder: B2BAutoRepeatOrder | null = null;

  if (supplier) {
    const { data: productRows } = await supabase
      .from("b2b_products")
      .select("*")
      .eq("supplier_id", supplier.id)
      .eq("active", true)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });

    products = (productRows ?? []) as B2BProduct[];

    if (context.clientProfile) {
      const { data: latestOrder } = await supabase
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
        >();

      if (latestOrder) {
        const { data: latestItems } = await supabase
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
        const { data: requestedOrder } = await supabase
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
          const { data: requestedItems } = await supabase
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
    }
  }

  const initialClientData: InitialB2BClientData | null = context.current
    ? {
        businessName:
          context.clientProfile?.business_name ??
          context.current.profile?.full_name ??
          "",
        contactName:
          context.clientProfile?.contact_name ??
          context.current.profile?.full_name ??
          "",
        phone:
          context.clientProfile?.phone ?? context.current.profile?.phone ?? "",
        rif: context.clientProfile?.rif ?? "",
        address:
          context.clientProfile?.address ??
          context.current.profile?.address ??
          "",
        defaultRequiresIva: Boolean(context.clientProfile?.default_requires_iva),
      }
    : null;

  const rawPhones = [supplier?.whatsapp_primary, supplier?.whatsapp_secondary].filter(
    (p): p is string => Boolean(p && p.trim())
  );

  const ownerNameByDigits = new Map<string, string>();
  if (supplier && rawPhones.length > 0) {
    const admin = createAdminClient();
    const { data: ownerMembers } = await admin
      .from("b2b_supplier_members")
      .select("user_id")
      .eq("supplier_id", supplier.id)
      .eq("member_role", "owner");

    const ownerUserIds = (ownerMembers ?? []).map(
      (m: { user_id: string }) => m.user_id
    );
    if (ownerUserIds.length > 0) {
      const { data: ownerProfiles } = await admin
        .from("users")
        .select("full_name, phone")
        .in("id", ownerUserIds);

      for (const p of (ownerProfiles ?? []) as Array<{
        full_name: string | null;
        phone: string | null;
      }>) {
        if (!p.phone || !p.full_name) continue;
        const norm = normalizeVenezuelanWhatsappDigits(p.phone);
        if (norm) ownerNameByDigits.set(norm, p.full_name.trim());
      }
    }
  }

  const seenDigits = new Set<string>();
  const whatsappChannels: B2BWhatsappChannel[] = [];
  for (const phone of rawPhones) {
    const norm = normalizeVenezuelanWhatsappDigits(phone);
    if (!norm || seenDigits.has(norm)) continue;
    seenDigits.add(norm);
    const matchedName = ownerNameByDigits.get(norm);
    whatsappChannels.push({
      label: matchedName || `WhatsApp ${whatsappChannels.length + 1}`,
      phone: phone.trim(),
    });
  }

  return (
    <div className="space-y-3.5">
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
          {!context.current && (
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
        tasaBcv={bcv.tasaBcv}
        tasaBcvEur={bcv.tasaBcvEur}
        defaultRateCurrency={defaultRateCurrency}
        ivaPct={Number(supplier?.default_iva_pct ?? 16)}
        whatsappChannels={whatsappChannels}
        supplierName={supplier?.name ?? "Insumos Fasano"}
        isAuthenticated={Boolean(context.current)}
        clientBusinessType={context.clientProfile?.business_type ?? "general"}
        initialClientData={initialClientData}
        lastOrder={lastOrder}
        autoRepeatOrder={autoRepeatOrder}
      />
    </div>
  );
}
