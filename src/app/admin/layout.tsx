import React from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { getCurrentUserWithProfile, getRoleHomePath } from "@/lib/auth";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const current = await getCurrentUserWithProfile();
  if (!current) redirect("/login");

  const role = current.profile?.role ?? "cliente";
  if (role !== "admin") redirect(getRoleHomePath(role));

  return (
    <AppShell
      role="admin"
      actualRole={role}
      userName={current.profile?.full_name ?? current.email}
    >
      {children}
    </AppShell>
  );
}
