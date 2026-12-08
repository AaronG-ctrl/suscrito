import type { Metadata } from "next";
import React from "react";
import { BusinessShell } from "@/components/business/BusinessShell";
import { getRoleHomePath } from "@/lib/auth";
import { getDefaultB2BSupplier, getUserB2BContext } from "@/lib/business";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: {
    default: "Suscrito Negocios — Tu negocio en piloto automático",
    template: "%s | Suscrito Negocios",
  },
  description:
    "Tu negocio en piloto automático. Catálogo, cotizaciones, pedidos y estado de cuenta para comercios.",
  openGraph: {
    title: "Suscrito Negocios — Tu negocio en piloto automático",
    description:
      "Tu negocio en piloto automático. Catálogo, cotizaciones, pedidos y estado de cuenta para comercios.",
    siteName: "Suscrito Negocios",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "Suscrito Negocios — Tu negocio en piloto automático",
    description:
      "Tu negocio en piloto automático. Catálogo, cotizaciones, pedidos y estado de cuenta para comercios.",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Suscrito Negocios",
  },
};

export default async function BusinessLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supplier = await getDefaultB2BSupplier();
  const context = await getUserB2BContext(supplier?.id ?? null);

  const hogarHref = context.current
    ? getRoleHomePath(context.current.profile?.role)
    : "/?welcome=1";

  return (
    <BusinessShell
      supplierName={supplier?.name ?? "Insumos Fasano"}
      isAuthenticated={Boolean(context.current)}
      isAdmin={context.isAdmin}
      hogarHref={hogarHref}
    >
      {children}
    </BusinessShell>
  );
}
