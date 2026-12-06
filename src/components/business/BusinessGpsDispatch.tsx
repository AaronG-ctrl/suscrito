"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Check, MapPin } from "lucide-react";
import {
  confirmB2BDeliveryByPinAction,
  updateB2BClientAddressAction,
  updateB2BOrderDeliveryStatusAction,
} from "@/app/business/panel/actions";
import type { PanelOrderRow } from "@/components/business/BusinessPanelClient";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { parseGpsFromAddress, stripGpsFromAddress } from "@/lib/geo";

const DriverNavigationOverlay = dynamic(
  () =>
    import("@/components/navigation/DriverNavigationOverlay").then(
      (mod) => mod.DriverNavigationOverlay
    ),
  { ssr: false }
);

const AddressMapPicker = dynamic(
  () =>
    import("@/components/cliente/AddressMapPicker").then(
      (mod) => mod.AddressMapPicker
    ),
  { ssr: false }
);

export interface B2BPinTarget {
  clientId: string;
  clientName: string;
  initialAddress: string;
  orderId?: string;
  openNavAfterSave?: boolean;
  orderForNav?: PanelOrderRow;
}

export interface B2BNavTarget {
  order: PanelOrderRow;
  coords: { lat: number; lng: number };
}

interface BusinessGpsDispatchProps {
  supplierId: string;
  pinTarget: B2BPinTarget | null;
  onClosePin: () => void;
  navTarget: B2BNavTarget | null;
  onCloseNav: () => void;
  onOpenNav: (next: B2BNavTarget) => void;
}

export function BusinessGpsDispatch({
  supplierId,
  pinTarget,
  onClosePin,
  navTarget,
  onCloseNav,
  onOpenNav,
}: BusinessGpsDispatchProps) {
  const router = useRouter();
  const [addressDraft, setAddressDraft] = useState("");
  const [savingPin, setSavingPin] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [deliveredIds, setDeliveredIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (pinTarget) {
      setAddressDraft(pinTarget.initialAddress);
      setPinError(null);
    }
  }, [pinTarget]);

  async function handleSaveAddress(e: React.FormEvent) {
    e.preventDefault();
    if (!pinTarget || savingPin) return;
    setPinError(null);

    const coords = parseGpsFromAddress(addressDraft);
    if (!addressDraft.trim() || !coords) {
      setPinError("Mueve el pin o busca una dirección en Caracas antes de guardar.");
      return;
    }

    setSavingPin(true);
    const res = await updateB2BClientAddressAction({
      supplierId,
      clientId: pinTarget.clientId,
      address: addressDraft,
      orderId: pinTarget.orderId ?? null,
    });

    if (!res.ok) {
      setSavingPin(false);
      setPinError(res.error || "No se pudo guardar la ubicación.");
      return;
    }

    if (pinTarget.openNavAfterSave && pinTarget.orderForNav) {
      const targetOrder = pinTarget.orderForNav;
      if (
        targetOrder.delivery_status === "RECIBIDO" ||
        targetOrder.delivery_status === "PREPARANDO"
      ) {
        await updateB2BOrderDeliveryStatusAction({
          supplierId,
          orderId: targetOrder.id,
          deliveryStatus: "EN_RUTA",
        });
      }
      setSavingPin(false);
      onClosePin();
      onOpenNav({
        order: { ...targetOrder, delivery_address: addressDraft },
        coords,
      });
      router.refresh();
      return;
    }

    setSavingPin(false);
    onClosePin();
    router.refresh();
  }

  return (
    <>
      {/* BottomSheet interno para fijar ubicación del comercio/pedido */}
      <BottomSheet
        open={Boolean(pinTarget)}
        onClose={onClosePin}
        title={
          pinTarget
            ? `Ubicación GPS · ${pinTarget.clientName}`
            : "Fijar ubicación GPS"
        }
        subtitle="Fija el punto exacto en Caracas para navegar dentro de Suscrito"
      >
        {pinTarget && (
          <form
            onSubmit={handleSaveAddress}
            className="max-h-[76dvh] space-y-3 overflow-y-auto pr-0.5"
          >
            <AddressMapPicker
              initialAddress={pinTarget.initialAddress}
              onChange={setAddressDraft}
              compact
            />

            {pinError && (
              <p className="text-xs font-medium text-red-600">{pinError}</p>
            )}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              disabled={savingPin}
            >
              {pinTarget.openNavAfterSave ? (
                <MapPin className="h-4 w-4" />
              ) : (
                <Check className="h-4 w-4" />
              )}
              {savingPin
                ? "Guardando..."
                : pinTarget.openNavAfterSave
                ? "Guardar pin e iniciar GPS"
                : "Guardar ubicación"}
            </Button>
          </form>
        )}
      </BottomSheet>

      {/* Navegación GPS 100% interna con cierre por PIN */}
      {navTarget && (
        <DriverNavigationOverlay
          open={Boolean(navTarget)}
          onClose={onCloseNav}
          mode="live"
          destination={{
            lat: navTarget.coords.lat,
            lng: navTarget.coords.lng,
            label:
              stripGpsFromAddress(
                navTarget.order.delivery_address || navTarget.order.client?.address
              ) || "Caracas",
            clientName: navTarget.order.client?.business_name ?? "Comercio",
            bottlesLabel: `Pedido #${navTarget.order.order_number} · ${navTarget.order.items.length} ítems`,
          }}
          isDelivered={
            navTarget.order.delivery_status === "ENTREGADO" ||
            deliveredIds.has(navTarget.order.id)
          }
          onSubmitPin={async (pin) => {
            const res = await confirmB2BDeliveryByPinAction({
              supplierId,
              orderId: navTarget.order.id,
              pin,
            });
            if (res.ok) {
              setDeliveredIds((prev) => {
                const next = new Set(prev);
                next.add(navTarget.order.id);
                return next;
              });
              router.refresh();
            }
            return res;
          }}
        />
      )}
    </>
  );
}
