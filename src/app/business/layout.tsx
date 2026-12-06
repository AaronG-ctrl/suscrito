import React from "react";
import { BusinessShell } from "@/components/business/BusinessShell";
import { getRoleHomePath } from "@/lib/auth";
import { getDefaultB2BSupplier, getUserB2BContext } from "@/lib/business";

export const dynamic = "force-dynamic";

export default async function BusinessLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supplier = await getDefaultB2BSupplier();
  const context = await getUserB2BContext(supplier?.id ?? null);

  const hogarHref = context.current
    ? getRoleHomePath(context.current.profile?.role)
    : "/";

  return (
    <BusinessShell
      supplierName={supplier?.name ?? "Insumos Fasano"}
      isAuthenticated={Boolean(context.current)}
      canManageSupplier={context.canManageSupplier}
      hogarHref={hogarHref}
      userName={context.current?.profile?.full_name ?? context.current?.email ?? null}
    >
      {children}
    </BusinessShell>
  );
}
