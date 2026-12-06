"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, Lock } from "lucide-react";
import { SuscritoLogo } from "@/components/brand/SuscritoLogo";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { resolveAuthenticatedHomePath } from "@/lib/authRedirect";
import { createClient } from "@/lib/supabase/client";
import type { UserRole } from "@/types/database";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectParam = searchParams.get("redirect");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const supabase = createClient();
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInError || !data.user) {
        setError(signInError?.message || "Credenciales inválidas.");
        setLoading(false);
        return;
      }

      const { data: profile } = await supabase
        .from("users")
        .select("role")
        .eq("id", data.user.id)
        .maybeSingle<{ role: UserRole }>();

      const role =
        profile?.role ??
        ((data.user.user_metadata?.role as UserRole | undefined) || "cliente");

      const isSafeBusinessRedirect =
        Boolean(redirectParam) &&
        redirectParam!.startsWith("/business") &&
        !redirectParam!.startsWith("//");
      const isSafeRoleRedirect =
        Boolean(redirectParam) &&
        redirectParam!.startsWith(`/${role}`) &&
        !redirectParam!.startsWith("//");

      const target =
        isSafeBusinessRedirect || isSafeRoleRedirect
          ? redirectParam!
          : await resolveAuthenticatedHomePath(supabase, data.user.id, role);

      router.push(target);
      router.refresh();
    } catch {
      setError("Ocurrió un error al iniciar sesión. Intenta nuevamente.");
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col sm:flex-none sm:rounded-2xl sm:border sm:border-slate-200/80 sm:bg-white sm:p-7 sm:shadow-sm dark:sm:border-slate-800 dark:sm:bg-[#111b2e]">
      <div className="mb-6 space-y-1.5">
        <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-[-0.025em] text-ocean dark:text-slate-50">
          Iniciar sesión
        </h1>
        <p className="text-[15px] text-secondary dark:text-slate-400">
          Ingresa a tu cuenta para ver o ajustar tus entregas.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-1 flex-col">
        <div className="space-y-4">
          <Input
            label="Correo electrónico"
            type="email"
            name="email"
            autoComplete="email"
            placeholder="vecino@correo.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-12 rounded-xl text-[15px] sm:h-12"
            required
          />

          <Input
            label="Contraseña"
            type="password"
            name="password"
            autoComplete="current-password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-12 rounded-xl text-[15px] sm:h-12"
            required
          />

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-600">
              {error}
            </div>
          )}
        </div>

        <div className="mt-auto space-y-4 pt-7 sm:mt-6 sm:pt-0">
          <Button
            type="submit"
            fullWidth
            disabled={loading}
            className="h-14 rounded-2xl text-base font-bold"
          >
            <Lock className="h-4 w-4" />
            {loading ? "Entrando..." : "Entrar a Suscrito"}
            {!loading && <ArrowRight className="h-5 w-5" />}
          </Button>

          <p className="text-center text-sm text-secondary dark:text-slate-400">
            ¿Nuevo en la zona?{" "}
            <Link
              href={
                redirectParam?.startsWith("/business")
                  ? "/business/registro"
                  : "/registro"
              }
              className="font-semibold text-ocean underline decoration-mint decoration-2 underline-offset-4 dark:text-slate-100"
            >
              Crea tu cuenta
            </Link>
          </p>
        </div>
      </form>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="relative flex min-h-dvh flex-col overflow-x-hidden bg-appbg text-ocean dark:text-slate-100">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_80%_45%_at_50%_-10%,rgba(0,212,178,0.09),transparent_70%)] dark:bg-[radial-gradient(ellipse_80%_45%_at_50%_-10%,rgba(0,212,178,0.12),transparent_70%)]"
      />

      {/* Header app con volver + logo centrado */}
      <header className="sticky top-0 z-20 shrink-0 border-b border-slate-200/60 bg-white/80 backdrop-blur-md dark:border-slate-800/70 dark:bg-[#090f1a]/80">
        <div className="relative mx-auto flex h-16 max-w-xl items-center justify-center px-5">
          <Link
            href="/"
            aria-label="Volver al inicio"
            className="absolute left-4 inline-flex h-9 w-9 items-center justify-center rounded-xl text-secondary transition-colors hover:bg-slate-100 hover:text-ocean dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <SuscritoLogo size="md" />
        </div>
      </header>

      <main className="relative mx-auto flex w-full max-w-md flex-1 flex-col px-6 pt-7 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:justify-center sm:px-4 sm:py-10">
        <Suspense
          fallback={
            <div className="flex flex-1 flex-col justify-center text-center">
              <p className="text-sm text-secondary">Cargando...</p>
            </div>
          }
        >
          <LoginForm />
        </Suspense>
      </main>
    </div>
  );
}
