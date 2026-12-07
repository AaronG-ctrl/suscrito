"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Building2,
  CreditCard,
  Home,
  MapPin,
  Settings,
  SlidersHorizontal,
  Truck,
  Wallet,
} from "lucide-react";
import { SuscritoLogo } from "@/components/brand/SuscritoLogo";
import { LogoutButton } from "@/components/layout/LogoutButton";
import { Badge } from "@/components/ui/Badge";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import type { UserRole } from "@/types/database";

interface NavItem {
  label: string;
  href: string;
  tabKey?: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_BY_ROLE: Record<UserRole, NavItem[]> = {
  cliente: [
    { label: "Inicio", href: "/cliente/dashboard", icon: Home },
    { label: "Mi Plan", href: "/cliente/onboarding", icon: SlidersHorizontal },
  ],
  comprador: [
    { label: "Mis Rutas", href: "/comprador/dashboard", icon: Truck },
    { label: "Billetera", href: "/comprador/billetera", icon: Wallet },
  ],
  admin: [
    { label: "Pagos", href: "/admin/dashboard?tab=pagos", tabKey: "pagos", icon: CreditCard },
    { label: "Rutas", href: "/admin/dashboard?tab=rutas", tabKey: "rutas", icon: MapPin },
    { label: "Envases", href: "/admin/dashboard?tab=billeteras", tabKey: "billeteras", icon: Wallet },
    { label: "Config", href: "/admin/dashboard?tab=config", tabKey: "config", icon: Settings },
  ],
};

const ROLE_LABEL: Record<UserRole, string> = {
  cliente: "Cliente",
  comprador: "Comprador",
  admin: "Admin",
};

function BottomNavItems({ role }: { role: UserRole }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const navItems = NAV_BY_ROLE[role];
  const [activeAdminTab, setActiveAdminTab] = useState<string>(
    () => searchParams.get("tab") || "pagos"
  );

  useEffect(() => {
    setActiveAdminTab(searchParams.get("tab") || "pagos");
  }, [searchParams]);

  useEffect(() => {
    const syncFromEvent = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (detail) setActiveAdminTab(detail);
    };
    const syncFromHistory = () => {
      const params = new URLSearchParams(window.location.search);
      setActiveAdminTab(params.get("tab") || "pagos");
    };

    window.addEventListener("suscrito:admin-tab", syncFromEvent);
    window.addEventListener("popstate", syncFromHistory);
    return () => {
      window.removeEventListener("suscrito:admin-tab", syncFromEvent);
      window.removeEventListener("popstate", syncFromHistory);
    };
  }, []);

  return (
    <div className="mx-auto flex h-16 max-w-2xl items-center justify-around px-2">
      {navItems.map((item) => {
        const Icon = item.icon;
        const baseHref = item.href.split("?")[0];
        const isActive = item.tabKey
          ? pathname === "/admin/dashboard" && activeAdminTab === item.tabKey
          : pathname === baseHref || pathname.startsWith(`${baseHref}/`);

        const sharedClasses = `touch-manipulation flex flex-1 flex-col items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold transition-all active:scale-95 ${
          isActive ? "text-ocean" : "text-secondary hover:text-ocean"
        }`;

        const iconPill = (
          <>
            <span
              className={`flex h-7 w-11 items-center justify-center rounded-full transition-colors duration-150 ${
                isActive ? "bg-mint/20 text-ocean" : "text-secondary"
              }`}
            >
              <Icon className="h-4 w-4" />
            </span>
            <span>{item.label}</span>
          </>
        );

        if (item.tabKey && pathname === "/admin/dashboard") {
          return (
            <button
              key={item.href}
              type="button"
              onClick={() => {
                const nextTab = item.tabKey!;
                setActiveAdminTab(nextTab);
                window.history.replaceState(null, "", item.href);
                window.dispatchEvent(
                  new CustomEvent("suscrito:admin-tab", { detail: nextTab })
                );
                document
                  .getElementById("app-main-scroll")
                  ?.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className={sharedClasses}
            >
              {iconPill}
            </button>
          );
        }

        return (
          <Link key={item.href} href={item.href} className={sharedClasses}>
            {iconPill}
          </Link>
        );
      })}
    </div>
  );
}

const ADMIN_VIEW_LINKS: Array<{ role: UserRole; label: string; href: string }> = [
  { role: "admin", label: "Admin", href: "/admin/dashboard" },
  { role: "cliente", label: "Cliente", href: "/cliente/dashboard" },
  { role: "comprador", label: "Comprador", href: "/comprador/dashboard" },
];

interface AppShellProps {
  role: UserRole;
  actualRole?: UserRole;
  userName?: string | null;
  children: React.ReactNode;
}

export function AppShell({ role, actualRole, userName, children }: AppShellProps) {
  const isAdminAccount = (actualRole ?? role) === "admin";

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-appbg sm:block sm:h-auto sm:min-h-screen sm:overflow-visible sm:pb-24">
      <header className="shrink-0 border-b border-slate-200 bg-white/95 backdrop-blur sm:sticky sm:top-0 sm:z-30">
        <div className="mx-auto flex h-[52px] max-w-2xl items-center justify-between px-4 sm:h-14">
          <Link href="/" className="flex items-center gap-2">
            <SuscritoLogo size="sm" />
          </Link>

          <div className="flex items-center gap-2">
            {userName && (
              <span className="hidden max-w-[140px] truncate text-xs font-medium text-secondary sm:inline">
                {userName}
              </span>
            )}
            <Link
              href={`/?switch=business&to=${encodeURIComponent(
                isAdminAccount ? "/business/panel" : "/business"
              )}`}
              title="Cambiar a Suscrito Business"
              className="touch-manipulation inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 text-[11px] font-semibold text-ocean transition-colors hover:border-mint/60 hover:bg-mint/10 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-mint/50"
            >
              <Building2 className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
              <span className="hidden sm:inline">Business</span>
            </Link>
            <Badge variant={role === "admin" ? "ai" : role === "comprador" ? "info" : "success"}>
              {ROLE_LABEL[role]}
            </Badge>
            <ThemeToggle />
            <LogoutButton />
          </div>
        </div>

        {isAdminAccount && (
          <div className="border-t border-slate-200/70 bg-appbg/80 px-4 py-1.5 dark:border-slate-800/80 dark:bg-slate-900/70">
            <div className="mx-auto flex max-w-2xl items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-secondary">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    role === "admin" ? "bg-electric" : "bg-amber-500"
                  }`}
                />
                {role === "admin" ? "Vista:" : "Vista prueba:"}
              </span>

              <div className="inline-flex rounded-lg border border-slate-200/90 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-800/90">
                {ADMIN_VIEW_LINKS.map((item) => {
                  const isCurrentView = role === item.role;
                  return (
                    <Link
                      key={item.role}
                      href={item.href}
                      className={`touch-manipulation rounded-md px-2.5 py-1 text-[11px] transition-colors ${
                        isCurrentView
                          ? "bg-mint font-bold text-ink shadow-sm"
                          : "font-medium text-secondary hover:text-ocean dark:text-slate-300 dark:hover:text-white"
                      }`}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </header>

      <main
        id="app-main-scroll"
        className="mx-auto flex w-full max-w-2xl flex-1 flex-col overflow-y-auto px-4 py-3 sm:block sm:overflow-visible sm:py-5"
      >
        {children}
      </main>

      <nav
        aria-label="Navegación principal"
        className="shrink-0 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:fixed sm:bottom-0 sm:left-0 sm:right-0 sm:z-30 sm:pb-0"
      >
        <Suspense fallback={<div className="h-16" />}>
          <BottomNavItems role={role} />
        </Suspense>
      </nav>
    </div>
  );
}
