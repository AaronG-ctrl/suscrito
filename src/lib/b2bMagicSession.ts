import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import type { B2BClient } from "@/types/business";

export const B2B_MAGIC_COOKIE_NAME = "suscrito_b2b_client";
export const B2B_MAGIC_COOKIE_MAX_AGE = 60 * 60 * 24 * 90; // 90 days

export interface B2BMagicSessionPayload {
  clientId: string;
  supplierId: string;
  tokenHash: string;
  exp: number;
}

function getSigningSecret(): string {
  const secret =
    process.env.B2B_MAGIC_LINK_SECRET ||
    process.env.CRON_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!secret) {
    throw new Error("Missing signing secret for B2B magic links.");
  }
  return secret;
}

export function hashMagicToken(accessToken: string): string {
  return createHmac("sha256", getSigningSecret())
    .update(accessToken)
    .digest("hex")
    .slice(0, 24);
}

function signPayload(encodedPayload: string): string {
  return createHmac("sha256", getSigningSecret())
    .update(encodedPayload)
    .digest("base64url");
}

export function createB2BMagicCookieValue(params: {
  clientId: string;
  supplierId: string;
  accessToken: string;
}): string {
  const payload: B2BMagicSessionPayload = {
    clientId: params.clientId,
    supplierId: params.supplierId,
    tokenHash: hashMagicToken(params.accessToken),
    exp: Date.now() + B2B_MAGIC_COOKIE_MAX_AGE * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = signPayload(encoded);
  return `${encoded}.${sig}`;
}

export function verifyB2BMagicCookieValue(
  raw: string | null | undefined
): B2BMagicSessionPayload | null {
  if (!raw || typeof raw !== "string") return null;
  const parts = raw.split(".");
  if (parts.length !== 2) return null;

  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = signPayload(encoded);
  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    sigBuf.length !== expectedBuf.length ||
    !timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as Partial<B2BMagicSessionPayload>;
    if (
      !parsed.clientId ||
      !parsed.supplierId ||
      !parsed.tokenHash ||
      !parsed.exp ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return parsed as B2BMagicSessionPayload;
  } catch {
    return null;
  }
}

/**
 * Reads and verifies the HttpOnly magic-link cookie against the database row,
 * ensuring revoked/regenerated tokens are immediately rejected.
 */
export async function getVerifiedB2BMagicClient(
  supplierId?: string | null
): Promise<B2BClient | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(B2B_MAGIC_COOKIE_NAME)?.value;
  const session = verifyB2BMagicCookieValue(raw);
  if (!session) return null;
  if (supplierId && session.supplierId !== supplierId) return null;

  const admin = createAdminClient();
  const { data: client } = await admin
    .from("b2b_clients")
    .select("*")
    .eq("id", session.clientId)
    .eq("supplier_id", session.supplierId)
    .eq("active", true)
    .maybeSingle<B2BClient>();

  if (!client || !client.access_token) return null;
  if (hashMagicToken(client.access_token) !== session.tokenHash) {
    return null;
  }

  return client;
}
