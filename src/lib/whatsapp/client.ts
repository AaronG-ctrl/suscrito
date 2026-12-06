import { renderWhatsAppTemplate } from "@/lib/whatsapp/templates";
import type {
  WhatsAppPayload,
  WhatsAppSendResult,
  WhatsAppTemplateName,
} from "@/types/domain";

export function normalizeVzlaPhone(phone: string | null | undefined): string {
  if (!phone) return "";
  const digits = phone.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("58")) return digits;
  if (digits.startsWith("0")) return `58${digits.slice(1)}`;
  if (digits.length === 10) return `58${digits}`;
  return digits;
}

export function buildWaMeUrl(phone: string | null | undefined, text: string): string {
  const normalized = normalizeVzlaPhone(phone);
  const encoded = encodeURIComponent(text);
  return normalized
    ? `https://api.whatsapp.com/send?phone=${normalized}&text=${encoded}`
    : `https://api.whatsapp.com/send?text=${encoded}`;
}

export async function sendWhatsAppTemplate(params: {
  to?: string | null;
  templateName: WhatsAppTemplateName;
  variables: Array<string | number>;
}): Promise<WhatsAppSendResult> {
  const normalizedTo = normalizeVzlaPhone(params.to);
  const { messageText, parameters } = renderWhatsAppTemplate(
    params.templateName,
    params.variables
  );

  const payload: WhatsAppPayload = {
    messaging_product: "whatsapp",
    to: normalizedTo,
    type: "template",
    template: {
      name: params.templateName,
      language: { code: "es" },
      components: [
        {
          type: "body",
          parameters,
        },
      ],
    },
  };

  const waMeUrl = buildWaMeUrl(normalizedTo, messageText);
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();

  if (!token || !phoneNumberId) {
    console.log("[Suscrito][WhatsApp SIMULACIÓN]", JSON.stringify(payload, null, 2));
    return {
      ok: true,
      simulated: true,
      templateName: params.templateName,
      to: normalizedTo,
      messageText,
      waMeUrl,
      payload,
    };
  }

  try {
    const response = await fetch(
      `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      }
    );

    if (!response.ok) {
      const errBody = await response.text();
      console.error("[Suscrito][WhatsApp API Error]", response.status, errBody);
      return {
        ok: false,
        simulated: false,
        templateName: params.templateName,
        to: normalizedTo,
        messageText,
        waMeUrl,
        payload,
        error: `Meta API HTTP ${response.status}`,
      };
    }

    return {
      ok: true,
      simulated: false,
      templateName: params.templateName,
      to: normalizedTo,
      messageText,
      waMeUrl,
      payload,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Error de red Meta API";
    return {
      ok: false,
      simulated: false,
      templateName: params.templateName,
      to: normalizedTo,
      messageText,
      waMeUrl,
      payload,
      error: message,
    };
  }
}
