import { getCurrentUserWithProfile } from "@/lib/auth";
import { roundMoney } from "@/lib/pricing";
import { createClient } from "@/lib/supabase/server";
import type {
  B2BClient,
  B2BSupplier,
  B2BSupplierMember,
} from "@/types/business";
import type { UserProfile } from "@/types/database";

export const DEFAULT_B2B_SUPPLIER_SLUG = "insumos-fasano";

/**
 * Calculates subtotal, optional IVA amount, and grand total for a B2B order.
 */
export function calculateB2BOrderTotals(params: {
  subtotalUsd: number;
  includesIva: boolean;
  ivaPct?: number;
}) {
  const subtotal_usd = Math.max(0, roundMoney(params.subtotalUsd));
  const ivaPct = params.ivaPct ?? 16;
  const iva_amount_usd = params.includesIva
    ? roundMoney(subtotal_usd * (ivaPct / 100))
    : 0;
  const total_usd = roundMoney(subtotal_usd + iva_amount_usd);

  return {
    subtotal_usd,
    iva_amount_usd,
    total_usd,
  };
}

/**
 * Returns remaining unpaid balance in USD for a B2B order.
 */
export function calculateB2BOrderBalanceUsd(
  totalUsd: number,
  paidUsd: number
): number {
  return Math.max(0, roundMoney(Number(totalUsd || 0) - Number(paidUsd || 0)));
}

/**
 * Loads the primary active B2B supplier (defaults to Insumos Fasano).
 */
export async function getDefaultB2BSupplier(): Promise<B2BSupplier | null> {
  const supabase = await createClient();

  const { data: primary } = await supabase
    .from("b2b_suppliers")
    .select("*")
    .eq("slug", DEFAULT_B2B_SUPPLIER_SLUG)
    .eq("active", true)
    .maybeSingle<B2BSupplier>();

  if (primary) return primary;

  const { data: fallback } = await supabase
    .from("b2b_suppliers")
    .select("*")
    .eq("active", true)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle<B2BSupplier>();

  return fallback ?? null;
}

export interface UserB2BContext {
  current: {
    userId: string;
    email: string | null;
    profile: UserProfile | null;
  } | null;
  isAdmin: boolean;
  isSupplierMember: boolean;
  canManageSupplier: boolean;
  memberRecord: B2BSupplierMember | null;
  clientProfile: B2BClient | null;
}

/**
 * Resolves the signed-in user's B2B role (supplier manager/admin vs business client).
 */
export async function getUserB2BContext(
  supplierId?: string | null
): Promise<UserB2BContext> {
  const current = await getCurrentUserWithProfile();
  if (!current) {
    return {
      current: null,
      isAdmin: false,
      isSupplierMember: false,
      canManageSupplier: false,
      memberRecord: null,
      clientProfile: null,
    };
  }

  const isAdmin = current.profile?.role === "admin";
  if (!supplierId) {
    return {
      current,
      isAdmin,
      isSupplierMember: false,
      canManageSupplier: isAdmin,
      memberRecord: null,
      clientProfile: null,
    };
  }

  const supabase = await createClient();

  const [{ data: memberRecord }, { data: clientProfile }] = await Promise.all([
    supabase
      .from("b2b_supplier_members")
      .select("*")
      .eq("supplier_id", supplierId)
      .eq("user_id", current.userId)
      .maybeSingle<B2BSupplierMember>(),
    supabase
      .from("b2b_clients")
      .select("*")
      .eq("supplier_id", supplierId)
      .eq("user_id", current.userId)
      .maybeSingle<B2BClient>(),
  ]);

  const isSupplierMember = Boolean(memberRecord);
  return {
    current,
    isAdmin,
    isSupplierMember,
    canManageSupplier: isAdmin || isSupplierMember,
    memberRecord: memberRecord ?? null,
    clientProfile: clientProfile ?? null,
  };
}
