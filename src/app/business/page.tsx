import Link from "next/link";
import { redirect } from "next/navigation";
import { MessageCircle } from "lucide-react";
import {
  BusinessCatalogView,
  type B2BAutoRepeatOrder,
  type B2BLastOrderSummary,
  type InitialB2BClientData,
} from "@/components/business/BusinessCatalogView";
import { getB2BRatePreference, getLiveBcvRate } from "@/lib/bcv";
import { getDefaultB2BSupplier, getUserB2BContext } from "@/lib/business";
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

  const whatsappDigits = supplier?.whatsapp_primary?.replace(/[^0-9]/g, "");
  const whatsappUrl = whatsappDigits
    ? `https://wa.me/58${whatsappDigits.replace(/^0/, "")}`
    : null;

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

        {whatsappUrl && (
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noreferrer"
            aria-label="Escribir por WhatsApp"
            className="touch-manipulation inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-ocean transition-colors hover:border-mint/50 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            <MessageCircle className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
            <span className="hidden sm:inline">WhatsApp</span>
          </a>
        )}
      </div>

      <BusinessCatalogView
        supplierId={supplier?.id ?? ""}
        products={products}
        tasaBcv={bcv.tasaBcv}
        tasaBcvEur={bcv.tasaBcvEur}
        defaultRateCurrency={defaultRateCurrency}
        ivaPct={Number(supplier?.default_iva_pct ?? 16)}
        whatsappPrimary={supplier?.whatsapp_primary ?? null}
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
