import Link from "next/link";
import { PaymentCheckoutClient } from "@/components/cliente/PaymentCheckoutClient";
import { Card } from "@/components/ui/Card";
import { getAppUrl } from "@/lib/appUrl";
import { getCurrentUserWithProfile } from "@/lib/auth";
import { getLiveBcvRate } from "@/lib/bcv";
import { formatDayOfWeek, formatSlotRange, usdToBs } from "@/lib/pricing";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { sendWhatsAppTemplate } from "@/lib/whatsapp/client";
import type {
  Order,
  Product,
  Subscription,
  SystemConfigRow,
  ZoneSlot,
} from "@/types/database";

export const dynamic = "force-dynamic";

export default async function ClientePagarOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const current = await getCurrentUserWithProfile();
  const supabase = await createClient();

  const { data: order } = await supabase
    .from("orders")
    .select("*")
    .eq("id", id)
    .eq("client_id", current?.userId ?? "")
    .maybeSingle<Order>();

  if (!order || !current) {
    return (
      <Card className="space-y-3 text-center">
        <h1 className="text-lg font-extrabold text-ocean">Pedido no encontrado</h1>
        <p className="text-xs text-secondary">
          No encontramos este pedido en tu cuenta o no tienes permiso para verlo.
        </p>
        <Link
          href="/cliente/dashboard"
          className="inline-flex h-10 items-center justify-center rounded-lg bg-ocean px-4 text-xs font-bold text-white"
        >
          Volver a mi panel
        </Link>
      </Card>
    );
  }

  const [{ data: configs }, { data: products }, { data: sub }, { tasaBcv }] =
    await Promise.all([
      supabase.from("system_config").select("*").returns<SystemConfigRow[]>(),
      supabase
        .from("products")
        .select("*")
        .eq("active", true)
        .returns<Product[]>(),
      order.subscription_id
        ? supabase
            .from("subscriptions")
            .select("*")
            .eq("id", order.subscription_id)
            .maybeSingle<Subscription>()
        : Promise.resolve({ data: null }),
      getLiveBcvRate(),
    ]);

  let slotText = "tu próximo bloque horario";
  if (sub?.zone_slot_id) {
    const { data: slot } = await supabase
      .from("zones_slots")
      .select("*")
      .eq("id", sub.zone_slot_id)
      .maybeSingle<ZoneSlot>();
    if (slot) {
      slotText = `${formatDayOfWeek(slot.day_of_week).toLowerCase()} entre ${formatSlotRange(
        slot.start_time,
        slot.end_time
      )}`;
    }
  }

  const pagoMovilRow = configs?.find((c) => c.key === "pago_movil_info");
  const binancePayRow = configs?.find((c) => c.key === "binance_pay_info");
  const binanceQrRow = configs?.find((c) => c.key === "binance_qr_path");

  const activeProducts = products ?? [];
  const refillProduct =
    activeProducts.find((p) => p.is_swap_item) ?? activeProducts[0] ?? null;
  const containerProduct =
    activeProducts.find((p) => !p.is_swap_item) ?? null;

  const admin = createAdminClient();
  let existingProofSignedUrl: string | null = null;
  if (order.payment_proof_url) {
    try {
      const { data: signed } = await admin.storage
        .from("payment_proofs")
        .createSignedUrl(order.payment_proof_url, 3600);
      existingProofSignedUrl = signed?.signedUrl ?? null;
    } catch {
      existingProofSignedUrl = null;
    }
  }

  let binanceQrSignedUrl: string | null = null;
  if (binanceQrRow?.value) {
    try {
      const { data: signedQr } = await admin.storage
        .from("shopper_docs")
        .createSignedUrl(binanceQrRow.value, 3600);
      binanceQrSignedUrl = signedQr?.signedUrl ?? null;
    } catch {
      binanceQrSignedUrl = null;
    }
  }

  const totalUsd = Number(order.total_amount_usd);
  const totalBs = usdToBs(totalUsd, tasaBcv);
  const waPreview = await sendWhatsAppTemplate({
    to: current.profile?.phone ?? "",
    templateName: "suscrito_confirmacion_t24h",
    variables: [
      current.profile?.full_name?.split(" ")[0] || "Vecino",
      `${order.bottles_delivered ?? 2} botellones de 20L`,
      slotText,
      totalUsd.toFixed(2),
      totalBs.toFixed(2),
      `${getAppUrl()}/cliente/pagar/${order.id}`,
    ],
  });

  return (
    <PaymentCheckoutClient
      userId={current.userId}
      order={order}
      tasaBcv={tasaBcv}
      pagoMovilInfo={
        pagoMovilRow?.value ?? "Banco: Mercantil | Tel: 0424-000-0000 | CI: V-00000000"
      }
      binancePayInfo={binancePayRow?.value ?? null}
      binanceQrSignedUrl={binanceQrSignedUrl}
      refillProduct={refillProduct}
      containerProduct={containerProduct}
      existingProofSignedUrl={existingProofSignedUrl}
      waPreview={waPreview}
    />
  );
}
