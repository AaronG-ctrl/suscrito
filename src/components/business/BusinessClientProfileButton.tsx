"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Settings2 } from "lucide-react";
import {
  updateOwnB2BClientProfileAction,
  upgradeMagicClientToAccountAction,
} from "@/app/business/actions";
import { createClient } from "@/lib/supabase/client";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import {
  B2B_BUSINESS_TYPE_OPTIONS,
  normalizeB2BBusinessType,
  type B2BBusinessType,
} from "@/types/business";

interface BusinessClientProfileButtonProps {
  initialData: {
    businessName: string;
    contactName: string;
    phone: string;
    rif: string;
    address: string;
    defaultRequiresIva: boolean;
    businessType?: B2BBusinessType;
  };
  buttonLabel?: string;
  canCreateAccount?: boolean;
}

export function BusinessClientProfileButton({
  initialData,
  buttonLabel = "Mis datos",
  canCreateAccount = false,
}: BusinessClientProfileButtonProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [businessName, setBusinessName] = useState(initialData.businessName);
  const [contactName, setContactName] = useState(initialData.contactName);
  const [phone, setPhone] = useState(initialData.phone);
  const [rif, setRif] = useState(initialData.rif);
  const [address, setAddress] = useState(initialData.address);
  const [defaultRequiresIva, setDefaultRequiresIva] = useState(
    initialData.defaultRequiresIva
  );
  const [businessType, setBusinessType] = useState<B2BBusinessType>(
    normalizeB2BBusinessType(initialData.businessType)
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAccountForm, setShowAccountForm] = useState(false);
  const [accEmail, setAccEmail] = useState("");
  const [accPassword, setAccPassword] = useState("");
  const [accBusy, setAccBusy] = useState(false);
  const [accError, setAccError] = useState<string | null>(null);
  const [accSaved, setAccSaved] = useState(false);

  async function handleCreateAccount(e: React.FormEvent) {
    e.preventDefault();
    if (accBusy) return;
    setAccError(null);
    setAccBusy(true);

    const res = await upgradeMagicClientToAccountAction({
      email: accEmail,
      password: accPassword,
    });

    if (!res.ok) {
      setAccError(res.error || "No se pudo crear la cuenta.");
      setAccBusy(false);
      return;
    }

    const supabase = createClient();
    await supabase.auth.signInWithPassword({
      email: accEmail.trim().toLowerCase(),
      password: accPassword,
    });

    setAccBusy(false);
    setAccSaved(true);
    router.refresh();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setError(null);
    setSaving(true);

    const res = await updateOwnB2BClientProfileAction({
      businessName,
      contactName,
      phone,
      rif,
      address,
      defaultRequiresIva,
      businessType,
    });

    setSaving(false);
    if (!res.ok) {
      setError(res.error || "No se pudieron guardar los datos.");
      return;
    }

    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-ocean hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
      >
        <Settings2 className="h-3.5 w-3.5 text-mint-hover dark:text-mint" />
        <span>{buttonLabel}</span>
      </button>

      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title="Datos de tu comercio"
        subtitle="Se usarán automáticamente en tus próximos pedidos"
      >
        <form onSubmit={handleSubmit} className="space-y-2.5">
          <input
            type="text"
            required
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            placeholder="Nombre del comercio *"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />

          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder="Encargado / contacto"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="WhatsApp *"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          <input
            type="text"
            value={rif}
            onChange={(e) => setRif(e.target.value)}
            placeholder="RIF (opcional, para factura fiscal)"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />

          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Dirección de entrega en Caracas"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />

          <select
            aria-label="Tipo de comercio"
            value={businessType}
            onChange={(e) =>
              setBusinessType(normalizeB2BBusinessType(e.target.value))
            }
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {B2B_BUSINESS_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                Rubro: {opt.label}
              </option>
            ))}
          </select>

          <label className="flex items-center gap-2 text-xs text-ocean dark:text-slate-200">
            <input
              type="checkbox"
              checked={defaultRequiresIva}
              onChange={(e) => setDefaultRequiresIva(e.target.checked)}
              className="h-4 w-4 accent-mint"
            />
            Por defecto pedir Factura Fiscal (+16% IVA)
          </label>

          {error && <p className="text-xs font-medium text-red-600">{error}</p>}

          <Button type="submit" variant="primary" size="lg" fullWidth disabled={saving}>
            <Check className="h-4 w-4" />
            {saving ? "Guardando..." : "Guardar mis datos"}
          </Button>
        </form>

        {canCreateAccount && !accSaved && (
          <div className="mt-4 border-t border-slate-200/70 pt-3 dark:border-slate-800">
            {!showAccountForm ? (
              <button
                type="button"
                onClick={() => setShowAccountForm(true)}
                className="w-full text-center text-[11px] font-medium text-secondary hover:text-ocean dark:hover:text-slate-100"
              >
                Crear acceso con correo y contraseña (opcional)
              </button>
            ) : (
              <form onSubmit={handleCreateAccount} className="space-y-2.5">
                <p className="text-[11px] font-semibold text-secondary">
                  Opcional: guarda un correo y contraseña para entrar desde otros dispositivos.
                </p>
                <input
                  type="email"
                  required
                  value={accEmail}
                  onChange={(e) => setAccEmail(e.target.value)}
                  placeholder="Correo electrónico"
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={accPassword}
                  onChange={(e) => setAccPassword(e.target.value)}
                  placeholder="Contraseña (mín. 6 caracteres)"
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-ocean dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                {accError && (
                  <p className="text-xs font-medium text-red-600">{accError}</p>
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAccountForm(false)}
                    className="h-9 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-secondary dark:border-slate-700"
                  >
                    Cancelar
                  </button>
                  <Button
                    type="submit"
                    variant="outline"
                    size="sm"
                    fullWidth
                    disabled={accBusy}
                  >
                    {accBusy ? "Creando..." : "Guardar acceso"}
                  </Button>
                </div>
              </form>
            )}
          </div>
        )}

        {accSaved && (
          <p className="mt-3 text-center text-xs font-semibold text-emerald-600">
            Acceso con correo guardado correctamente.
          </p>
        )}
      </BottomSheet>
    </>
  );
}
