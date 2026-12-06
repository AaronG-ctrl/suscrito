import type { SupabaseClient } from "@supabase/supabase-js";
import type { UserRole } from "@/types/database";

export function getRoleHomePath(
  role: UserRole | string | null | undefined
): string {
  switch (role) {
    case "admin":
      return "/admin/dashboard";
    case "comprador":
      return "/comprador/dashboard";
    case "cliente":
    default:
      return "/cliente/dashboard";
  }
}

/**
 * Resolves the best landing route for an authenticated user, checking
 * whether they belong to Suscrito Business (supplier panel or B2B client)
 * before falling back to Suscrito Hogar.
 */
export async function resolveAuthenticatedHomePath(
  supabase: SupabaseClient,
  userId: string,
  role: UserRole | string | null | undefined
): Promise<string> {
  if (role === "admin" || role === "comprador") {
    return getRoleHomePath(role);
  }

  const [{ data: supplierMember }, { data: businessClient }] = await Promise.all([
    supabase
      .from("b2b_supplier_members")
      .select("id")
      .eq("user_id", userId)
      .limit(1)
      .maybeSingle<{ id: string }>(),
    supabase
      .from("b2b_clients")
      .select("id")
      .eq("user_id", userId)
      .limit(1)
      .maybeSingle<{ id: string }>(),
  ]);

  if (supplierMember) return "/business/panel";
  if (businessClient) return "/business";
  return "/cliente/dashboard";
}
