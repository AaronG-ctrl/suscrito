export type OnboardingProfileType = "hogar" | "comercio";

export interface OnboardingInput {
  profile_type: OnboardingProfileType;
  people_count: number;
  has_own_bottles: boolean;
  has_elevator: boolean;
  preferred_slot: string;
}

export interface OnboardingExtraItem {
  product_name: string;
  qty: number;
}

export interface OnboardingRecommendation {
  recommended_qty_bottles: number;
  frequency_days: 7 | 14 | 30;
  first_order_extras: OnboardingExtraItem[];
  estimated_per_delivery_usd: number;
  welcome_message: string;
}

export interface ReceiptOcrContext {
  expected_total_usd: number;
  expected_bottles_qty: number;
  category: "agua" | "despensa" | "limpieza";
  exchange_rate_bs: number;
}

export interface ReceiptOcrExtractedItem {
  name: string;
  qty: number;
  unit_price: number;
}

export interface ReceiptOcrResult {
  is_readable: boolean;
  currency_detected: "USD" | "BS";
  extracted_items: ReceiptOcrExtractedItem[];
  actual_total_original: number;
  actual_total_usd: number;
  variance_pct: number;
  validation_status: "aprobado" | "incidencia";
  reason: string;
}

export interface PaymentProofPrecheckContext {
  expected_amount_usd: number;
  expected_amount_bs: number;
  exchange_rate_bs: number;
  payment_method: "pago_movil" | "binance";
}

export interface PaymentProofPrecheckResult {
  is_readable: boolean;
  method_detected: "pago_movil" | "binance" | "otro";
  reference_number: string;
  bank_or_platform: string;
  date_detected: string;
  currency_detected: "BS" | "USD" | "USDT";
  amount_detected_original: number;
  amount_detected_usd: number;
  variance_pct: number;
  precheck_status: "aprobado" | "incidencia";
  summary: string;
}

export type WhatsAppTemplateName =
  | "suscrito_confirmacion_t24h"
  | "suscrito_pago_aprobado"
  | "suscrito_en_camino"
  | "suscrito_entregado"
  | "suscrito_cliente_ausente";

export interface WhatsAppPayload {
  messaging_product: "whatsapp";
  to: string;
  type: "template";
  template: {
    name: WhatsAppTemplateName;
    language: { code: string };
    components: Array<{
      type: "body";
      parameters: Array<{ type: "text"; text: string }>;
    }>;
  };
}

export interface WhatsAppSendResult {
  ok: boolean;
  simulated: boolean;
  templateName: WhatsAppTemplateName;
  to: string;
  messageText: string;
  waMeUrl: string;
  payload: WhatsAppPayload;
  error?: string;
}
