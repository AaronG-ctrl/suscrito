import Link from "next/link";
import {
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Droplets,
  KeyRound,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { LiveDeliveryMapWrapper } from "@/components/cliente/LiveDeliveryMapWrapper";
import { OrderRatingCard } from "@/components/cliente/OrderRatingCard";
import { SubscriptionControls } from "@/components/cliente/SubscriptionControls";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { getCurrentUserWithProfile } from "@/lib/auth";
import { getLiveBcvRate } from "@/lib/bcv";
import { parseGpsFromAddress } from "@/lib/geo";
import {
  ORDER_STATUS_META,
  formatBs,
  formatDayOfWeek,
  formatIsoDateEs,
  formatSlotRange,
  formatUsd,
  usdToBs,
} from "@/lib/pricing";
import { createClient } from "@/lib/supabase/server";
import type { Order, Route, Subscription, UserProfile, ZoneSlot } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function ClienteDashboardPage() {
  const current = await getCurrentUserWithProfile();
  const profile = current?.profile;
  const supabase = await createClient();

  const [
    { data: subscription },
    { data: orders },
    { tasaBcv },
  ] = await Promise.all([
    supabase
      .from("subscriptions")
      .select("*")
      .eq("client_id", current?.userId ?? "")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle<Subscription>(),
    supabase
      .from("orders")
      .select("*")
      .eq("client_id", current?.userId ?? "")
      .order("created_at", { ascending: false })
      .limit(6)
      .returns<Order[]>(),
    getLiveBcvRate(),
  ]);

  let slot: ZoneSlot | null = null;
  if (subscription?.zone_slot_id) {
    const { data: slotData } = await supabase
      .from("zones_slots")
      .select("*")
      .eq("id", subscription.zone_slot_id)
      .maybeSingle<ZoneSlot>();
    slot = slotData ?? null;
  }

  const recentOrders = orders ?? [];
  const activeOrder =
    recentOrders.find((o) => o.status !== "SALTADO") ?? recentOrders[0] ?? null;

  let activeRoute: Pick<
    Route,
    "id" | "shopper_id" | "current_lat" | "current_lng" | "location_updated_at"
  > | null = null;
  let assignedShopper: Pick<
    UserProfile,
    "full_name" | "avatar_url" | "vehicle_model" | "vehicle_plate"
  > | null = null;

  if (activeOrder?.route_id) {
    const { data: routeData } = await supabase
      .from("routes")
      .select("id, shopper_id, current_lat, current_lng, location_updated_at")
      .eq("id", activeOrder.route_id)
      .maybeSingle<
        Pick<
          Route,
          "id" | "shopper_id" | "current_lat" | "current_lng" | "location_updated_at"
        >
      >();

    activeRoute = routeData ?? null;

    if (routeData?.shopper_id) {
      const { data: shopperData } = await supabase
        .from("users")
        .select("full_name, avatar_url, vehicle_model, vehicle_plate")
        .eq("id", routeData.shopper_id)
        .maybeSingle<
          Pick<
            UserProfile,
            "full_name" | "avatar_url" | "vehicle_model" | "vehicle_plate"
          >
        >();
      assignedShopper = shopperData ?? null;
    }
  }

  const clientCoords = parseGpsFromAddress(profile?.address);

  const pendingOrderForSkip = recentOrders.find(
    (o) => o.status === "PENDIENTE_CONFIRMACION" || o.status === "PROGRAMADO"
  );

  const subQty = subscription?.items_json?.[0]?.qty ?? 2;

  return (
    <div className="space-y-4">
      {/* Greeting & BCV Rate */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold text-ocean">
            Hola, {profile?.full_name?.split(" ")[0] || "Vecino"}
          </h1>
          <p className="text-xs text-secondary">
            {slot ? slot.zone_name : "Terrazas de las Acacias / Av. Victoria"}
          </p>
        </div>
        <span className="price rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-ocean shadow-sm">
          BCV {tasaBcv.toFixed(2)} Bs/$
        </span>
      </div>

      {/* Active Order Card */}
      {activeOrder && (
        <Card className="space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-secondary">
                Pedido actual · {activeOrder.bottles_delivered ?? subQty} botellones 20L
              </p>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="price text-xl font-extrabold text-ocean">
                  {formatUsd(Number(activeOrder.total_amount_usd))}
                </span>
                <span className="price text-xs font-semibold text-secondary">
                  ({formatBs(
                    usdToBs(
                      Number(activeOrder.total_amount_usd),
                      activeOrder.status === "PROGRAMADO" ||
                        activeOrder.status === "PENDIENTE_CONFIRMACION"
                        ? tasaBcv
                        : Number(activeOrder.exchange_rate_bs) > 60
                        ? Number(activeOrder.exchange_rate_bs)
                        : tasaBcv
                    )
                  )})
                </span>
              </div>
            </div>
            <Badge variant={ORDER_STATUS_META[activeOrder.status].variant}>
              {ORDER_STATUS_META[activeOrder.status].label}
            </Badge>
          </div>

          <p className="text-xs leading-relaxed text-secondary">
            {ORDER_STATUS_META[activeOrder.status].description}
          </p>

          {activeOrder.status === "PENDIENTE_CONFIRMACION" && (
            <Link
              href={`/cliente/pagar/${activeOrder.id}`}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-mint text-sm font-bold text-ocean shadow-sm hover:bg-mint-hover"
            >
              <CreditCard className="h-4 w-4" />
              Confirmar y reportar pago
            </Link>
          )}

          {activeOrder.status === "PAGO_EN_REVISION" && (
            <Link
              href={`/cliente/pagar/${activeOrder.id}`}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-appbg text-xs font-bold text-ocean hover:bg-slate-100"
            >
              <Clock className="h-4 w-4 text-amber-600" />
              Ver o actualizar mi comprobante
            </Link>
          )}

          {activeOrder.status === "CONFIRMADO_PAGADO" && (
            <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-900">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>
                Ten listos tus <strong>{activeOrder.bottles_delivered ?? 2} envases vacíos</strong>{" "}
                para el intercambio rápido.
              </span>
            </div>
          )}

          {activeOrder.status === "EN_RUTA" && (
            <div className="space-y-3 rounded-xl bg-ocean p-4 text-white">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-mint" />
                  <span className="text-xs font-bold uppercase tracking-wider text-mint">
                    Comprador en camino
                  </span>
                </div>
                <Truck className="h-4 w-4 text-white/70" />
              </div>

              <div className="flex items-center gap-3">
                {assignedShopper?.avatar_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={assignedShopper.avatar_url}
                    alt={assignedShopper.full_name}
                    className="h-11 w-11 rounded-full border border-mint/40 object-cover"
                  />
                ) : (
                  <div className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-sm font-bold text-mint">
                    {(assignedShopper?.full_name || "S")[0]}
                  </div>
                )}
                <div className="text-xs">
                  <p className="text-sm font-bold text-white">
                    {assignedShopper?.full_name ?? "Comprador Suscrito asignado"}
                  </p>
                  <p className="text-white/75">
                    {assignedShopper?.vehicle_model || "Vehículo verificado"} · Placa:{" "}
                    <strong className="text-white">
                      {assignedShopper?.vehicle_plate || "Por confirmar"}
                    </strong>
                  </p>
                </div>
              </div>

              {activeRoute && (
                <LiveDeliveryMapWrapper
                  routeId={activeRoute.id}
                  shopperName={assignedShopper?.full_name ?? "Tu repartidor"}
                  initialLat={activeRoute.current_lat ?? null}
                  initialLng={activeRoute.current_lng ?? null}
                  initialUpdatedAt={activeRoute.location_updated_at ?? null}
                  clientLat={clientCoords?.lat ?? null}
                  clientLng={clientCoords?.lng ?? null}
                />
              )}

              <div className="flex items-center justify-between rounded-lg bg-white/10 px-3.5 py-2.5">
                <div className="flex items-center gap-2 text-xs text-white/80">
                  <KeyRound className="h-4 w-4 text-mint" />
                  <span>PIN único de entrega</span>
                </div>
                <span className="price text-2xl font-extrabold tracking-[0.22em] text-mint">
                  {activeOrder.delivery_pin}
                </span>
              </div>
              <p className="text-[11px] text-white/70">
                Entrega este código solo cuando recibas tus botellones sellados con precinto térmico.
              </p>
            </div>
          )}

          {activeOrder.status === "ENTREGADO" && (
            <OrderRatingCard
              orderId={activeOrder.id}
              initialRating={activeOrder.client_rating}
            />
          )}
        </Card>
      )}

      {/* Subscription Card */}
      {subscription ? (
        <Card className="space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-extrabold text-ocean">Mi Suscripción</h2>
                <Badge variant={subscription.status === "activa" ? "success" : "warning"}>
                  {subscription.status === "activa" ? "Activa" : "Pausada"}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-secondary">
                {subQty} botellones 20L · Cada {subscription.frequency_days} días
              </p>
            </div>
            <Link
              href="/cliente/onboarding"
              className="text-xs font-bold text-ocean underline decoration-mint decoration-2"
            >
              Ajustar
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-2.5 rounded-xl bg-appbg p-3 text-xs">
            <div className="flex items-start gap-2">
              <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-mint-hover" />
              <div>
                <p className="text-[11px] text-secondary">Próxima entrega</p>
                <p className="font-bold text-ocean">
                  {formatIsoDateEs(subscription.next_run_date)}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-ocean" />
              <div>
                <p className="text-[11px] text-secondary">Bloque fijo</p>
                <p className="font-bold text-ocean">
                  {slot
                    ? `${formatDayOfWeek(slot.day_of_week)} ${formatSlotRange(
                        slot.start_time,
                        slot.end_time
                      )}`
                    : "8:00 AM – 11:00 AM"}
                </p>
              </div>
            </div>
          </div>

          <SubscriptionControls
            subscriptionId={subscription.id}
            status={subscription.status}
            pendingOrderId={pendingOrderForSkip?.id ?? null}
          />
        </Card>
      ) : (
        <Card className="space-y-3">
          <Badge variant="success">Configura tu hogar en 1 minuto</Badge>
          <h2 className="text-base font-extrabold text-ocean">
            Aún no tienes una suscripción activa
          </h2>
          <p className="text-xs leading-relaxed text-secondary">
            Calculamos cuántos botellones consumes y programamos tu bloque fijo semanal o quincenal sin amarres.
          </p>
          <Link
            href="/cliente/onboarding"
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-mint text-sm font-bold text-ocean hover:bg-mint-hover"
          >
            Configurar mi plan
          </Link>
        </Card>
      )}

      {/* Bottle Balance Card */}
      <Card variant="dark" className="flex items-center justify-between">
        <div>
          <p className="text-xs font-medium text-white/75">Saldo de envases en tu poder</p>
          <p className="price mt-1 text-2xl font-extrabold text-mint">
            {profile?.bottle_balance ?? 0}{" "}
            <span className="text-xs font-semibold text-white">botellones 20L</span>
          </p>
          <p className="mt-1 text-[11px] text-white/65">
            Se actualiza automáticamente en cada intercambio.
          </p>
        </div>
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-mint">
          <Droplets className="h-5 w-5" />
        </div>
      </Card>

      {/* Recent Orders History */}
      {recentOrders.length > 0 && (
        <Card className="space-y-3">
          <h2 className="text-sm font-extrabold text-ocean">Historial reciente</h2>
          <div className="divide-y divide-slate-100">
            {recentOrders.map((ord) => (
              <div
                key={ord.id}
                className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
              >
                <div>
                  <p className="text-xs font-bold text-ocean">
                    {ord.bottles_delivered ?? 2} botellones 20L
                  </p>
                  <p className="text-[11px] text-secondary">
                    {ord.created_at
                      ? new Date(ord.created_at).toLocaleDateString("es-VE", {
                          day: "2-digit",
                          month: "short",
                        })
                      : "Reciente"}
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="price text-xs font-bold text-ocean">
                    {formatUsd(Number(ord.total_amount_usd))}
                  </span>
                  <Badge variant={ORDER_STATUS_META[ord.status].variant}>
                    {ORDER_STATUS_META[ord.status].label}
                  </Badge>
                  {(ord.status === "PENDIENTE_CONFIRMACION" ||
                    ord.status === "PAGO_EN_REVISION") && (
                    <Link
                      href={`/cliente/pagar/${ord.id}`}
                      className="text-xs font-bold text-ocean underline decoration-mint"
                    >
                      Abrir
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
