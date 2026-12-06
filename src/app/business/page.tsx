import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Clock,
  FileText,
  MapPin,
  PackageCheck,
  Phone,
  ReceiptText,
  ShieldCheck,
  Store,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { getDefaultB2BSupplier, getUserB2BContext } from "@/lib/business";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function BusinessHomePage() {
  const supplier = await getDefaultB2BSupplier();
  const context = await getUserB2BContext(supplier?.id ?? null);
  const supabase = await createClient();

  let activeProductsCount = 0;
  let categoriesCount = 0;

  if (supplier) {
    const { data: products } = await supabase
      .from("b2b_products")
      .select("id, category")
      .eq("supplier_id", supplier.id)
      .eq("active", true);

    if (products) {
      activeProductsCount = products.length;
      categoriesCount = new Set(products.map((p) => p.category)).size;
    }
  }

  const primaryPhoneClean = supplier?.whatsapp_primary?.replace(/[^0-9]/g, "");
  const primaryWaHref = primaryPhoneClean
    ? `https://wa.me/58${primaryPhoneClean.replace(/^0/, "")}`
    : null;

  return (
    <div className="space-y-4">
      <Card variant="dark" padding="lg" className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-mint/20 blur-2xl"
        />
        <div className="relative space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="success">Piloto B2B activo</Badge>
            <Badge variant="info">
              IVA opcional ({Number(supplier?.default_iva_pct ?? 16).toFixed(0)}%) o Nota de entrega
            </Badge>
          </div>

          <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            {supplier?.name ?? "Insumos Fasano"}
          </h1>

          <p className="text-sm leading-relaxed text-slate-200">
            {supplier?.tagline ??
              "Empaques, desechables y artículos de limpieza para restaurantes y comercios."}
          </p>

          <div className="grid gap-2 pt-1 text-xs text-slate-300 sm:grid-cols-3">
            <div className="flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-mint" />
              <span>{supplier?.city ?? "Caracas"}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 shrink-0 text-mint" />
              <span>{supplier?.schedule_text ?? "Lun–Sáb 8:00 am – 6:00 pm"}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Phone className="h-3.5 w-3.5 shrink-0 text-mint" />
              <span>
                {supplier?.whatsapp_primary ?? "0412-0156213"}
                {supplier?.whatsapp_secondary ? ` / ${supplier.whatsapp_secondary}` : ""}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            <Link
              href="/business/cuenta"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-mint px-4 text-sm font-bold text-ink transition-colors hover:bg-mint-hover"
            >
              <ReceiptText className="h-4 w-4" />
              Ver mi cuenta y saldo
              <ArrowRight className="h-4 w-4" />
            </Link>

            {context.canManageSupplier && (
              <Link
                href="/business/panel"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/20"
              >
                <BarChart3 className="h-4 w-4 text-mint" />
                Panel del proveedor
              </Link>
            )}
          </div>
        </div>
      </Card>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card padding="sm" className="space-y-1.5">
          <div className="flex items-center gap-2 text-ocean dark:text-slate-100">
            <Store className="h-4 w-4 text-mint-hover dark:text-mint" />
            <h2 className="text-sm font-bold">Catálogo sin errores</h2>
          </div>
          <p className="text-xs leading-relaxed text-secondary">
            Foto, presentación exacta y precio vigente en un solo lugar para evitar equivocaciones de medida.
          </p>
        </Card>

        <Card padding="sm" className="space-y-1.5">
          <div className="flex items-center gap-2 text-ocean dark:text-slate-100">
            <FileText className="h-4 w-4 text-mint-hover dark:text-mint" />
            <h2 className="text-sm font-bold">Factura o Nota de entrega</h2>
          </div>
          <p className="text-xs leading-relaxed text-secondary">
            Elige por pedido si requieres factura fiscal (+16% IVA) o nota de entrega sin IVA.
          </p>
        </Card>

        <Card padding="sm" className="space-y-1.5">
          <div className="flex items-center gap-2 text-ocean dark:text-slate-100">
            <ShieldCheck className="h-4 w-4 text-mint-hover dark:text-mint" />
            <h2 className="text-sm font-bold">Saldo transparente</h2>
          </div>
          <p className="text-xs leading-relaxed text-secondary">
            Revisa en todo momento qué debes, a qué pedido corresponde cada producto y tus abonos aplicados.
          </p>
        </Card>
      </div>

      <Card padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-ocean dark:text-slate-100">
              Catálogo de {supplier?.name ?? "Insumos Fasano"}
            </h2>
            <p className="text-xs text-secondary">
              {activeProductsCount > 0
                ? `${activeProductsCount} productos activos en ${categoriesCount} categorías.`
                : "Base de datos y módulo B2B listos; en la próxima sesión se cargarán los productos, fotos y precios de las 8 categorías."}
            </p>
          </div>
          <Badge variant={activeProductsCount > 0 ? "success" : "info"}>
            <PackageCheck className="h-3.5 w-3.5" />
            {activeProductsCount > 0 ? `${activeProductsCount} productos` : "Fundación lista"}
          </Badge>
        </div>

        {activeProductsCount === 0 && (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/80 p-4 text-xs leading-relaxed text-secondary dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-300">
            <p className="font-semibold text-ocean dark:text-slate-100">
              Próximo paso: carga del catálogo real
            </p>
            <p className="mt-1">
              Las 13 tablas de Suscrito Business ya están activas con aislamiento de costos y cuentas por cobrar/pagar.
              {primaryWaHref && (
                <>
                  {" "}Mientras tanto, puedes coordinar pedidos directos por{" "}
                  <a
                    href={primaryWaHref}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-ocean underline decoration-mint decoration-2 underline-offset-2 dark:text-mint"
                  >
                    WhatsApp ({supplier?.whatsapp_primary})
                  </a>
                  .
                </>
              )}
            </p>
          </div>
        )}
      </Card>
    </div>
  );
}
