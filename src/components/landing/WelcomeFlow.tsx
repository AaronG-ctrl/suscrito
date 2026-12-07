"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Building2, CheckCircle2, Loader2, ShieldCheck, Truck } from "lucide-react";
import { SuscritoLogo } from "@/components/brand/SuscritoLogo";
import { ModeSwitcher } from "@/components/layout/ModeSwitcher";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

interface WelcomeFlowProps {
  autoRedirect?: boolean;
  isBusiness?: boolean;
  initialRedirectPath?: string | null;
  redirectDelayMs?: number;
}

export function WelcomeFlow({
  autoRedirect = false,
  isBusiness = false,
  initialRedirectPath = null,
  redirectDelayMs = 0,
}: WelcomeFlowProps) {
  const router = useRouter();
  const [stage, setStage] = useState<"cover" | "overview">("cover");
  const [isRedirecting, setIsRedirecting] = useState(autoRedirect);
  const [isBusinessMode, setIsBusinessMode] = useState(isBusiness);

  useEffect(() => {
    if (!autoRedirect) return;
    if (initialRedirectPath) {
      router.prefetch(initialRedirectPath);
      if (redirectDelayMs > 0) {
        const timer = window.setTimeout(() => {
          router.replace(initialRedirectPath);
        }, redirectDelayMs);
        return () => window.clearTimeout(timer);
      }
      router.replace(initialRedirectPath);
      return;
    }

    let cancelled = false;

    async function redirectToHome() {
      const startedAt = Date.now();
      try {
        const res = await fetch("/api/auth/home", { cache: "no-store" });
        if (!res.ok) throw new Error("Failed to resolve home path");
        const data = (await res.json()) as { path?: string | null };
        if (!cancelled && data.path) {
          setIsBusinessMode(data.path.startsWith("/business"));
          const minDelay = redirectDelayMs > 0 ? redirectDelayMs : 1650;
          const remaining = Math.max(0, minDelay - (Date.now() - startedAt));
          if (remaining > 0) {
            await new Promise((resolve) => window.setTimeout(resolve, remaining));
          }
          if (!cancelled) {
            router.replace(data.path);
          }
          return;
        }
      } catch {
        // Fallback to normal welcome actions if session check fails
      }
      if (!cancelled) {
        setIsRedirecting(false);
      }
    }

    void redirectToHome();
    return () => {
      cancelled = true;
    };
  }, [autoRedirect, initialRedirectPath, redirectDelayMs, router]);

  if (stage === "cover") {
    return (
      <div className="relative flex min-h-dvh flex-col overflow-hidden bg-[#0A2540] text-white">
        {/* Luz ambiental animada */}
        <div
          aria-hidden="true"
          className="animate-glow-pulse pointer-events-none absolute -top-24 left-1/2 h-96 w-96 rounded-full bg-mint/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full bg-electric/20 blur-3xl"
        />

        {/* Marca centrada con animación de entrada */}
        <div className="relative flex flex-1 flex-col items-center justify-center px-6 text-center">
          <div className="animate-emblem-in mb-7 flex h-32 w-32 items-center justify-center rounded-[34px] border border-white/15 bg-white/[0.07] shadow-[0_28px_80px_-16px_rgba(0,212,178,0.42)] backdrop-blur-md">
            <SuscritoLogo variant="icon" theme="dark" size="2xl" animated />
          </div>

          <div className="animate-rise-1 flex items-center justify-center gap-2.5 sm:gap-3">
            <h1 className="text-5xl font-extrabold tracking-[-0.035em] text-white sm:text-6xl">
              Suscrito
            </h1>
            {isBusinessMode && (
              <span className="rounded-xl border border-mint/30 bg-mint/15 px-2.5 py-1 text-xs font-bold uppercase tracking-wider text-mint shadow-[0_0_24px_-6px_rgba(0,212,178,0.5)] sm:text-sm">
                Negocios
              </span>
            )}
          </div>

          <p className="animate-rise-2 mt-4 max-w-[300px] text-[1.4rem] font-semibold leading-[1.25] tracking-[-0.015em] text-slate-200 [text-wrap:balance] sm:max-w-md sm:text-[1.65rem]">
            {isBusinessMode ? (
              <>
                Tu negocio en{" "}
                <span className="bg-gradient-to-r from-[#00D4B2] to-[#7EEBD8] bg-clip-text text-transparent">
                  piloto automático.
                </span>
              </>
            ) : (
              <>
                Tus botellones de agua en{" "}
                <span className="bg-gradient-to-r from-[#00D4B2] to-[#7EEBD8] bg-clip-text text-transparent">
                  piloto automático.
                </span>
              </>
            )}
          </p>
        </div>

        {/* Acciones ancladas abajo */}
        <div className="animate-rise-3 relative mx-auto w-full max-w-sm space-y-3 px-6 pb-[max(2rem,env(safe-area-inset-bottom))]">
          {isRedirecting ? (
            <div
              role="status"
              aria-live="polite"
              className="flex h-14 items-center justify-center gap-2.5 text-sm font-medium text-white/80"
            >
              <Loader2 className="h-4 w-4 animate-spin text-mint" />
              <span>Abriendo tu panel...</span>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setStage("overview")}
                className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-mint px-6 text-base font-bold text-ink shadow-[0_14px_34px_-8px_rgba(0,212,178,0.55)] transition-all hover:bg-mint-hover active:scale-[0.99]"
              >
                Comenzar
                <ArrowRight className="h-5 w-5" />
              </button>

              <Link
                href="/login"
                className="flex h-11 w-full items-center justify-center text-sm font-semibold text-white/80 transition-colors hover:text-white"
              >
                Ya tengo cuenta
              </Link>

              <Link
                href="/?switch=business&to=%2Fbusiness"
                className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-4 text-xs font-semibold text-mint transition-colors hover:bg-white/[0.12]"
              >
                <Building2 className="h-3.5 w-3.5" />
                ¿Eres comercio o proveedor? Ir a Suscrito Negocios →
              </Link>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="animate-fade-in relative flex min-h-dvh flex-col overflow-x-hidden bg-appbg text-ocean dark:text-slate-100">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_80%_45%_at_50%_-10%,rgba(0,212,178,0.10),transparent_70%)] dark:bg-[radial-gradient(ellipse_80%_45%_at_50%_-10%,rgba(0,212,178,0.12),transparent_70%)]"
      />

      {/* Header con logo y switcher Hogar / Business */}
      <header className="sticky top-0 z-20 shrink-0 border-b border-slate-200/60 bg-white/80 backdrop-blur-md dark:border-slate-800/70 dark:bg-[#090f1a]/80">
        <div className="mx-auto flex h-16 max-w-xl items-center justify-between gap-3 px-5">
          <button
            type="button"
            onClick={() => setStage("cover")}
            aria-label="Volver a portada de Suscrito"
            className="focus:outline-none"
          >
            <SuscritoLogo size="md" />
          </button>
          <ModeSwitcher activeMode="hogar" compact />
        </div>
      </header>

      <main className="relative mx-auto flex w-full max-w-xl flex-1 flex-col px-5 pt-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pt-12 sm:pb-16">
        {/* Hero + CTA centrado protagonista */}
        <section className="space-y-6">
          <div className="space-y-3 sm:space-y-4">
            <h1 className="text-[1.95rem] font-extrabold leading-[1.14] tracking-[-0.025em] text-ocean [text-wrap:balance] sm:text-[2.65rem] dark:text-slate-50">
              ¿Otra vez se acabó el agua y nadie quiere bajar los botellones?
            </h1>

            <p className="text-base leading-relaxed text-secondary sm:text-lg dark:text-slate-400">
              Pon tus botellones de agua en piloto automático con{" "}
              <strong className="font-semibold text-ocean dark:text-slate-100">Suscrito</strong>.
              Recibe tus botellones de 20L en tu puerta; nosotros nos ocupamos del resto.
            </p>
          </div>

          <div className="flex justify-center py-2">
            <Link
              href="/registro"
              className="flex h-[60px] w-full max-w-sm items-center justify-center gap-2.5 rounded-2xl bg-mint px-7 text-[17px] font-extrabold text-ink transition-colors hover:bg-mint-hover active:scale-[0.99]"
            >
              Configurar mi plan
              <ArrowRight className="h-5 w-5" />
            </Link>
          </div>
        </section>

        {/* Tarjeta de confianza */}
        <section aria-label="Beneficios del servicio" className="mt-7 sm:mt-9">
          <div className="divide-y divide-slate-200/60 rounded-2xl border border-slate-200/75 bg-white/80 p-4 shadow-[0_1px_3px_rgba(10,37,64,0.03)] backdrop-blur-sm sm:grid sm:grid-cols-3 sm:gap-5 sm:divide-y-0 sm:p-5 dark:divide-slate-800/70 dark:border-slate-800/80 dark:bg-slate-900/55">
            <div className="flex items-start gap-3.5 pb-3.5 sm:flex-col sm:gap-2.5 sm:pb-0">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-mint/12 text-mint-hover dark:bg-mint/15 dark:text-mint">
                <CheckCircle2 className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-ocean dark:text-slate-100">
                  Higiene sellada
                </h2>
                <p className="mt-0.5 text-[13px] leading-snug text-secondary dark:text-slate-400">
                  Precinto térmico de seguridad en cada botellón.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 py-3.5 sm:flex-col sm:gap-2.5 sm:py-0">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-mint/12 text-mint-hover dark:bg-mint/15 dark:text-mint">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-ocean dark:text-slate-100">
                  Rostro conocido y PIN
                </h2>
                <p className="mt-0.5 text-[13px] leading-snug text-secondary dark:text-slate-400">
                  Ves a tu repartidor y validas con tu código.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 pt-3.5 sm:flex-col sm:gap-2.5 sm:pt-0">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-mint/12 text-mint-hover dark:bg-mint/15 dark:text-mint">
                <Truck className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-ocean dark:text-slate-100">
                  Tú tienes el control
                </h2>
                <p className="mt-0.5 text-[13px] leading-snug text-secondary dark:text-slate-400">
                  Aviso 24h antes por WhatsApp; pagas o pausas en 1 clic.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Pie: enlace de sesión + selector discreto de modo oscuro */}
        <footer className="mt-auto flex flex-col items-center gap-3 pt-6">
          <p className="text-center text-sm text-secondary dark:text-slate-400">
            ¿Ya tienes cuenta?{" "}
            <Link
              href="/login"
              className="font-semibold text-ocean underline decoration-mint decoration-2 underline-offset-4 dark:text-slate-100"
            >
              Inicia sesión
            </Link>
          </p>
          <ThemeToggle variant="pill" />
        </footer>
      </main>
    </div>
  );
}
