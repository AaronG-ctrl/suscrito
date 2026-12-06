"use client";

import React, { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Droplets,
  Minus,
  Plus,
} from "lucide-react";
import { activateSubscriptionAction } from "@/app/cliente/actions";
import { TransparentTariffToggle } from "@/components/landing/TransparentTariffToggle";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import {
  calculateOrderTotals,
  formatBs,
  formatDayOfWeek,
  formatSlotRange,
  formatUsd,
  usdToBs,
} from "@/lib/pricing";
import type { Product, Subscription, UserProfile, ZoneSlot } from "@/types/database";

const AddressMapPicker = dynamic(
  () =>
    import("@/components/cliente/AddressMapPicker").then(
      (mod) => mod.AddressMapPicker
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-36 items-center justify-center rounded-xl border border-slate-200 bg-appbg text-xs text-secondary sm:h-48">
        Cargando mapa...
      </div>
    ),
  }
);

interface OnboardingWizardProps {
  profile: UserProfile | null;
  zonesSlots: ZoneSlot[];
  refillProduct: Product | null;
  containerProduct: Product | null;
  tasaBcv: number;
  existingSubscription: Subscription | null;
}

const FREQUENCY_OPTIONS = [
  { days: 7, label: "Semanal" },
  { days: 14, label: "Quincenal" },
  { days: 30, label: "Mensual" },
] as const;

export function OnboardingWizard({
  profile,
  zonesSlots,
  refillProduct,
  containerProduct,
  tasaBcv,
  existingSubscription,
}: OnboardingWizardProps) {
  const router = useRouter();
  const defaultSlot =
    zonesSlots.find(
      (z) => z.id === (existingSubscription?.zone_slot_id ?? profile?.zone_id)
    ) ?? zonesSlots[0];

  const [step, setStep] = useState<1 | 2 | 3>(1);

  const [bottlesQty, setBottlesQty] = useState<number>(
    Math.max(2, existingSubscription?.items_json?.[0]?.qty ?? 2)
  );
  const [frequencyDays, setFrequencyDays] = useState<7 | 14 | 30>(
    existingSubscription?.frequency_days === 14 ||
      existingSubscription?.frequency_days === 30
      ? existingSubscription.frequency_days
      : 7
  );
  const [zoneSlotId, setZoneSlotId] = useState<string>(defaultSlot?.id ?? "");

  const [fullName, setFullName] = useState<string>(profile?.full_name ?? "");
  const [phone, setPhone] = useState<string>(profile?.phone ?? "");
  const [address, setAddress] = useState<string>(profile?.address ?? "");
  const [hasElevator, setHasElevator] = useState<boolean>(
    profile?.has_elevator ?? true
  );
  const [newContainersQty, setNewContainersQty] = useState<number>(0);

  const [extrasOpen, setExtrasOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);

  const [savingPlan, setSavingPlan] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const unitPriceUsd = refillProduct
    ? Number(refillProduct.base_price_usd) +
      Number(refillProduct.service_fee_shopper_usd) +
      Number(refillProduct.platform_fee_usd)
    : 2.5;

  const containerPriceUsd = Number(containerProduct?.base_price_usd ?? 8);

  const selectedSlot = useMemo(
    () => zonesSlots.find((z) => z.id === zoneSlotId) ?? zonesSlots[0],
    [zonesSlots, zoneSlotId]
  );

  const frequencyLabel =
    FREQUENCY_OPTIONS.find((f) => f.days === frequencyDays)?.label ?? "Semanal";

  const cleanAddressPreview = address.replace(/\s*\[GPS:[^\]]+\]/, "").trim();
  const missingContact = !fullName.trim() || !phone.trim();

  const totals = useMemo(
    () =>
      calculateOrderTotals({
        bottlesQty,
        newContainersQty,
        refillProduct,
        containerProduct,
      }),
    [bottlesQty, newContainersQty, refillProduct, containerProduct]
  );

  function goToStep3() {
    setError(null);
    if (!address.trim()) {
      setError("Marca o escribe tu dirección de entrega.");
      return;
    }
    setStep(3);
  }

  async function handleConfirmPlan() {
    setError(null);

    if (!zoneSlotId) {
      setError("Selecciona un día y horario de entrega.");
      return;
    }

    if (!address.trim()) {
      setStep(2);
      setError("Marca o escribe tu dirección de entrega.");
      return;
    }

    if (missingContact) {
      setContactOpen(true);
      setError("Completa tu nombre y teléfono WhatsApp.");
      return;
    }

    setSavingPlan(true);
    try {
      const res = await activateSubscriptionAction({
        fullName,
        phone,
        address,
        zoneSlotId,
        hasElevator,
        bottlesQty,
        frequencyDays,
        newContainersQty,
      });

      if (!res.ok || !res.orderId) {
        setError(res.error || "No pudimos guardar tu suscripción.");
        setSavingPlan(false);
        return;
      }

      router.push(`/cliente/pagar/${res.orderId}`);
      router.refresh();
    } catch {
      setError("Error guardando tu plan. Intenta nuevamente.");
      setSavingPlan(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col gap-3 sm:block sm:space-y-5">
      {/* Progreso */}
      <div className="shrink-0 space-y-2">
        <div className="flex items-center justify-between text-xs font-semibold text-secondary">
          <span>Configura tu plan</span>
          <span>Paso {step} de 3</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className={`h-1.5 rounded-full transition-colors ${
                step >= idx ? "bg-mint" : "bg-slate-200 dark:bg-slate-800"
              }`}
            />
          ))}
        </div>
      </div>

      {/* PASO 1: Tu entrega */}
      {step === 1 && (
        <>
          <Card className="space-y-4 rounded-2xl sm:space-y-5">
            <div>
              <h1 className="text-xl font-extrabold text-ocean">Elige tu entrega</h1>
              <p className="mt-1 text-xs text-secondary">
                Puedes pausar o cambiar tu plan cuando quieras.
              </p>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-appbg px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <Droplets className="h-5 w-5 text-mint-hover" />
                  <div>
                    <p className="text-sm font-bold text-ocean">Botellones de 20L</p>
                    <p className="price text-xs text-secondary">
                      {formatUsd(bottlesQty * unitPriceUsd)} por entrega · mín. 2
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label="Restar botellón"
                    onClick={() => setBottlesQty((q) => Math.max(2, q - 1))}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-ocean transition-colors hover:bg-slate-50"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="price w-7 text-center text-base font-extrabold text-ocean">
                    {bottlesQty}
                  </span>
                  <button
                    type="button"
                    aria-label="Sumar botellón"
                    onClick={() => setBottlesQty((q) => Math.min(30, q + 1))}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-ocean transition-colors hover:bg-slate-50"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <TransparentTariffToggle compact />
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-secondary">
                Frecuencia
              </p>
              <div className="grid grid-cols-3 gap-2">
                {FREQUENCY_OPTIONS.map((opt) => (
                  <button
                    key={opt.days}
                    type="button"
                    onClick={() => setFrequencyDays(opt.days)}
                    className={`h-10 rounded-xl border text-xs font-bold transition-colors sm:h-11 ${
                      frequencyDays === opt.days
                        ? "border-mint bg-mint-soft text-ocean"
                        : "border-slate-200 bg-white text-secondary hover:border-slate-300"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-secondary">
                Día de entrega
              </p>
              <div className="space-y-2">
                {zonesSlots.map((slot) => (
                  <button
                    key={slot.id}
                    type="button"
                    onClick={() => setZoneSlotId(slot.id)}
                    className={`flex w-full items-center justify-between rounded-xl border px-4 py-2.5 text-left transition-all sm:py-3 ${
                      zoneSlotId === slot.id
                        ? "border-mint bg-mint-soft/70 ring-2 ring-mint/30"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <p className="text-sm font-bold text-ocean">
                      {formatDayOfWeek(slot.day_of_week)} ·{" "}
                      {formatSlotRange(slot.start_time, slot.end_time)}
                    </p>
                    {zoneSlotId === slot.id && (
                      <CheckCircle2 className="h-5 w-5 shrink-0 text-mint-hover" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          </Card>

          <div className="mt-auto pt-2 sm:mt-0 sm:pt-0">
            <Button
              type="button"
              fullWidth
              size="lg"
              onClick={() => {
                setError(null);
                setStep(2);
              }}
            >
              Continuar
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </>
      )}

      {/* PASO 2: Tu ubicación */}
      {step === 2 && (
        <>
          <Card className="space-y-3 rounded-2xl sm:space-y-4">
            <div>
              <h1 className="text-xl font-extrabold text-ocean">¿Dónde entregamos?</h1>
              <p className="mt-0.5 text-xs text-secondary">
                Marca tu dirección en el mapa para que el repartidor llegue directo.
              </p>
            </div>

            <AddressMapPicker initialAddress={address} onChange={setAddress} compact />

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-600">
                {error}
              </div>
            )}
          </Card>

          <div className="mt-auto flex gap-2.5 pt-2 sm:mt-0 sm:pt-0">
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() => {
                setError(null);
                setStep(1);
              }}
            >
              <ArrowLeft className="h-4 w-4" />
              Atrás
            </Button>
            <Button type="button" fullWidth size="lg" onClick={goToStep3}>
              Continuar
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </>
      )}

      {/* PASO 3: Confirmar */}
      {step === 3 && (
        <>
          <Card className="space-y-3.5 rounded-2xl sm:space-y-4">
            <div>
              <h1 className="text-xl font-extrabold text-ocean">Confirma tu plan</h1>
              <p className="mt-1 text-xs text-secondary">
                Sin amarres: pausas o saltas cuando quieras en 1 clic.
              </p>
            </div>

            {/* Resumen compacto */}
            <div className="space-y-2.5 rounded-xl border border-slate-200 bg-appbg p-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-secondary">
                  {bottlesQty} botellones · {frequencyLabel} ·{" "}
                  {selectedSlot ? formatDayOfWeek(selectedSlot.day_of_week) : "—"}
                </span>
                <span className="price font-semibold text-ocean">
                  {formatUsd(bottlesQty * unitPriceUsd)}
                </span>
              </div>

              {cleanAddressPreview && (
                <p className="line-clamp-1 text-secondary">
                  Entrega en:{" "}
                  <strong className="font-semibold text-ocean">{cleanAddressPreview}</strong>
                </p>
              )}

              {newContainersQty > 0 && (
                <div className="flex items-center justify-between gap-2 text-secondary">
                  <span>{newContainersQty} × Envase nuevo 20L</span>
                  <span className="price font-semibold text-ocean">
                    {formatUsd(newContainersQty * containerPriceUsd)}
                  </span>
                </div>
              )}

              <div className="flex items-baseline justify-between border-t border-dashed border-slate-200 pt-2.5">
                <span className="text-sm font-bold text-ocean">Total primer pedido</span>
                <div className="text-right">
                  <p className="price text-xl font-extrabold text-ocean">
                    {formatUsd(totals.total_amount_usd)}
                  </p>
                  <p className="price text-[11px] font-semibold text-secondary">
                    {formatBs(usdToBs(totals.total_amount_usd, tasaBcv))} · BCV {tasaBcv.toFixed(2)}
                  </p>
                </div>
              </div>
            </div>

            {/* Disparadores limpios a BottomSheet (cero scroll ni cortes) */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setExtrasOpen(true)}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left text-xs transition-colors hover:bg-slate-50"
              >
                <div>
                  <p className="font-semibold text-ocean">Envases nuevos o acceso</p>
                  <p className="text-[11px] text-secondary">
                    {newContainersQty > 0
                      ? `${newContainersQty} envases nuevos`
                      : "Tengo envases"}
                    {" · "}
                    {hasElevator ? "Con ascensor / PB" : "Sin ascensor"}
                  </p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-secondary" />
              </button>

              <button
                type="button"
                onClick={() => setContactOpen(true)}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left text-xs transition-colors hover:bg-slate-50"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-ocean">Quién recibe y WhatsApp</p>
                  <p className="truncate text-[11px] text-secondary">
                    {missingContact
                      ? "Falta completar nombre o WhatsApp"
                      : `${fullName} · ${phone}`}
                  </p>
                </div>
                {missingContact ? (
                  <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                    Completar
                  </span>
                ) : (
                  <ChevronRight className="h-4 w-4 shrink-0 text-secondary" />
                )}
              </button>
            </div>

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-600">
                {error}
              </div>
            )}
          </Card>

          <div className="mt-auto flex gap-2.5 pt-2 sm:mt-0 sm:pt-0">
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() => {
                setError(null);
                setStep(2);
              }}
              disabled={savingPlan}
            >
              <ArrowLeft className="h-4 w-4" />
              Atrás
            </Button>
            <Button
              type="button"
              fullWidth
              size="lg"
              disabled={savingPlan}
              onClick={handleConfirmPlan}
            >
              <CheckCircle2 className="h-4 w-4" />
              {savingPlan ? "Guardando..." : "Confirmar y pasar al pago"}
            </Button>
          </div>
        </>
      )}

      {/* BottomSheet: Envases nuevos y ascensor */}
      <BottomSheet
        open={extrasOpen}
        onClose={() => setExtrasOpen(false)}
        title="Envases nuevos y acceso"
        subtitle="Opcional para tu primer pedido"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-appbg p-3.5">
            <div>
              <p className="text-xs font-bold text-ocean">Envases nuevos 20L</p>
              <p className="price text-[11px] text-secondary">
                +{formatUsd(containerPriceUsd)} c/u en propiedad
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                aria-label="Menos envases nuevos"
                onClick={() => setNewContainersQty((q) => Math.max(0, q - 1))}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-ocean"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="price w-6 text-center text-sm font-extrabold text-ocean">
                {newContainersQty}
              </span>
              <button
                type="button"
                aria-label="Más envases nuevos"
                onClick={() => setNewContainersQty((q) => Math.min(20, q + 1))}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-ocean"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-secondary">
              ¿Hay ascensor operativo?
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setHasElevator(true)}
                className={`h-10 rounded-xl border text-xs font-bold transition-colors ${
                  hasElevator
                    ? "border-mint bg-mint-soft text-ocean"
                    : "border-slate-200 bg-appbg text-secondary"
                }`}
              >
                Sí / Planta baja
              </button>
              <button
                type="button"
                onClick={() => setHasElevator(false)}
                className={`h-10 rounded-xl border text-xs font-bold transition-colors ${
                  !hasElevator
                    ? "border-mint bg-mint-soft text-ocean"
                    : "border-slate-200 bg-appbg text-secondary"
                }`}
              >
                Sin ascensor
              </button>
            </div>
          </div>

          <Button type="button" fullWidth size="lg" onClick={() => setExtrasOpen(false)}>
            Listo
          </Button>
        </div>
      </BottomSheet>

      {/* BottomSheet: Contacto */}
      <BottomSheet
        open={contactOpen}
        onClose={() => setContactOpen(false)}
        title="Quién recibe el pedido"
      >
        <div className="space-y-3.5">
          <Input
            label="Nombre y apellido"
            name="fullName"
            placeholder="Ej. María Rodríguez"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />
          <Input
            label="WhatsApp"
            name="phone"
            type="tel"
            placeholder="0424-1234567"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
          />
          <Button
            type="button"
            fullWidth
            size="lg"
            onClick={() => {
              setError(null);
              setContactOpen(false);
            }}
          >
            Guardar
          </Button>
        </div>
      </BottomSheet>
    </div>
  );
}
