"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  ClipboardList,
  Droplet,
  LogIn,
  Package,
  ReceiptText,
  Store,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { SuscritoLogo } from "@/components/brand/SuscritoLogo";
import { LogoutButton } from "@/components/layout/LogoutButton";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

interface BusinessShellProps {
  supplierName: string;
  isAuthenticated: boolean;
  isAdmin: boolean;
  hogarHref: string;
  children: React.ReactNode;
}

interface SupplierNavItem {
  tabKey: "pedidos" | "comercios" | "catalogo" | "finanzas" | "resumen";
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const SUPPLIER_NAV_ITEMS: SupplierNavItem[] = [
  { tabKey: "pedidos", label: "Actividad", icon: ClipboardList },
  { tabKey: "comercios", label: "Comercios", icon: Users },
  { tabKey: "catalogo", label: "Catálogo", icon: Package },
  { tabKey: "finanzas", label: "Finanzas", icon: TrendingUp },
  { tabKey: "resumen", label: "Resumen", icon: Wallet },
];

const VALID_SUPPLIER_TABS = new Set<string>(
  SUPPLIER_NAV_ITEMS.map((item) => item.tabKey)
);

function SupplierBottomNavItems() {
  const searchParams = useSearchParams();
  const initialParam = searchParams.get("tab") || "pedidos";
  const [activeTab, setActiveTab] = useState<string>(() =>
    VALID_SUPPLIER_TABS.has(initialParam) ? initialParam : "pedidos"
  );

  useEffect(() => {
    const param = searchParams.get("tab") || "pedidos";
    setActiveTab(VALID_SUPPLIER_TABS.has(param) ? param : "pedidos");
  }, [searchParams]);

  useEffect(() => {
    const syncFromEvent = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (detail && VALID_SUPPLIER_TABS.has(detail)) {
        setActiveTab(detail);
      }
    };
    const syncFromHistory = () => {
      const params = new URLSearchParams(window.location.search);
      const param = params.get("tab") || "pedidos";
      setActiveTab(VALID_SUPPLIER_TABS.has(param) ? param : "pedidos");
    };

    window.addEventListener("suscrito:business-panel-tab", syncFromEvent);
    window.addEventListener("popstate", syncFromHistory);
    return () => {
      window.removeEventListener("suscrito:business-panel-tab", syncFromEvent);
      window.removeEventListener("popstate", syncFromHistory);
    };
  }, []);

  return (
    <div className="mx-auto flex h-16 max-w-2xl items-center justify-around px-1 sm:px-2">
      {SUPPLIER_NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const isActive = activeTab === item.tabKey;

        return (
          <button
            key={item.tabKey}
            type="button"
            onClick={() => {
              const nextTab = item.tabKey;
              setActiveTab(nextTab);
              window.history.replaceState(
                null,
                "",
                `/business/panel?tab=${nextTab}`
              );
              window.dispatchEvent(
                new CustomEvent("suscrito:business-panel-tab", {
                  detail: nextTab,
                })
              );
              document
                .getElementById("business-main-scroll")
                ?.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className={`touch-manipulation flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold transition-all active:scale-95 ${
              isActive
                ? "text-ocean dark:text-slate-100"
                : "text-secondary hover:text-ocean dark:text-slate-400 dark:hover:text-slate-100"
            }`}
          >
            <span
              className={`flex h-7 w-11 items-center justify-center rounded-full transition-colors duration-150 ${
                isActive
                  ? "bg-mint/20 text-ocean dark:text-mint"
                  : "text-secondary dark:text-slate-400"
              }`}
            >
              <Icon className="h-4 w-4" />
            </span>
            <span className="max-w-full truncate px-0.5">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function BusinessShell({
  supplierName,
  isAuthenticated,
  isAdmin,
  hogarHref,
  children,
}: BusinessShellProps) {
  const pathname = usePathname();
  const isSupplierView =
    pathname === "/business/panel" || pathname.startsWith("/business/panel/");

  const clientNavItems = [
    { label: "Catálogo", href: "/business", exact: true, icon: Store },
    { label: "Mi Cuenta", href: "/business/cuenta", exact: false, icon: ReceiptText },
  ];

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-appbg sm:block sm:h-auto sm:min-h-screen sm:overflow-visible sm:pb-24">
      <header className="shrink-0 border-b border-slate-200/80 bg-white/95 backdrop-blur sm:sticky sm:top-0 sm:z-30 dark:border-slate-800 dark:bg-[#090f1a]/95">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between gap-2 px-4">
          <Link
            href={isSupplierView ? "/business/panel" : "/business"}
            className="flex min-w-0 shrink-0 items-center gap-1.5"
          >
            <SuscritoLogo size="sm" variant="icon" />
            <span className="flex items-center gap-1.5">
              <span className="text-sm font-extrabold tracking-tight text-ocean sm:text-base dark:text-slate-100">
                Suscrito
              </span>
              <span className="rounded-md bg-mint/15 px-1.5 py-0.5 text-[10px] font-bold tracking-tight text-mint-hover sm:text-[11px] dark:bg-mint/15 dark:text-mint">
                Negocios
              </span>
            </span>
          </Link>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {isAdmin && (
              <Link
                href={`/?switch=hogar&to=${encodeURIComponent(hogarHref)}`}
                title="Cambiar a Suscrito Hogar"
                aria-label="Cambiar a Suscrito Hogar"
                className="touch-manipulation inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 text-[11px] font-semibold text-ocean transition-colors hover:border-mint/60 hover:bg-mint/10 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-mint/50"
              >
                <Droplet className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
                <span className="hidden sm:inline">Hogar</span>
              </Link>
            )}
            <ThemeToggle />
            {isAuthenticated ? (
              <LogoutButton />
            ) : (
              <Link
                href="/login?redirect=/business"
                className="inline-flex h-9 items-center gap-1 rounded-lg bg-mint px-2.5 text-xs font-bold text-ink transition-colors hover:bg-mint-hover"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Entrar</span>
              </Link>
            )}
          </div>
        </div>

        {/* Selector estricto de vistas SOLO para cuenta Admin (evita mezclar proveedor y comercio) */}
        {isAdmin && (
          <div className="border-t border-slate-200/70 bg-appbg/80 px-4 py-1.5 dark:border-slate-800/80 dark:bg-slate-900/70">
            <div className="mx-auto flex max-w-2xl items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-secondary">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isSupplierView ? "bg-electric" : "bg-amber-500"
                  }`}
                />
                Vista:
              </span>

              <div className="inline-flex rounded-lg border border-slate-200/90 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-800/90">
                <Link
                  href="/business/panel"
                  className={`touch-manipulation rounded-md px-2.5 py-1 text-[11px] transition-colors ${
                    isSupplierView
                      ? "bg-mint font-bold text-ink shadow-sm"
                      : "font-medium text-secondary hover:text-ocean dark:text-slate-300 dark:hover:text-white"
                  }`}
                >
                  {supplierName}
                </Link>
                <Link
                  href="/business"
                  className={`touch-manipulation rounded-md px-2.5 py-1 text-[11px] transition-colors ${
                    !isSupplierView
                      ? "bg-mint font-bold text-ink shadow-sm"
                      : "font-medium text-secondary hover:text-ocean dark:text-slate-300 dark:hover:text-white"
                  }`}
                >
                  Negocio cliente
                </Link>
              </div>
            </div>
          </div>
        )}
      </header>

      <main
        id="business-main-scroll"
        className="mx-auto flex w-full max-w-2xl flex-1 flex-col overflow-y-auto px-4 py-3.5 sm:block sm:overflow-visible sm:py-5"
      >
        {children}
      </main>

      <nav
        aria-label={
          isSupplierView
            ? "Navegación del panel proveedor"
            : "Navegación Suscrito Negocios"
        }
        className="shrink-0 border-t border-slate-200/80 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:fixed sm:bottom-0 sm:left-0 sm:right-0 sm:z-30 sm:pb-0 dark:border-slate-800 dark:bg-[#090f1a]/95"
      >
        {isSupplierView ? (
          <Suspense fallback={<div className="h-16" />}>
            <SupplierBottomNavItems />
          </Suspense>
        ) : (
          <div className="mx-auto flex h-16 max-w-2xl items-center justify-around px-2">
            {clientNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = item.exact
                ? pathname === item.href
                : pathname === item.href || pathname.startsWith(`${item.href}/`);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`touch-manipulation flex flex-1 flex-col items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold transition-all active:scale-95 ${
                    isActive
                      ? "text-ocean dark:text-slate-100"
                      : "text-secondary hover:text-ocean dark:text-slate-400 dark:hover:text-slate-100"
                  }`}
                >
                  <span
                    className={`flex h-7 w-11 items-center justify-center rounded-full transition-colors duration-150 ${
                      isActive
                        ? "bg-mint/20 text-ocean dark:text-mint"
                        : "text-secondary dark:text-slate-400"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        )}
      </nav>
    </div>
  );
}
