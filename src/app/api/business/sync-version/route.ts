import { NextResponse } from "next/server";
import { getDefaultB2BSupplier, getUserB2BContext } from "@/lib/business";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const scope = searchParams.get("scope") === "supplier" ? "supplier" : "client";

  const supplier = await getDefaultB2BSupplier();
  if (!supplier) {
    return NextResponse.json(
      { ok: true, version: null },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  }

  const context = await getUserB2BContext(supplier.id);
  const admin = createAdminClient();

  if (scope === "supplier") {
    if (!context.canManageSupplier) {
      return NextResponse.json(
        { ok: false, version: null },
        { status: 403, headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    const [
      ordersLatest,
      ordersCount,
      paymentsLatest,
      paymentsPendingCount,
      followupsLatest,
      clientsCount,
    ] = await Promise.all([
        admin
          .from("b2b_orders")
          .select("updated_at")
          .eq("supplier_id", supplier.id)
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle<{ updated_at: string }>(),
        admin
          .from("b2b_orders")
          .select("id", { count: "exact", head: true })
          .eq("supplier_id", supplier.id),
        admin
          .from("b2b_client_payments")
          .select("created_at")
          .eq("supplier_id", supplier.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle<{ created_at: string }>(),
        admin
          .from("b2b_client_payments")
          .select("id", { count: "exact", head: true })
          .eq("supplier_id", supplier.id)
          .eq("status", "EN_REVISION"),
        admin
          .from("b2b_client_followups")
          .select("updated_at")
          .eq("supplier_id", supplier.id)
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle<{ updated_at: string }>(),
        admin
          .from("b2b_clients")
          .select("id", { count: "exact", head: true })
          .eq("supplier_id", supplier.id),
      ]);

    const version = [
      ordersCount.count ?? 0,
      ordersLatest.data?.updated_at ?? "",
      paymentsLatest.data?.created_at ?? "",
      paymentsPendingCount.count ?? 0,
      followupsLatest.data?.updated_at ?? "",
      clientsCount.count ?? 0,
    ].join("|");

    return NextResponse.json(
      { ok: true, version },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  }

  if (!context.clientProfile) {
    return NextResponse.json(
      { ok: true, version: null },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  }

  const clientId = context.clientProfile.id;

  const [
    ordersLatest,
    ordersCount,
    paymentsLatest,
    paymentsCount,
    productsLatest,
    productsCount,
  ] = await Promise.all([
    admin
      .from("b2b_orders")
      .select("updated_at")
      .eq("client_id", clientId)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle<{ updated_at: string }>(),
    admin
      .from("b2b_orders")
      .select("id", { count: "exact", head: true })
      .eq("client_id", clientId),
    admin
      .from("b2b_client_payments")
      .select("created_at")
      .eq("client_id", clientId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle<{ created_at: string }>(),
    admin
      .from("b2b_client_payments")
      .select("id", { count: "exact", head: true })
      .eq("client_id", clientId)
      .eq("status", "EN_REVISION"),
    admin
      .from("b2b_products")
      .select("updated_at")
      .eq("supplier_id", supplier.id)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle<{ updated_at: string }>(),
    admin
      .from("b2b_products")
      .select("id", { count: "exact", head: true })
      .eq("supplier_id", supplier.id),
  ]);

  const version = [
    ordersCount.count ?? 0,
    ordersLatest.data?.updated_at ?? "",
    paymentsCount.count ?? 0,
    paymentsLatest.data?.created_at ?? "",
    productsCount.count ?? 0,
    productsLatest.data?.updated_at ?? "",
  ].join("|");

  return NextResponse.json(
    { ok: true, version },
    { headers: { "Cache-Control": "no-store, max-age=0" } }
  );
}
