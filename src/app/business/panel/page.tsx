import Link from "next/link";
import {
  ArrowLeft,
  BarChart3,
  Building2,
  ClipboardList,
  DollarSign,
  Package,
  ShieldAlert,
  TrendingUp,
  Truck,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import {
  calculateB2BOrderBalanceUsd,
  getDefaultB2BSupplier,
  getUserB2BContext,
} from "@/lib/business";
import { formatUsd, roundMoney } from "@/lib/pricing";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function BusinessPanelPage() {
  const supplier = await getDefaultB2BSupplier();
  const context = await getUserB2BContext(supplier?.id ?? null);

  if (!context.canManageSupplier || !supplier) {
    return (
      <Card padding="lg" className="space-y-4 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <div className="space-y-1">
          <h1 className="text-lg font-extrabold text-ocean dark:text-slate-100">
            Acceso restringido al proveedor
          </h1>
          <p className="mx-auto max-w-md text-sm text-secondary">
            Esta sección es exclusiva para los administradores o miembros autorizados de{" "}
            {supplier?.name ?? "Insumos Fasano"} (costos privados, mayoristas y rentabilidad).
          </p>
        </div>
        <div>
          <Link
            href="/business"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-mint px-4 text-xs font-bold text-ink hover:bg-mint-hover"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Volver al catálogo Business
          </Link>
        </div>
      </Card>
    );
  }

  const supabase = await createClient();
  const now = new Date();
  const monthStartIso = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
  ).toISOString();

  const [
    { data: orders },
    { data: purchases },
    { data: expenses },
    { count: productsCount },
    { count: clientsCount },
    { count: wholesalersCount },
  ] = await Promise.all([
    supabase
      .from("b2b_orders")
      .select("id, total_usd, paid_usd, delivery_status, payment_status, created_at")
      .eq("supplier_id", supplier.id),
    supabase
      .from("b2b_wholesaler_purchases")
      .select("id, total_usd, paid_usd, status, purchased_at")
      .eq("supplier_id", supplier.id),
    supabase
      .from("b2b_expenses")
      .select("id, amount_usd, incurred_at")
      .eq("supplier_id", supplier.id)
      .gte("incurred_at", monthStartIso),
    supabase
      .from("b2b_products")
      .select("id", { count: "exact", head: true })
      .eq("supplier_id", supplier.id)
      .eq("active", true),
    supabase
      .from("b2b_clients")
      .select("id", { count: "exact", head: true })
      .eq("supplier_id", supplier.id)
      .eq("active", true),
    supabase
      .from("b2b_wholesalers")
      .select("id", { count: "exact", head: true })
      .eq("supplier_id", supplier.id)
      .eq("active", true),
  ]);

  const activeOrders = (orders ?? []).filter(
    (o) => o.delivery_status !== "CANCELADO" && o.payment_status !== "ANULADO"
  );
  const monthOrders = activeOrders.filter((o) => o.created_at >= monthStartIso);

  const receivableUsd = roundMoney(
    activeOrders.reduce(
      (acc, o) => acc + calculateB2BOrderBalanceUsd(o.total_usd, o.paid_usd),
      0
    )
  );
  const collectedTotalUsd = roundMoney(
    activeOrders.reduce((acc, o) => acc + Number(o.paid_usd || 0), 0)
  );
  const monthSalesUsd = roundMoney(
    monthOrders.reduce((acc, o) => acc + Number(o.total_usd || 0), 0)
  );

  const payableWholesalersUsd = roundMoney(
    (purchases ?? []).reduce(
      (acc, p) => acc + calculateB2BOrderBalanceUsd(p.total_usd, p.paid_usd),
      0
    )
  );
  const monthPurchasesUsd = roundMoney(
    (purchases ?? [])
      .filter((p) => p.purchased_at >= monthStartIso)
      .reduce((acc, p) => acc + Number(p.total_usd || 0), 0)
  );
  const monthExpensesUsd = roundMoney(
    (expenses ?? []).reduce((acc, e) => acc + Number(e.amount_usd || 0), 0)
  );

  const monthEstimatedProfitUsd = roundMoney(
    monthSalesUsd - monthPurchasesUsd - monthExpensesUsd
  );
  const realFreeCashUsd = roundMoney(collectedTotalUsd - payableWholesalersUsd);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold text-ocean dark:text-slate-100">
            Panel de {supplier.name}
          </h1>
          <p className="text-xs text-secondary">
            Control privado de ventas, cobranzas, mayoristas y rentabilidad mensual.
          </p>
        </div>
        <Badge variant="ai">Vista proveedor</Badge>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Card padding="sm" className="space-y-1">
          <p className="text-[11px] font-medium text-secondary">Por cobrar (clientes)</p>
          <p className="price text-xl font-extrabold text-amber-600 dark:text-amber-400">
            {formatUsd(receivableUsd)}
          </p>
          <p className="text-[11px] text-secondary">
            {activeOrders.length} pedidos activos
          </p>
        </Card>

        <Card padding="sm" className="space-y-1">
          <p className="text-[11px] font-medium text-secondary">Por pagar (mayoristas)</p>
          <p className="price text-xl font-extrabold text-ocean dark:text-slate-100">
            {formatUsd(payableWholesalersUsd)}
          </p>
          <p className="text-[11px] text-secondary">
            {(purchases ?? []).length} compras registradas
          </p>
        </Card>

        <Card padding="sm" className="space-y-1">
          <p className="text-[11px] font-medium text-secondary">Ganancia estimada (mes)</p>
          <p
            className={`price text-xl font-extrabold ${
              monthEstimatedProfitUsd >= 0 ? "text-emerald-600" : "text-red-600"
            }`}
          >
            {formatUsd(monthEstimatedProfitUsd)}
          </p>
          <p className="text-[11px] text-secondary">
            Ventas {formatUsd(monthSalesUsd)} − Costos/Gastos
          </p>
        </Card>

        <Card padding="sm" className="space-y-1">
          <p className="text-[11px] font-medium text-secondary">Caja libre real</p>
          <p
            className={`price text-xl font-extrabold ${
              realFreeCashUsd >= 0 ? "text-emerald-600" : "text-amber-600 dark:text-amber-400"
            }`}
          >
            {formatUsd(realFreeCashUsd)}
          </p>
          <p className="text-[11px] text-secondary">
            Cobrado − deuda mayoristas
          </p>
        </Card>
      </div>

      <Card padding="md" className="space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-bold text-ocean dark:text-slate-100">
          <BarChart3 className="h-4 w-4 text-mint-hover dark:text-mint" />
          Módulos del panel (hoja de ruta incremental)
        </h2>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200/80 p-3 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-bold text-ocean dark:text-slate-100">
                <Package className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
                Catálogo, precios y costos
              </span>
              <Badge variant="neutral">{productsCount ?? 0}</Badge>
            </div>
            <p className="mt-1 text-[11px] text-secondary">
              Sesión 2: carga completa de Insumos Fasano con fotos, presentaciones y costos privados.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/80 p-3 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-bold text-ocean dark:text-slate-100">
                <ClipboardList className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
                Pedidos y cuentas por cobrar
              </span>
              <Badge variant="neutral">{clientsCount ?? 0} clientes</Badge>
            </div>
            <p className="mt-1 text-[11px] text-secondary">
              Sesión 4: crear pedidos en nombre del comercio y registrar abonos parciales.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/80 p-3 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-bold text-ocean dark:text-slate-100">
                <Building2 className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
                Mayoristas y pagos
              </span>
              <Badge variant="neutral">{wholesalersCount ?? 0} mayoristas</Badge>
            </div>
            <p className="mt-1 text-[11px] text-secondary">
              Sesión 5: compras por nota/saldo acumulado, abonos a mayoristas y gastos operativos.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/80 p-3 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-bold text-ocean dark:text-slate-100">
                <TrendingUp className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
                Despacho GPS y rentabilidad
              </span>
              <Badge variant="info">Sesiones 5–6</Badge>
            </div>
            <p className="mt-1 text-[11px] text-secondary">
              Utilidad mensual por producto/cliente y rutas conectadas al GPS interno de Suscrito.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-slate-200/80 pt-3 text-xs text-secondary dark:border-slate-800">
          <span className="inline-flex items-center gap-1">
            <Users className="h-3.5 w-3.5" />
            {clientsCount ?? 0} comercios
          </span>
          <span className="inline-flex items-center gap-1">
            <DollarSign className="h-3.5 w-3.5" />
            Gastos mes: {formatUsd(monthExpensesUsd)}
          </span>
          <span className="inline-flex items-center gap-1">
            <Truck className="h-3.5 w-3.5" />
            GPS interno compartido listo
          </span>
        </div>
      </Card>
    </div>
  );
}
