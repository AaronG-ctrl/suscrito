import type { SupabaseClient } from "@supabase/supabase-js";
import type { UserRole } from "@/types/database";

export const LAST_ROUTE_COOKIE = "suscrito_last_route";
export const PERSISTENT_COOKIE_MAX_AGE = 60 * 60 * 24 * 400;

export const REMEMBERABLE_WORKSPACE_PATHS = new Set<string>([
  "/admin/dashboard",
  "/comprador/dashboard",
  "/comprador/billetera",
  "/cliente/dashboard",
  "/cliente/onboarding",
  "/business",
  "/business/cuenta",
  "/business/panel",
]);

export function isRememberableWorkspacePath(pathname: string): boolean {
  return REMEMBERABLE_WORKSPACE_PATHS.has(pathname);
}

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

/**
 * Validates a preferred return route (such as `redirect` query param or
 * `suscrito_last_route` cookie) against the user's role/membership and falls
 * back to `resolveAuthenticatedHomePath`.
 */
export async function resolvePreferredReturnPath(
  supabase: SupabaseClient,
  userId: string,
  role: UserRole | string | null | undefined,
  preferredPath?: string | null
): Promise<string> {
  const raw = preferredPath?.trim();
  if (raw && raw.startsWith("/") && !raw.startsWith("//")) {
    const candidate = raw.split("?")[0];
    if (isRememberableWorkspacePath(candidate)) {
      if (role === "admin") {
        return candidate;
      }
      if (candidate.startsWith("/comprador") && role === "comprador") {
        return candidate;
      }
      if (candidate.startsWith("/cliente") && role === "cliente") {
        return candidate;
      }
      if (candidate === "/business/panel") {
        const { data: supplierMember } = await supabase
          .from("b2b_supplier_members")
          .select("id")
          .eq("user_id", userId)
          .limit(1)
          .maybeSingle<{ id: string }>();
        if (supplierMember) {
          return "/business/panel";
        }
      }
      if (candidate === "/business" || candidate === "/business/cuenta") {
        const { data: supplierMember } = await supabase
          .from("b2b_supplier_members")
          .select("id")
          .eq("user_id", userId)
          .limit(1)
          .maybeSingle<{ id: string }>();
        if (!supplierMember) {
          return candidate;
        }
      }
    }
  }

  return resolveAuthenticatedHomePath(supabase, userId, role);
}

/**
 * Resolves the preferred home path for an authenticated user by reading their
 * profile role (falling back to auth metadata) and validating `savedRoute`.
 */
export async function resolveUserHomePath(
  supabase: SupabaseClient,
  user: { id: string; user_metadata?: Record<string, unknown> },
  savedRoute?: string | null
): Promise<string> {
  const { data: profile } = await supabase
    .from("users")
    .select("role")
    .eq("id", user.id)
    .maybeSingle<{ role: UserRole }>();

  const role: UserRole =
    profile?.role ??
    ((user.user_metadata?.role as UserRole | undefined) || "cliente");

  return resolvePreferredReturnPath(supabase, user.id, role, savedRoute);
}
