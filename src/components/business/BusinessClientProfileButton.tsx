"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Settings2 } from "lucide-react";
import { updateOwnB2BClientProfileAction } from "@/app/business/actions";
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
}

export function BusinessClientProfileButton({
  initialData,
  buttonLabel = "Mis datos",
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
      </BottomSheet>
    </>
  );
}
