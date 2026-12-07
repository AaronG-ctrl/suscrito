"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, CheckCircle2, Store } from "lucide-react";
import { registerB2BClientAction } from "@/app/business/actions";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { createClient } from "@/lib/supabase/client";
import {
  B2B_BUSINESS_TYPE_OPTIONS,
  normalizeB2BBusinessType,
  type B2BBusinessType,
} from "@/types/business";

function BusinessRegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialName = (searchParams.get("name") ?? "").trim();
  const initialPhone = (searchParams.get("phone") ?? "").trim();
  const rawType = searchParams.get("type");
  const initialBusinessType = normalizeB2BBusinessType(rawType);
  const isPrefilled = Boolean(
    initialName || initialPhone || (rawType && initialBusinessType !== "general")
  );

  const [businessName, setBusinessName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [businessType, setBusinessType] =
    useState<B2BBusinessType>(initialBusinessType);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setError(null);
    setLoading(true);

    try {
      const res = await registerB2BClientAction({
        businessName,
        phone,
        email,
        password,
        businessType,
      });

      if (!res.ok) {
        setError(res.error || "No se pudo completar el registro.");
        setLoading(false);
        return;
      }

      const supabase = createClient();
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (signInErr) {
        router.push("/login?redirect=/business");
        return;
      }

      router.push("/business");
      router.refresh();
    } catch {
      setError("Ocurrió un error inesperado. Intenta de nuevo.");
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-md py-2">
      <Card padding="lg" className="space-y-5">
        <div className="space-y-1.5">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-mint/15 text-mint-hover dark:text-mint">
            <Store className="h-5 w-5" />
          </div>
          <h1 className="text-xl font-extrabold tracking-tight text-ocean dark:text-slate-50">
            Registra tu comercio
          </h1>
          <p className="text-xs leading-relaxed text-secondary">
            {isPrefilled
              ? "Confirma tus datos y crea tu acceso para pedir y ver tu estado de cuenta en tiempo real."
              : "Solo 4 datos para pedir directo a Insumos Fasano y ver tu estado de cuenta en tiempo real."}
          </p>
        </div>

        {isPrefilled && (
          <div className="flex items-start gap-2 rounded-xl border border-mint/30 bg-mint/10 px-3 py-2 text-xs leading-relaxed text-ocean dark:border-mint/25 dark:bg-mint/10 dark:text-slate-100">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-mint-hover dark:text-mint" />
            <span>
              Tu cuenta se vinculará automáticamente con Insumos Fasano; solo crea tu correo y contraseña.
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <Input
            label="Nombre del comercio"
            name="business_name"
            placeholder="Ej. Café El Ávila / Pizzería Roma"
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            required
          />

          <Input
            label="WhatsApp"
            name="phone"
            type="tel"
            placeholder="Ej. 0414-1234567"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
          />

          <div className="min-w-0 space-y-1 sm:space-y-1.5">
            <label
              htmlFor="business_type"
              className="block truncate whitespace-nowrap text-xs font-semibold uppercase tracking-wide text-secondary"
            >
              Tipo de comercio
            </label>
            <select
              id="business_type"
              name="business_type"
              value={businessType}
              onChange={(e) =>
                setBusinessType(normalizeB2BBusinessType(e.target.value))
              }
              className="h-10 w-full min-w-0 max-w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-ocean focus:border-mint focus:outline-none focus:ring-2 focus:ring-mint/30 sm:h-11 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              {B2B_BUSINESS_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <Input
            label="Correo electrónico"
            name="email"
            type="email"
            autoComplete="email"
            autoFocus={Boolean(initialName && initialPhone)}
            placeholder="pedidos@tucomercio.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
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
            required
          />

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-600 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}

          <Button type="submit" variant="primary" size="lg" fullWidth disabled={loading}>
            {loading ? "Creando cuenta..." : "Entrar al catálogo"}
            {!loading && <ArrowRight className="h-4 w-4" />}
          </Button>
        </form>

        <p className="text-center text-xs text-secondary">
          ¿Ya tienes cuenta?{" "}
          <Link
            href="/login?redirect=/business"
            className="font-semibold text-ocean underline decoration-mint decoration-2 underline-offset-4 dark:text-slate-100"
          >
            Iniciar sesión
          </Link>
        </p>
      </Card>
    </div>
  );
}

export default function BusinessRegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-md py-2">
          <Card padding="lg" className="space-y-3">
            <div className="h-10 w-10 animate-pulse rounded-xl bg-mint/15" />
            <div className="h-6 w-48 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-4 w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800/60" />
          </Card>
        </div>
      }
    >
      <BusinessRegisterForm />
    </Suspense>
  );
}
