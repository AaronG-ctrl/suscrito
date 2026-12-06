"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, LogIn, ReceiptText, Store } from "lucide-react";
import { SuscritoLogo } from "@/components/brand/SuscritoLogo";
import { LogoutButton } from "@/components/layout/LogoutButton";
import { ModeSwitcher } from "@/components/layout/ModeSwitcher";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

interface BusinessShellProps {
  supplierName: string;
  isAuthenticated: boolean;
  canManageSupplier: boolean;
  hogarHref: string;
  userName?: string | null;
  children: React.ReactNode;
}

export function BusinessShell({
  supplierName,
  isAuthenticated,
  canManageSupplier,
  hogarHref,
  userName,
  children,
}: BusinessShellProps) {
  const pathname = usePathname();

  const navItems = [
    { label: "Catálogo", href: "/business", exact: true, icon: Store },
    { label: "Mi Cuenta", href: "/business/cuenta", exact: false, icon: ReceiptText },
    ...(canManageSupplier
      ? [{ label: "Panel", href: "/business/panel", exact: false, icon: BarChart3 }]
      : []),
  ];

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-appbg sm:block sm:h-auto sm:min-h-screen sm:overflow-visible sm:pb-24">
      <header className="shrink-0 border-b border-slate-200 bg-white/95 backdrop-blur sm:sticky sm:top-0 sm:z-30 dark:border-slate-800 dark:bg-[#090f1a]/95">
        <div className="mx-auto flex h-[54px] max-w-2xl items-center justify-between gap-2 px-4 sm:h-16">
          <div className="flex min-w-0 items-center gap-2">
            <Link href="/business" className="flex shrink-0 items-center gap-1.5">
              <SuscritoLogo size="sm" variant="icon" />
              <span className="text-base font-extrabold tracking-tight text-ocean dark:text-slate-100">
                Suscrito
              </span>
            </Link>
            <span className="rounded-full border border-mint/30 bg-mint/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-mint-hover dark:text-mint">
              Business
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <ModeSwitcher
              activeMode="business"
              hogarHref={hogarHref}
              businessHref="/business"
              compact
            />
            <ThemeToggle />
            {isAuthenticated ? (
              <LogoutButton />
            ) : (
              <Link
                href="/login?redirect=/business"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-mint px-2.5 text-xs font-bold text-ink transition-colors hover:bg-mint-hover"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Entrar</span>
              </Link>
            )}
          </div>
        </div>

        <div className="border-t border-slate-200/70 bg-appbg/80 px-4 py-1 dark:border-slate-800/80 dark:bg-slate-900/70">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-2 text-[11px] text-secondary dark:text-slate-400">
            <span className="truncate font-semibold text-ocean dark:text-slate-200">
              Proveedor: {supplierName}
            </span>
            {userName && (
              <span className="hidden truncate sm:inline">{userName}</span>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col overflow-y-auto px-4 py-4 sm:block sm:overflow-visible sm:py-6">
        {children}
      </main>

      <nav
        aria-label="Navegación Suscrito Business"
        className="shrink-0 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:fixed sm:bottom-0 sm:left-0 sm:right-0 sm:z-30 sm:pb-0 dark:border-slate-800 dark:bg-[#090f1a]/95"
      >
        <div className="mx-auto flex h-16 max-w-2xl items-center justify-around px-2">
          {navItems.map((item) => {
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
      </nav>
    </div>
  );
}
