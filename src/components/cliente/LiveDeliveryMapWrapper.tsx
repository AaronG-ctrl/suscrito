"use client";

import dynamic from "next/dynamic";

const LiveDeliveryMap = dynamic(
  () =>
    import("@/components/cliente/LiveDeliveryMap").then(
      (mod) => mod.LiveDeliveryMap
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-52 items-center justify-center rounded-xl border border-white/15 bg-[#071A2F] text-xs text-white/70">
        Cargando mapa en vivo...
      </div>
    ),
  }
);

export function LiveDeliveryMapWrapper(props: {
  routeId: string;
  shopperName: string;
  initialLat: number | null;
  initialLng: number | null;
  initialUpdatedAt: string | null;
  clientLat: number | null;
  clientLng: number | null;
}) {
  return <LiveDeliveryMap {...props} />;
}
