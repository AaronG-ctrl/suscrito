"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, CheckCircle2 } from "lucide-react";
import { SuscritoLogo } from "@/components/brand/SuscritoLogo";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { createClient } from "@/lib/supabase/client";

export default function RegistroPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [needsEmailConfirm, setNeedsEmailConfirm] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const supabase = createClient();
      const origin = typeof window !== "undefined" ? window.location.origin : "";

      const { data, error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            phone: phone.trim(),
            role: "cliente",
          },
          emailRedirectTo: `${origin}/auth/callback`,
        },
      });

      if (signUpError) {
        setError(signUpError.message);
        setLoading(false);
        return;
      }

      if (data.session) {
        router.push("/cliente/onboarding");
        router.refresh();
        return;
      }

      setNeedsEmailConfirm(true);
      setLoading(false);
    } catch {
      setError("No se pudo completar el registro. Intenta nuevamente.");
      setLoading(false);
    }
  }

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
        <div className="flex flex-1 flex-col sm:flex-none sm:rounded-2xl sm:border sm:border-slate-200/80 sm:bg-white sm:p-7 sm:shadow-sm dark:sm:border-slate-800 dark:sm:bg-[#111b2e]">
          {needsEmailConfirm ? (
            <div className="my-auto space-y-5 text-center sm:my-0">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <div className="space-y-2">
                <h1 className="text-2xl font-extrabold text-ocean dark:text-slate-50">
                  ¡Revisa tu correo!
                </h1>
                <p className="text-[15px] leading-relaxed text-secondary dark:text-slate-400">
                  Enviamos un enlace de confirmación a{" "}
                  <strong className="text-ocean dark:text-slate-100">{email}</strong>. Al
                  confirmarlo te llevaremos directo a configurar tu plan de agua.
                </p>
              </div>
              <Link
                href="/login"
                className="inline-flex h-14 w-full items-center justify-center rounded-2xl bg-ocean text-base font-bold text-white transition-colors hover:bg-ocean/90"
              >
                Ir a iniciar sesión
              </Link>
            </div>
          ) : (
            <>
              <div className="mb-6 space-y-1.5">
                <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-[-0.025em] text-ocean dark:text-slate-50">
                  Crea tu cuenta
                </h1>
                <p className="text-[15px] text-secondary dark:text-slate-400">
                  En menos de 1 minuto configuras tu entrega.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="flex flex-1 flex-col">
                <div className="space-y-4">
                  <Input
                    label="Nombre completo"
                    name="full_name"
                    placeholder="Ej. María Rodríguez"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="h-12 rounded-xl text-[15px] sm:h-12"
                    required
                  />

                  <Input
                    label="WhatsApp"
                    name="phone"
                    type="tel"
                    placeholder="Ej. 0424-1234567"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="h-12 rounded-xl text-[15px] sm:h-12"
                    required
                  />

                  <Input
                    label="Correo electrónico"
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder="vecino@correo.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="h-12 rounded-xl text-[15px] sm:h-12"
                    required
                  />

                  <Input
                    label="Contraseña"
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Mínimo 6 caracteres"
                    minLength={6}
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
                    {loading ? "Creando cuenta..." : "Continuar"}
                    {!loading && <ArrowRight className="h-5 w-5" />}
                  </Button>

                  <p className="text-center text-sm text-secondary dark:text-slate-400">
                    ¿Ya tienes cuenta?{" "}
                    <Link
                      href="/login"
                      className="font-semibold text-ocean underline decoration-mint decoration-2 underline-offset-4 dark:text-slate-100"
                    >
                      Inicia sesión
                    </Link>
                  </p>
                </div>
              </form>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
