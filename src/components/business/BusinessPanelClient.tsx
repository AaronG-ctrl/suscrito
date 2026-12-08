"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { UserCog } from "lucide-react";
import { updateB2BOrderDeliveryStatusAction } from "@/app/business/panel/actions";
import { BusinessAdvancedRatesSheet } from "@/components/business/BusinessAdvancedRatesSheet";
import { BusinessFinancesTab } from "@/components/business/BusinessFinancesTab";
import {
  BusinessGpsDispatch,
  type B2BNavTarget,
  type B2BPinTarget,
} from "@/components/business/BusinessGpsDispatch";
import { BusinessQuoteEditorSheet } from "@/components/business/BusinessQuoteEditorSheet";
import {
  BusinessRemindersSheet,
  type ReminderSheetTab,
} from "@/components/business/BusinessRemindersSheet";
import {
  BusinessTeamSheet,
  type TeamMemberRow,
} from "@/components/business/BusinessTeamSheet";
import {
  ProductImageLightbox,
  type ProductPreviewItem,
} from "@/components/business/ProductImageLightbox";
import type { B2BRateSnapshot } from "@/lib/b2bRates";
import { parseGpsFromAddress, stripGpsFromAddress } from "@/lib/geo";
import { roundMoney } from "@/lib/pricing";
import {
  isB2BOrderBillable,
  type B2BClient,
  type B2BClientFollowup,
  type B2BClientPayment,
  type B2BExpense,
  type B2BSupplier,
  type B2BWholesaler,
  type B2BWholesalerPayment,
  type B2BWholesalerPurchase,
} from "@/types/business";
import { BusinessCatalogTab } from "./panel/BusinessCatalogTab";
import { BusinessClientsTab } from "./panel/BusinessClientsTab";
import { BusinessCreateOrderSheet } from "./panel/BusinessCreateOrderSheet";
import { BusinessOrdersTab } from "./panel/BusinessOrdersTab";
import { BusinessSummaryTab } from "./panel/BusinessSummaryTab";
import {
  DEFAULT_PUBLIC_ORIGIN,
  VALID_PANEL_TABS,
  type PanelKpis,
  type PanelOrderRow,
  type PanelProductRow,
  type PanelTab,
} from "./panel/panelShared";

export type { PanelKpis, PanelOrderRow, PanelProductRow } from "./panel/panelShared";

interface BusinessPanelClientProps {
  supplier: B2BSupplier;
  orders: PanelOrderRow[];
  clients: B2BClient[];
  products: PanelProductRow[];
  followups: B2BClientFollowup[];
  pendingPayments: B2BClientPayment[];
  wholesalers: B2BWholesaler[];
  purchases: B2BWholesalerPurchase[];
  wholesalerPayments: B2BWholesalerPayment[];
  expenses: B2BExpense[];
  itemCosts: Array<{ order_id: string; line_cost_usd: number }>;
  kpis: PanelKpis;
  initialRateSnapshot: B2BRateSnapshot;
  teamMembers: TeamMemberRow[];
  currentUserId: string;
  canManageTeam: boolean;
}

export function BusinessPanelClient({
  supplier,
  orders,
  clients,
  products,
  followups,
  pendingPayments,
  wholesalers,
  purchases,
  wholesalerPayments,
  expenses,
  itemCosts,
  kpis,
  initialRateSnapshot,
  teamMembers,
  currentUserId,
  canManageTeam,
}: BusinessPanelClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<PanelTab>("pedidos");
  const [previewProduct, setPreviewProduct] =
    useState<ProductPreviewItem | null>(null);

  function selectTab(nextTab: PanelTab) {
    setActiveTab(nextTab);
    window.history.replaceState(null, "", `/business/panel?tab=${nextTab}`);
    window.dispatchEvent(
      new CustomEvent("suscrito:business-panel-tab", { detail: nextTab })
    );
  }

  useEffect(() => {
    const readFromUrl = () => {
      const param = new URLSearchParams(window.location.search).get("tab");
      if (param && VALID_PANEL_TABS.has(param as PanelTab)) {
        setActiveTab(param as PanelTab);
      } else if (!param) {
        setActiveTab("pedidos");
      }
    };

    const syncFromEvent = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (detail && VALID_PANEL_TABS.has(detail as PanelTab)) {
        setActiveTab(detail as PanelTab);
      }
    };

    readFromUrl();
    window.addEventListener("suscrito:business-panel-tab", syncFromEvent);
    window.addEventListener("popstate", readFromUrl);
    return () => {
      window.removeEventListener("suscrito:business-panel-tab", syncFromEvent);
      window.removeEventListener("popstate", readFromUrl);
    };
  }, []);

  const [teamOpen, setTeamOpen] = useState(false);
  const [rateSnapshot, setRateSnapshot] =
    useState<B2BRateSnapshot>(initialRateSnapshot);
  const [advancedRatesOpen, setAdvancedRatesOpen] = useState(false);

  const [quoteOrder, setQuoteOrder] = useState<PanelOrderRow | null>(null);
  const [createOrderOpen, setCreateOrderOpen] = useState(false);
  const [createOrderClientId, setCreateOrderClientId] = useState<
    string | undefined
  >(undefined);
  const [createOrderLockedClient, setCreateOrderLockedClient] = useState(false);

  const [followupList, setFollowupList] =
    useState<B2BClientFollowup[]>(followups);
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [remindersInitialTab, setRemindersInitialTab] =
    useState<ReminderSheetTab>("seguimientos");
  const [remindersClientId, setRemindersClientId] = useState<string | null>(
    null
  );
  const [remindersOpenForm, setRemindersOpenForm] = useState(false);
  const [pinTarget, setPinTarget] = useState<B2BPinTarget | null>(null);
  const [navTarget, setNavTarget] = useState<B2BNavTarget | null>(null);
  const [gpsStartingId, setGpsStartingId] = useState<string | null>(null);

  const [appOrigin, setAppOrigin] = useState(DEFAULT_PUBLIC_ORIGIN);

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.origin) {
      setAppOrigin(window.location.origin);
    }
  }, []);

  const clientBalances = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of orders) {
      if (!isB2BOrderBillable(o)) {
        continue;
      }
      const bal = Math.max(
        0,
        roundMoney(Number(o.total_usd) - Number(o.paid_usd))
      );
      map.set(o.client_id, roundMoney((map.get(o.client_id) ?? 0) + bal));
    }
    return map;
  }, [orders]);

  const followupsByClientId = useMemo(() => {
    const map = new Map<string, B2BClientFollowup>();
    for (const f of followupList) map.set(f.client_id, f);
    return map;
  }, [followupList]);

  function openRemindersSheet(
    tab: ReminderSheetTab = "seguimientos",
    clientId: string | null = null,
    openForm = false
  ) {
    setRemindersInitialTab(tab);
    setRemindersClientId(clientId);
    setRemindersOpenForm(openForm);
    setRemindersOpen(true);
  }

  function openCreateOrderModal(
    preselectedClientId?: string,
    lockClient = false
  ) {
    setCreateOrderClientId(preselectedClientId);
    setCreateOrderLockedClient(lockClient);
    setCreateOrderOpen(true);
  }

  const remindersAlertCount = useMemo(() => {
    const active = orders.filter((o) => isB2BOrderBillable(o));
    const debtClients = new Set<string>();
    const latestByClient = new Map<string, string>();

    for (const o of active) {
      if (Number(o.total_usd) - Number(o.paid_usd) > 0.01) {
        debtClients.add(o.client_id);
      }
      const prev = latestByClient.get(o.client_id);
      if (!prev || o.created_at > prev) latestByClient.set(o.client_id, o.created_at);
    }

    let restockCount = 0;
    const nowMs = Date.now();
    for (const [, iso] of latestByClient.entries()) {
      if (nowMs - new Date(iso).getTime() >= 10 * 24 * 60 * 60 * 1000) {
        restockCount++;
      }
    }

    const todayIso = new Date(Date.now() - 4 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const dueFollowups = followupList.filter(
      (f) => f.active && f.next_due_date <= todayIso
    ).length;

    return dueFollowups + debtClients.size + restockCount;
  }, [orders, followupList]);

  async function handleStartGpsForOrder(order: PanelOrderRow) {
    setGpsStartingId(order.id);
    const rawAddr = order.delivery_address || order.client?.address || "";
    let coords = parseGpsFromAddress(rawAddr);
    let resolvedAddress = rawAddr;

    if (!coords && stripGpsFromAddress(rawAddr).length >= 3) {
      try {
        const res = await fetch(
          `/api/geo/search?q=${encodeURIComponent(stripGpsFromAddress(rawAddr))}`
        );
        if (res.ok) {
          const data = (await res.json()) as {
            results?: Array<{ lat: number; lon: number }>;
          };
          const first = data.results?.[0];
          if (first) {
            coords = { lat: first.lat, lng: first.lon };
            resolvedAddress = `${stripGpsFromAddress(rawAddr)} [GPS: ${first.lat.toFixed(
              5
            )}, ${first.lon.toFixed(5)}]`;
          }
        }
      } catch {
        // Fallback to manual pin picker
      }
    }

    if (!coords) {
      setGpsStartingId(null);
      setPinTarget({
        clientId: order.client_id,
        clientName: order.client?.business_name ?? "Comercio",
        initialAddress: rawAddr,
        orderId: order.id,
        openNavAfterSave: true,
        orderForNav: order,
      });
      return;
    }

    if (
      order.delivery_status === "RECIBIDO" ||
      order.delivery_status === "PREPARANDO"
    ) {
      await updateB2BOrderDeliveryStatusAction({
        supplierId: supplier.id,
        orderId: order.id,
        deliveryStatus: "EN_RUTA",
      });
      router.refresh();
    }

    setGpsStartingId(null);
    setNavTarget({
      order: {
        ...order,
        delivery_status:
          order.delivery_status === "RECIBIDO" ||
          order.delivery_status === "PREPARANDO"
            ? "EN_RUTA"
            : order.delivery_status,
        delivery_address: resolvedAddress,
      },
      coords,
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h1 className="text-lg font-extrabold text-ocean sm:text-xl dark:text-slate-100">
            Panel · {supplier.name}
          </h1>
          {canManageTeam && (
            <button
              type="button"
              onClick={() => setTeamOpen(true)}
              title="Usuarios de Insumos Fasano"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <UserCog className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
              <span className="hidden sm:inline">Equipo</span>
            </button>
          )}
        </div>
      </div>

      {activeTab === "pedidos" && (
        <BusinessOrdersTab
          supplier={supplier}
          orders={orders}
          clients={clients}
          products={products}
          followups={followupList}
          onFollowupsChange={setFollowupList}
          pendingPayments={pendingPayments}
          canApprovePayments={canManageTeam}
          rateSnapshot={rateSnapshot}
          appOrigin={appOrigin}
          gpsStartingId={gpsStartingId}
          onOpenQuote={(order) => setQuoteOrder(order)}
          onStartGps={handleStartGpsForOrder}
        />
      )}

      {activeTab === "comercios" && (
        <BusinessClientsTab
          supplier={supplier}
          clients={clients}
          orders={orders}
          clientBalances={clientBalances}
          followupsByClientId={followupsByClientId}
          rateSnapshot={rateSnapshot}
          appOrigin={appOrigin}
          gpsStartingId={gpsStartingId}
          onOpenReminders={(clientId) =>
            openRemindersSheet("seguimientos", clientId)
          }
          onOpenPin={(target) => setPinTarget(target)}
          onOpenCreateOrder={(clientId, lockClient) =>
            openCreateOrderModal(clientId, lockClient)
          }
          onOpenQuote={(order) => setQuoteOrder(order)}
          onStartGps={handleStartGpsForOrder}
        />
      )}

      {activeTab === "catalogo" && (
        <BusinessCatalogTab
          supplierId={supplier.id}
          products={products}
          onOpenAdvancedRates={() => setAdvancedRatesOpen(true)}
          onPreviewProduct={(item) => setPreviewProduct(item)}
        />
      )}

      {activeTab === "finanzas" && (
        <BusinessFinancesTab
          supplierId={supplier.id}
          orders={orders}
          wholesalers={wholesalers}
          purchases={purchases}
          wholesalerPayments={wholesalerPayments}
          expenses={expenses}
          itemCosts={itemCosts}
          tasaBcvUsd={rateSnapshot.tasaBcv}
          tasaBcvEur={rateSnapshot.tasaBcvEur}
          tasaUsdt={rateSnapshot.tasaUsdt}
          rateMode="USD"
        />
      )}

      {activeTab === "resumen" && (
        <BusinessSummaryTab
          kpis={kpis}
          orders={orders}
          wholesalers={wholesalers}
          purchases={purchases}
          wholesalerPayments={wholesalerPayments}
          expenses={expenses}
        />
      )}

      <BusinessCreateOrderSheet
        open={createOrderOpen}
        preselectedClientId={createOrderClientId}
        lockedClient={createOrderLockedClient}
        supplier={supplier}
        clients={clients}
        products={products}
        rateSnapshot={rateSnapshot}
        onClose={() => setCreateOrderOpen(false)}
        onCreated={() => {
          setCreateOrderOpen(false);
          if (!createOrderLockedClient) {
            selectTab("pedidos");
          }
          router.refresh();
        }}
      />

      <BusinessGpsDispatch
        supplierId={supplier.id}
        pinTarget={pinTarget}
        onClosePin={() => setPinTarget(null)}
        navTarget={navTarget}
        onCloseNav={() => setNavTarget(null)}
        onOpenNav={(next) => setNavTarget(next)}
      />

      <BusinessRemindersSheet
        open={remindersOpen}
        onClose={() => setRemindersOpen(false)}
        supplier={supplier}
        orders={orders}
        clients={clients}
        products={products}
        followups={followupList}
        onFollowupsChange={setFollowupList}
        initialTab={remindersInitialTab}
        preselectedClientId={remindersClientId}
        openCreateForm={remindersOpenForm}
        tasaBcvUsd={rateSnapshot.tasaBcv}
        tasaBcvEur={rateSnapshot.tasaBcvEur}
        rateMode="USD"
      />

      {canManageTeam && (
        <BusinessTeamSheet
          open={teamOpen}
          onClose={() => setTeamOpen(false)}
          supplierId={supplier.id}
          supplierName={supplier.name}
          currentUserId={currentUserId}
          members={teamMembers}
        />
      )}

      <BusinessQuoteEditorSheet
        order={quoteOrder}
        supplierId={supplier.id}
        supplierName={supplier.name}
        products={products}
        ivaPct={Number(supplier.default_iva_pct ?? 16)}
        rateSnapshot={rateSnapshot}
        onClose={() => setQuoteOrder(null)}
        onSaved={() => router.refresh()}
      />

      <BusinessAdvancedRatesSheet
        open={advancedRatesOpen}
        onClose={() => setAdvancedRatesOpen(false)}
        supplierId={supplier.id}
        snapshot={rateSnapshot}
        onSnapshotUpdated={(next) => {
          setRateSnapshot(next);
          router.refresh();
        }}
      />

      <ProductImageLightbox
        product={previewProduct}
        onClose={() => setPreviewProduct(null)}
      />
    </div>
  );
}
