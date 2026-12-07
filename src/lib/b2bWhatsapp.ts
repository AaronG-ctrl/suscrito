import { formatBs, formatUsd, roundMoney, usdToBs } from "@/lib/pricing";
import { formatB2BOrderNumber } from "@/types/business";

export interface B2BWhatsappChannel {
  label: string;
  phone: string;
}

export const DEFAULT_PUBLIC_APP_ORIGIN = "https://suscrito-omega.vercel.app";

/**
 * Resolves the best URL for a B2B client to access either the catalog (`/business`)
 * or their account (`/business/cuenta`). When the client is not registered (`!user_id`)
 * and has a magic `access_token`, returns their direct magic access link instead.
 */
export function resolveClientBusinessUrl(params: {
  origin?: string | null;
  client?: { user_id?: string | null; access_token?: string | null } | null;
  to?: "catalog" | "cuenta";
}): string {
  const origin = (params.origin?.trim() || DEFAULT_PUBLIC_APP_ORIGIN).replace(
    /\/+$/,
    ""
  );
  const target = params.to === "cuenta" ? "cuenta" : "catalog";
  const client = params.client;

  if (client && !client.user_id && client.access_token) {
    const base = `${origin}/business/acceso/${client.access_token}`;
    return target === "cuenta" ? `${base}?to=cuenta` : base;
  }

  return target === "cuenta"
    ? `${origin}/business/cuenta`
    : `${origin}/business`;
}

/**
 * Normalizes a Venezuelan phone number to international digits (e.g. "584121234567").
 */
export function normalizeVenezuelanWhatsappDigits(phone: string): string | null {
  const digits = phone.replace(/[^0-9]/g, "");
  if (!digits) return null;
  return digits.startsWith("58") ? digits : `58${digits.replace(/^0/, "")}`;
}

/**
 * Builds a wa.me link for a Venezuelan WhatsApp number with an optional prefilled message.
 */
export function buildB2BWhatsappUrl(
  phone: string,
  message?: string
): string | null {
  const digits = normalizeVenezuelanWhatsappDigits(phone);
  if (!digits) return null;
  if (!message) return `https://wa.me/${digits}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

/**
 * Builds the WhatsApp message sent by the supplier when a quote is ready for client approval.
 */
export function buildB2BQuoteWhatsappText(params: {
  supplierName: string;
  businessName: string;
  orderNumber: number;
  items: Array<{
    productName: string;
    presentation: string;
    qty: number;
    unitPriceUsd: number;
    lineTotalUsd: number;
  }>;
  includesIva: boolean;
  ivaPct: number;
  subtotalUsd: number;
  ivaAmountUsd: number;
  totalUsd: number;
  exchangeRateBs?: number | null;
  quoteNotes?: string | null;
  accountUrl?: string;
}): string {
  const {
    supplierName,
    businessName,
    orderNumber,
    items,
    includesIva,
    ivaPct,
    subtotalUsd,
    ivaAmountUsd,
    totalUsd,
    exchangeRateBs,
    quoteNotes,
    accountUrl = "https://suscrito-omega.vercel.app/business/cuenta",
  } = params;

  const lines = items.map(
    (item) =>
      `• ${item.qty} × ${item.productName} (${item.presentation}) · ${formatUsd(
        item.unitPriceUsd
      )} c/u = ${formatUsd(item.lineTotalUsd)}`
  );

  const rate = Number(exchangeRateBs || 0);
  const totalBsSuffix =
    rate > 0 ? ` (${formatBs(usdToBs(roundMoney(totalUsd), rate))})` : "";

  return [
    `Hola ${businessName}, te saluda ${supplierName}.`,
    `Ya confirmamos los precios de tu Presupuesto ${formatB2BOrderNumber(orderNumber)}:`,
    ...lines,
    "",
    ...(includesIva
      ? [
          `Base imponible: ${formatUsd(subtotalUsd)}`,
          `IVA (${ivaPct.toFixed(0)}%): ${formatUsd(ivaAmountUsd)}`,
        ]
      : []),
    `Total: ${formatUsd(totalUsd)}${totalBsSuffix}`,
    ...(quoteNotes?.trim() ? [`Nota: ${quoteNotes.trim()}`] : []),
    "",
    `Revísalo y aprueba o rechaza aquí: ${accountUrl}`,
  ].join("\n");
}
