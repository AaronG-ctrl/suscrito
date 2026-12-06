import {
  AdminDashboardClient,
  type AdminOrderItem,
  type AdminReceiptItem,
  type AdminShopperDocMap,
} from "@/components/admin/AdminDashboardClient";
import { getLiveBcvRate } from "@/lib/bcv";
import { createAdminClient } from "@/lib/supabase/admin";
import type {
  Order,
  ReceiptValidation,
  Route,
  SystemConfigRow,
  UserProfile,
  WalletLedgerEntry,
  ZoneSlot,
} from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const admin = createAdminClient();

  const [
    bcvInfo,
    { data: configs },
    { data: orders },
    { data: users },
    { data: slots },
    { data: routes },
    { data: validations },
    { data: ledger },
  ] = await Promise.all([
    getLiveBcvRate(),
    admin.from("system_config").select("*").returns<SystemConfigRow[]>(),
    admin
      .from("orders")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(60)
      .returns<Order[]>(),
    admin
      .from("users")
      .select("*")
      .order("created_at", { ascending: false })
      .returns<UserProfile[]>(),
    admin
      .from("zones_slots")
      .select("*")
      .order("day_of_week", { ascending: true })
      .returns<ZoneSlot[]>(),
    admin
      .from("routes")
      .select("*")
      .order("scheduled_date", { ascending: false })
      .limit(25)
      .returns<Route[]>(),
    admin
      .from("receipt_validations")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50)
      .returns<ReceiptValidation[]>(),
    admin
      .from("wallets_ledger")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(40)
      .returns<WalletLedgerEntry[]>(),
  ]);

  const allOrders = orders ?? [];
  const allUsers = users ?? [];
  const allValidations = validations ?? [];

  // Signed URLs for payment proofs under review
  const paymentSignedMap = new Map<string, string | null>();
  await Promise.all(
    allOrders
      .filter((o) => o.payment_proof_url && o.status === "PAGO_EN_REVISION")
      .map(async (o) => {
        if (!o.payment_proof_url) return;
        const { data } = await admin.storage
          .from("payment_proofs")
          .createSignedUrl(o.payment_proof_url, 3600);
        paymentSignedMap.set(o.id, data?.signedUrl ?? null);
      })
  );

  // Map latest precheck per order_id
  const precheckByOrder = new Map<string, ReceiptValidation>();
  for (const val of allValidations) {
    if (val.order_id && !precheckByOrder.has(val.order_id)) {
      precheckByOrder.set(val.order_id, val);
    }
  }

  const enrichedOrders: AdminOrderItem[] = allOrders.map((order) => ({
    order,
    proofSignedUrl: paymentSignedMap.get(order.id) ?? null,
    precheck: precheckByOrder.get(order.id) ?? null,
  }));

  // Signed URLs for route receipts
  const routeReceipts: AdminReceiptItem[] = await Promise.all(
    allValidations
      .filter((v) => v.route_id !== null)
      .map(async (val) => {
        let signedUrl: string | null = null;
        if (val.receipt_image_url) {
          const { data } = await admin.storage
            .from("receipts")
            .createSignedUrl(val.receipt_image_url, 3600);
          signedUrl = data?.signedUrl ?? null;
        }
        return { validation: val, signedUrl };
      })
  );

  // Shopper verification docs
  const shopperDocs: AdminShopperDocMap = {};
  await Promise.all(
    allUsers
      .filter((u) => u.role === "comprador")
      .map(async (shopper) => {
        const { data: files } = await admin.storage
          .from("shopper_docs")
          .list(`${shopper.id}/docs`, { limit: 10 });
        const items = await Promise.all(
          (files ?? []).map(async (f) => {
            const path = `${shopper.id}/docs/${f.name}`;
            const { data: signed } = await admin.storage
              .from("shopper_docs")
              .createSignedUrl(path, 3600);
            return { name: f.name, signedUrl: signed?.signedUrl ?? null };
          })
        );
        shopperDocs[shopper.id] = items;
      })
  );

  const pagoMovilRow = configs?.find((c) => c.key === "pago_movil_info");
  const binancePayRow = configs?.find((c) => c.key === "binance_pay_info");
  const binanceQrRow = configs?.find((c) => c.key === "binance_qr_path");

  let binanceQrSignedUrl: string | null = null;
  if (binanceQrRow?.value) {
    const { data: signedQr } = await admin.storage
      .from("shopper_docs")
      .createSignedUrl(binanceQrRow.value, 3600);
    binanceQrSignedUrl = signedQr?.signedUrl ?? null;
  }

  return (
    <AdminDashboardClient
      tasaBcv={bcvInfo.tasaBcv}
      tasaUpdatedAt={bcvInfo.updatedAt}
      pagoMovilInfo={
        pagoMovilRow?.value ??
        "Banco: Mercantil | Tel: 0424-000-0000 | CI: V-00000000"
      }
      binancePayInfo={binancePayRow?.value ?? ""}
      binanceQrPath={binanceQrRow?.value ?? null}
      binanceQrSignedUrl={binanceQrSignedUrl}
      orders={enrichedOrders}
      users={allUsers}
      slots={slots ?? []}
      routes={routes ?? []}
      routeReceipts={routeReceipts}
      ledger={ledger ?? []}
      shopperDocs={shopperDocs}
    />
  );
}
