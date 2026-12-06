import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Clock,
  MapPin,
  Phone,
  ReceiptText,
} from "lucide-react";
import {
  BusinessCatalogView,
  type B2BAutoRepeatOrder,
  type B2BLastOrderSummary,
  type InitialB2BClientData,
} from "@/components/business/BusinessCatalogView";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { getLiveBcvRate } from "@/lib/bcv";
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
  const [context, bcv] = await Promise.all([
    getUserB2BContext(supplier?.id ?? null),
    getLiveBcvRate(),
  ]);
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

  return (
    <div className="space-y-4">
      <Card variant="dark" padding="md" className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full bg-mint/20 blur-2xl"
        />
        <div className="relative space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="success">Catálogo vigente</Badge>
            <Badge variant="info">
              {products.length} productos · IVA opcional (
              {Number(supplier?.default_iva_pct ?? 16).toFixed(0)}%)
            </Badge>
          </div>

          <div className="space-y-1">
            <h1 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
              {supplier?.name ?? "Insumos Fasano"}
            </h1>
            <p className="text-xs leading-relaxed text-slate-200 sm:text-sm">
              {supplier?.tagline ??
                "Empaques, desechables y artículos de limpieza para restaurantes y comercios."}
            </p>
          </div>

          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-300">
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5 text-mint" />
              {supplier?.city ?? "Caracas"}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5 text-mint" />
              {supplier?.schedule_text ?? "Lun–Sáb 8:00 am – 6:00 pm"}
            </span>
            <span className="inline-flex items-center gap-1">
              <Phone className="h-3.5 w-3.5 text-mint" />
              {supplier?.whatsapp_primary ?? "0412-0156213"}
              {supplier?.whatsapp_secondary
                ? ` / ${supplier.whatsapp_secondary}`
                : ""}
            </span>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <Link
              href="/business/cuenta"
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-mint px-3.5 text-xs font-bold text-ink transition-colors hover:bg-mint-hover sm:text-sm"
            >
              <ReceiptText className="h-4 w-4" />
              Mi cuenta y saldo
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>

            {context.canManageSupplier && (
              <Link
                href="/business/panel"
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-white/20 sm:text-sm"
              >
                <BarChart3 className="h-4 w-4 text-mint" />
                Panel proveedor
              </Link>
            )}
          </div>
        </div>
      </Card>

      <BusinessCatalogView
        supplierId={supplier?.id ?? ""}
        products={products}
        tasaBcv={bcv.tasaBcv}
        ivaPct={Number(supplier?.default_iva_pct ?? 16)}
        whatsappPrimary={supplier?.whatsapp_primary ?? null}
        supplierName={supplier?.name ?? "Insumos Fasano"}
        isAuthenticated={Boolean(context.current)}
        initialClientData={initialClientData}
        lastOrder={lastOrder}
        autoRepeatOrder={autoRepeatOrder}
      />
    </div>
  );
}
