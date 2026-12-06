export interface B2BWhatsappChannel {
  label: string;
  phone: string;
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
