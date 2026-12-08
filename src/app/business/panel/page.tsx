import Link from "next/link";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import {
  BusinessPanelClient,
  type PanelKpis,
  type PanelOrderRow,
  type PanelProductRow,
} from "@/components/business/BusinessPanelClient";
import { BusinessLiveSync } from "@/components/business/BusinessLiveSync";
import type { TeamMemberRow } from "@/components/business/BusinessTeamSheet";
import { Card } from "@/components/ui/Card";
import { getB2BRateSnapshot } from "@/lib/bcv";
import {
  calculateB2BOrderBalanceUsd,
  getDefaultB2BSupplier,
  getUserB2BContext,
} from "@/lib/business";
import { roundMoney } from "@/lib/pricing";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  isB2BOrderBillable,
  type B2BClient,
  B2BClientFollowup,
  B2BClientPayment,
  B2BExpense,
  B2BOrder,
  B2BOrderItem,
  B2BProduct,
  B2BProductCost,
  B2BSupplierMember,
  B2BWholesaler,
  B2BWholesalerPayment,
  B2BWholesalerPurchase,
} from "@/types/business";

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
            Volver al catálogo Negocios
          </Link>
        </div>
      </Card>
    );
  }

  const admin = createAdminClient();
  const now = new Date();
  const monthStartIso = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
  ).toISOString();

  const [
    { data: orderRows },
    { data: clientRows },
    { data: productRows },
    { data: costRows },
    { data: paymentRows },
    { data: wholesalerRows },
    { data: purchaseRows },
    { data: wholesalerPaymentRows },
    { data: expenseRows },
    { data: orderItemCostRows },
    { data: memberRows },
    { data: followupRows },
    { data: userProfileRows },
    authUsersPage,
    rateSnapshot,
  ] = await Promise.all([
    admin
      .from("b2b_orders")
      .select("*")
      .eq("supplier_id", supplier.id)
      .order("created_at", { ascending: false })
      .limit(200),
    admin
      .from("b2b_clients")
      .select("*")
      .eq("supplier_id", supplier.id)
      .eq("active", true)
      .order("business_name", { ascending: true }),
    admin
      .from("b2b_products")
      .select("*")
      .eq("supplier_id", supplier.id)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    admin
      .from("b2b_product_costs")
      .select("product_id, cost_price_usd")
      .eq("supplier_id", supplier.id),
    admin
      .from("b2b_client_payments")
      .select("*")
      .eq("supplier_id", supplier.id)
      .order("paid_at", { ascending: false })
      .limit(300),
    admin
      .from("b2b_wholesalers")
      .select("*")
      .eq("supplier_id", supplier.id)
      .eq("active", true)
      .order("name", { ascending: true }),
    admin
      .from("b2b_wholesaler_purchases")
      .select("*")
      .eq("supplier_id", supplier.id)
      .order("purchased_at", { ascending: false })
      .limit(200),
    admin
      .from("b2b_wholesaler_payments")
      .select("*")
      .eq("supplier_id", supplier.id)
      .order("paid_at", { ascending: false })
      .limit(300),
    admin
      .from("b2b_expenses")
      .select("*")
      .eq("supplier_id", supplier.id)
      .order("incurred_at", { ascending: false })
      .limit(200),
    admin
      .from("b2b_order_item_costs")
      .select("order_item_id, line_cost_usd")
      .eq("supplier_id", supplier.id),
    admin
      .from("b2b_supplier_members")
      .select("*")
      .eq("supplier_id", supplier.id)
      .order("created_at", { ascending: true }),
    admin
      .from("b2b_client_followups")
      .select("*")
      .eq("supplier_id", supplier.id)
      .order("next_due_date", { ascending: true }),
    admin.from("users").select("id, full_name, phone"),
    admin.auth.admin.listUsers({ page: 1, perPage: 200 }),
    getB2BRateSnapshot(),
  ]);

  const rawOrders = (orderRows ?? []) as B2BOrder[];
  const clients = (clientRows ?? []) as B2BClient[];
  const rawProducts = (productRows ?? []) as B2BProduct[];
  const allPayments = (paymentRows ?? []) as B2BClientPayment[];
  const wholesalers = (wholesalerRows ?? []) as B2BWholesaler[];
  const purchases = (purchaseRows ?? []) as B2BWholesalerPurchase[];
  const wholesalerPayments = (wholesalerPaymentRows ?? []) as B2BWholesalerPayment[];
  const expenses = (expenseRows ?? []) as B2BExpense[];

  const orderIds = rawOrders.map((o) => o.id);
  let orderItems: B2BOrderItem[] = [];
  if (orderIds.length > 0) {
    const { data: itemRows } = await admin
      .from("b2b_order_items")
      .select("*")
      .in("order_id", orderIds)
      .order("created_at", { ascending: true });
    orderItems = (itemRows ?? []) as B2BOrderItem[];
  }

  const orderIdByItemId = new Map<string, string>();
  for (const it of orderItems) orderIdByItemId.set(it.id, it.order_id);

  const itemCosts: Array<{ order_id: string; line_cost_usd: number }> = [];
  for (const row of (orderItemCostRows ?? []) as Array<{
    order_item_id: string;
    line_cost_usd: number;
  }>) {
    const orderId = orderIdByItemId.get(row.order_item_id);
    if (orderId) {
      itemCosts.push({
        order_id: orderId,
        line_cost_usd: Number(row.line_cost_usd || 0),
      });
    }
  }

  const clientsById = new Map<string, B2BClient>();
  for (const c of clients) clientsById.set(c.id, c);

  const itemsByOrder = new Map<string, B2BOrderItem[]>();
  for (const item of orderItems) {
    const list = itemsByOrder.get(item.order_id) ?? [];
    list.push(item);
    itemsByOrder.set(item.order_id, list);
  }

  const paymentsByOrder = new Map<string, B2BClientPayment[]>();
  for (const p of allPayments) {
    if (!p.order_id) continue;
    const list = paymentsByOrder.get(p.order_id) ?? [];
    list.push(p);
    paymentsByOrder.set(p.order_id, list);
  }

  const orders: PanelOrderRow[] = rawOrders.map((o) => {
    const cl = clientsById.get(o.client_id);
    return {
      ...o,
      client: cl
        ? {
            id: cl.id,
            business_name: cl.business_name,
            phone: cl.phone,
            address: cl.address,
            preferred_rate_type: cl.preferred_rate_type ?? "USD",
            custom_rate_bs: cl.custom_rate_bs ?? null,
            payment_terms_days: cl.payment_terms_days ?? 14,
            user_id: cl.user_id ?? null,
            access_token: cl.access_token ?? null,
          }
        : null,
      items: itemsByOrder.get(o.id) ?? [],
      payments: paymentsByOrder.get(o.id) ?? [],
    };
  });

  const costByProductId = new Map<string, number>();
  for (const row of (costRows ?? []) as Array<
    Pick<B2BProductCost, "product_id" | "cost_price_usd">
  >) {
    costByProductId.set(row.product_id, Number(row.cost_price_usd || 0));
  }

  const products: PanelProductRow[] = rawProducts.map((p) => ({
    ...p,
    cost_price_usd: costByProductId.get(p.id) ?? 0,
  }));

  const activeOrders = rawOrders.filter((o) => isB2BOrderBillable(o));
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

  // Saldo pendiente real por mayorista (soporta abonos por nota y al saldo acumulado)
  const payableWholesalersUsd = roundMoney(
    wholesalers.reduce((acc, w) => {
      const purchased = purchases
        .filter((p) => p.wholesaler_id === w.id)
        .reduce((s, p) => s + Number(p.total_usd || 0), 0);
      const paid = wholesalerPayments
        .filter((p) => p.wholesaler_id === w.id)
        .reduce((s, p) => s + Number(p.amount_usd || 0), 0);
      return acc + Math.max(0, roundMoney(purchased - paid));
    }, 0)
  );

  const linkedPurchaseCostByOrderId = new Map<string, number>();
  for (const p of purchases) {
    if (!p.order_id) continue;
    linkedPurchaseCostByOrderId.set(
      p.order_id,
      roundMoney((linkedPurchaseCostByOrderId.get(p.order_id) ?? 0) + Number(p.total_usd || 0))
    );
  }

  const itemCostByOrderId = new Map<string, number>();
  for (const ic of itemCosts) {
    itemCostByOrderId.set(
      ic.order_id,
      roundMoney((itemCostByOrderId.get(ic.order_id) ?? 0) + Number(ic.line_cost_usd || 0))
    );
  }

  const monthLinkedCostUsd = roundMoney(
    monthOrders.reduce((acc, o) => {
      const linked = linkedPurchaseCostByOrderId.get(o.id);
      if (linked !== undefined) return acc + linked;
      return acc + (itemCostByOrderId.get(o.id) ?? 0);
    }, 0)
  );

  const monthGeneralPurchasesUsd = roundMoney(
    purchases
      .filter((p) => !p.order_id && p.purchased_at >= monthStartIso)
      .reduce((acc, p) => acc + Number(p.total_usd || 0), 0)
  );

  const monthExpensesUsd = roundMoney(
    expenses
      .filter((e) => e.incurred_at >= monthStartIso)
      .reduce((acc, e) => acc + Number(e.amount_usd || 0), 0)
  );

  const kpis: PanelKpis = {
    receivableUsd,
    payableWholesalersUsd,
    monthEstimatedProfitUsd: roundMoney(
      monthSalesUsd - monthLinkedCostUsd - monthGeneralPurchasesUsd - monthExpensesUsd
    ),
    realFreeCashUsd: roundMoney(collectedTotalUsd - payableWholesalersUsd),
    activeOrdersCount: activeOrders.length,
    monthSalesUsd,
    monthExpensesUsd,
    purchasesCount: purchases.length,
  };

  const canManageTeam =
    context.isAdmin || context.memberRecord?.member_role === "owner";

  const fullNameByUserId = new Map<string, string>();
  const phoneByUserId = new Map<string, string>();
  for (const u of (userProfileRows ?? []) as Array<{
    id: string;
    full_name: string;
    phone: string | null;
  }>) {
    fullNameByUserId.set(u.id, u.full_name);
    if (u.phone) phoneByUserId.set(u.id, u.phone);
  }

  const emailByUserId = new Map<string, string>();
  for (const au of authUsersPage?.data?.users ?? []) {
    if (au.email) emailByUserId.set(au.id, au.email);
  }

  const teamMembers: TeamMemberRow[] = (
    (memberRows ?? []) as B2BSupplierMember[]
  ).map((m) => ({
    id: m.id,
    userId: m.user_id,
    fullName: fullNameByUserId.get(m.user_id) ?? "Miembro",
    email: emailByUserId.get(m.user_id) ?? "",
    phone: phoneByUserId.get(m.user_id) ?? null,
    memberRole: m.member_role,
  }));

  const followups = (followupRows ?? []) as B2BClientFollowup[];
  const pendingPayments = allPayments.filter((p) => p.status === "EN_REVISION");

  return (
    <>
      <BusinessLiveSync scope="supplier" />
      <BusinessPanelClient
        supplier={supplier}
        orders={orders}
        clients={clients}
        products={products}
        followups={followups}
        pendingPayments={pendingPayments}
        wholesalers={wholesalers}
        purchases={purchases}
        wholesalerPayments={wholesalerPayments}
        expenses={expenses}
        itemCosts={itemCosts}
        kpis={kpis}
        initialRateSnapshot={rateSnapshot}
        teamMembers={teamMembers}
        currentUserId={context.current?.userId ?? ""}
        canManageTeam={canManageTeam}
      />
    </>
  );
}
