import { getCurrentUserWithProfile } from "@/lib/auth";
import { getVerifiedB2BMagicClient } from "@/lib/b2bMagicSession";
import {
  normalizeVenezuelanWhatsappDigits,
  type B2BWhatsappChannel,
} from "@/lib/b2bWhatsapp";
import { roundMoney } from "@/lib/pricing";
import { createAdminClient } from "@/lib/supabase/admin";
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
  isMagicSession: boolean;
  memberRecord: B2BSupplierMember | null;
  clientProfile: B2BClient | null;
}

/**
 * Resolves the signed-in user's B2B role (supplier manager/admin vs business client),
 * falling back to a verified HttpOnly magic-link cookie when not signed in via Supabase Auth.
 */
export async function getUserB2BContext(
  supplierId?: string | null
): Promise<UserB2BContext> {
  const current = await getCurrentUserWithProfile();
  if (!current) {
    const magicClient = await getVerifiedB2BMagicClient(supplierId);
    return {
      current: null,
      isAdmin: false,
      isSupplierMember: false,
      canManageSupplier: false,
      isMagicSession: Boolean(magicClient),
      memberRecord: null,
      clientProfile: magicClient,
    };
  }

  const isAdmin = current.profile?.role === "admin";
  if (!supplierId) {
    return {
      current,
      isAdmin,
      isSupplierMember: false,
      canManageSupplier: isAdmin,
      isMagicSession: false,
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
    isMagicSession: false,
    memberRecord: memberRecord ?? null,
    clientProfile: clientProfile ?? null,
  };
}

/**
 * Resolves the supplier's active WhatsApp channels matched with owner names.
 */
export async function getSupplierWhatsappChannels(
  supplier: Pick<
    B2BSupplier,
    "id" | "whatsapp_primary" | "whatsapp_secondary"
  > | null
): Promise<B2BWhatsappChannel[]> {
  if (!supplier) return [];

  const rawPhones = [
    supplier.whatsapp_primary,
    supplier.whatsapp_secondary,
  ].filter((p): p is string => Boolean(p && p.trim()));

  if (rawPhones.length === 0) return [];

  const ownerNameByDigits = new Map<string, string>();
  const admin = createAdminClient();
  const { data: ownerMembers } = await admin
    .from("b2b_supplier_members")
    .select("user_id")
    .eq("supplier_id", supplier.id)
    .eq("member_role", "owner");

  const ownerUserIds = (ownerMembers ?? []).map(
    (m: { user_id: string }) => m.user_id
  );
  if (ownerUserIds.length > 0) {
    const { data: ownerProfiles } = await admin
      .from("users")
      .select("full_name, phone")
      .in("id", ownerUserIds);

    for (const p of (ownerProfiles ?? []) as Array<{
      full_name: string | null;
      phone: string | null;
    }>) {
      if (!p.phone || !p.full_name) continue;
      const norm = normalizeVenezuelanWhatsappDigits(p.phone);
      if (norm) ownerNameByDigits.set(norm, p.full_name.trim());
    }
  }

  const seenDigits = new Set<string>();
  const channels: B2BWhatsappChannel[] = [];
  for (const phone of rawPhones) {
    const norm = normalizeVenezuelanWhatsappDigits(phone);
    if (!norm || seenDigits.has(norm)) continue;
    seenDigits.add(norm);
    const matchedName = ownerNameByDigits.get(norm);
    channels.push({
      label: matchedName || `WhatsApp ${channels.length + 1}`,
      phone: phone.trim(),
    });
  }

  return channels;
}
