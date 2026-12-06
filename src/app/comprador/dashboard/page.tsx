import Link from "next/link";
import {
  Calendar,
  CheckCircle2,
  ClipboardList,
  Droplets,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { RouteCheckInButton } from "@/components/comprador/RouteCheckInButton";
import { Badge, type BadgeVariant } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { getCurrentUserWithProfile } from "@/lib/auth";
import {
  formatDayOfWeek,
  formatIsoDateEs,
  formatSlotRange,
  formatUsd,
} from "@/lib/pricing";
import { createAdminClient } from "@/lib/supabase/admin";
import { computeWalletBalance, WALLET_TYPE_EARNINGS } from "@/lib/wallets";
import type { Order, Route, RouteStatus, WalletLedgerEntry, ZoneSlot } from "@/types/database";

export const dynamic = "force-dynamic";

const ROUTE_STATUS_BADGE: Record<
  RouteStatus,
  { label: string; variant: BadgeVariant }
> = {
  planificada: { label: "Planificada", variant: "neutral" },
  comprando: { label: "Comprando", variant: "warning" },
  en_ruta: { label: "En ruta", variant: "ai" },
  completada: { label: "Completada", variant: "success" },
};

export default async function CompradorDashboardPage() {
  const current = await getCurrentUserWithProfile();
  const profile = current?.profile;
  const admin = createAdminClient();

  const [{ data: routes }, { data: slots }, { data: ledger }] =
    await Promise.all([
      admin
        .from("routes")
        .select("*")
        .eq("shopper_id", current?.userId ?? "")
        .order("scheduled_date", { ascending: false })
        .returns<Route[]>(),
      admin.from("zones_slots").select("*").returns<ZoneSlot[]>(),
      admin
        .from("wallets_ledger")
        .select("*")
        .eq("user_id", current?.userId ?? "")
        .returns<WalletLedgerEntry[]>(),
    ]);

  const myRoutes = routes ?? [];
  const routeIds = myRoutes.map((r) => r.id);

  const { data: orders } =
    routeIds.length > 0
      ? await admin
          .from("orders")
          .select("*")
          .in("route_id", routeIds)
          .returns<Order[]>()
      : { data: [] };

  const allOrders = orders ?? [];
  const slotMap = new Map((slots ?? []).map((s) => [s.id, s]));

  const activeRoutesCount = myRoutes.filter(
    (r) => r.status !== "completada"
  ).length;

  const totalBottlesToLoad = myRoutes
    .filter((r) => r.status !== "completada")
    .reduce((sum, r) => {
      const rOrders = allOrders.filter(
        (o) =>
          o.route_id === r.id &&
          o.status !== "SALTADO" &&
          o.status !== "ENTREGADO" &&
          o.status !== "AUSENTE"
      );
      return (
        sum +
        rOrders.reduce((acc, o) => acc + (o.bottles_delivered ?? 2), 0)
      );
    }, 0);

  const earningsTotal = computeWalletBalance(
    ledger ?? [],
    WALLET_TYPE_EARNINGS
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold text-ocean">
            Hola, {profile?.full_name?.split(" ")[0] || "Comprador"}
          </h1>
          <p className="text-xs text-secondary">
            {profile?.vehicle_model || "Vehículo sin registrar"} ·{" "}
            <strong className="text-ocean">
              {profile?.vehicle_plate || "Sin placa"}
            </strong>
          </p>
        </div>
        <Badge variant={profile?.is_verified_shopper ? "success" : "warning"}>
          <ShieldCheck className="h-3 w-3" />
          {profile?.is_verified_shopper ? "Verificado" : "Por verificar"}
        </Badge>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-3 gap-2.5">
        <Card padding="sm" className="text-center">
          <p className="text-[11px] font-semibold text-secondary">Rutas activas</p>
          <p className="price mt-1 text-xl font-extrabold text-ocean">
            {activeRoutesCount}
          </p>
        </Card>
        <Card padding="sm" className="text-center">
          <p className="text-[11px] font-semibold text-secondary">Por cargar</p>
          <p className="price mt-1 text-xl font-extrabold text-mint-hover">
            {totalBottlesToLoad} <span className="text-xs font-semibold">20L</span>
          </p>
        </Card>
        <Card padding="sm" className="text-center">
          <p className="text-[11px] font-semibold text-secondary">Ganancias</p>
          <p className="price mt-1 text-xl font-extrabold text-ocean">
            {formatUsd(earningsTotal)}
          </p>
        </Card>
      </div>

      {/* Routes List */}
      <div className="space-y-3">
        <h2 className="text-sm font-extrabold text-ocean">Mis Rutas Asignadas</h2>

        {myRoutes.length === 0 ? (
          <Card className="space-y-2 text-center">
            <Truck className="mx-auto h-8 w-8 text-slate-300" />
            <p className="text-sm font-bold text-ocean">
              Aún no tienes rutas asignadas
            </p>
            <p className="text-xs text-secondary">
              Cuando el administrador cree y te asigne una ruta, aparecerá aquí con su
              checklist de compra y paradas de entrega.
            </p>
          </Card>
        ) : (
          myRoutes.map((route) => {
            const slot = slotMap.get(route.zone_slot_id);
            const routeOrders = allOrders.filter(
              (o) => o.route_id === route.id && o.status !== "SALTADO"
            );
            const totalBottles = routeOrders.reduce(
              (acc, o) => acc + (o.bottles_delivered ?? 2),
              0
            );
            const deliveredCount = routeOrders.filter(
              (o) => o.status === "ENTREGADO"
            ).length;
            const statusMeta =
              ROUTE_STATUS_BADGE[route.status] ?? ROUTE_STATUS_BADGE.planificada;

            return (
              <Card key={route.id} className="space-y-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-mint-hover">
                      <Calendar className="h-3.5 w-3.5" />
                      <span>{formatIsoDateEs(route.scheduled_date)}</span>
                    </div>
                    <h3 className="mt-0.5 text-sm font-extrabold text-ocean">
                      {slot?.zone_name ?? "Zona asignada"}
                    </h3>
                    {slot && (
                      <p className="text-xs text-secondary">
                        {formatDayOfWeek(slot.day_of_week)} ·{" "}
                        {formatSlotRange(slot.start_time, slot.end_time)}
                      </p>
                    )}
                  </div>
                  <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-xl bg-appbg p-3 text-xs">
                  <div>
                    <p className="text-[11px] text-secondary">Paradas</p>
                    <p className="price font-bold text-ocean">
                      {deliveredCount}/{routeOrders.length}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-secondary">Carga 20L</p>
                    <p className="price flex items-center gap-1 font-bold text-ocean">
                      <Droplets className="h-3.5 w-3.5 text-mint-hover" />
                      {totalBottles}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-secondary">Mín. garant.</p>
                    <p className="price font-bold text-ocean">
                      {formatUsd(Number(route.guaranteed_min_pay_usd ?? 15))}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-secondary">
                  <span>Fondo operativo asignado:</span>
                  <span className="price font-bold text-ocean">
                    {formatUsd(Number(route.operating_budget_assigned_usd ?? 0))}
                  </span>
                </div>

                {!route.shopper_checked_in ? (
                  <RouteCheckInButton routeId={route.id} />
                ) : (
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    Llegada confirmada
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <Link
                    href={`/comprador/ruta/${route.id}/comprar`}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-ocean hover:bg-slate-50"
                  >
                    <ClipboardList className="h-4 w-4 text-ocean" />
                    1. Comprar y Factura
                  </Link>
                  <Link
                    href={`/comprador/ruta/${route.id}/reparto`}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-mint text-xs font-bold text-ocean hover:bg-mint-hover"
                  >
                    <Truck className="h-4 w-4" />
                    2. Reparto y PIN
                  </Link>
                </div>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
