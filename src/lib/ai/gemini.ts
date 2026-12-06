import "server-only";
import { GoogleGenerativeAI } from "@google/generative-ai";
import {
  PAYMENT_PROOF_PRECHECK_PROMPT,
  RECEIPT_OCR_SYSTEM_PROMPT,
} from "@/lib/ai/prompts";
import type {
  OnboardingInput,
  OnboardingRecommendation,
  PaymentProofPrecheckContext,
  PaymentProofPrecheckResult,
  ReceiptOcrContext,
  ReceiptOcrResult,
} from "@/types/domain";

const DEFAULT_GEMINI_MODEL = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash";

function roundTwo(val: number): number {
  return Math.round(val * 100) / 100;
}

/**
 * Deterministic, instant ($0 API cost) plan calculation for 20L water subscriptions.
 * Kept behind this interface so future pantry/grocery bundles can optionally plug in LLM planning.
 */
export async function generateOnboardingPlan(input: OnboardingInput): Promise<{
  recommendation: OnboardingRecommendation;
  source: "deterministic";
}> {
  const ratePerPerson = input.profile_type === "comercio" ? 1.5 : 1;
  const rawQty = Math.ceil(Math.max(1, input.people_count) * ratePerPerson);
  const recommended_qty_bottles = Math.max(2, rawQty);
  const frequency_days: 7 | 14 | 30 = 7;

  const first_order_extras = input.has_own_bottles
    ? []
    : [
        {
          product_name: "Envase Nuevo 20L (Depósito / Compra)",
          qty: recommended_qty_bottles,
        },
      ];

  const estimated_per_delivery_usd = roundTwo(recommended_qty_bottles * 2.5);
  const spaceLabel = input.profile_type === "comercio" ? "comercio" : "hogar";
  const peopleWord = input.people_count === 1 ? "persona" : "personas";

  const welcome_message = `Para tu ${spaceLabel} de ${input.people_count} ${peopleWord} te sugerimos ${recommended_qty_bottles} botellones cada ${frequency_days} días. Sin amarres: confirmas antes de pagar y pausas en 1 clic.`;

  return {
    recommendation: {
      recommended_qty_bottles,
      frequency_days,
      first_order_extras,
      estimated_per_delivery_usd,
      welcome_message,
    },
    source: "deterministic",
  };
}

function normalizeReceiptOcrResult(
  raw: Partial<ReceiptOcrResult>,
  context: ReceiptOcrContext
): ReceiptOcrResult {
  const is_readable = Boolean(raw.is_readable);
  const currency_detected: "USD" | "BS" =
    raw.currency_detected === "BS" ? "BS" : "USD";

  const extracted_items = Array.isArray(raw.extracted_items)
    ? raw.extracted_items.map((item) => ({
        name: typeof item?.name === "string" ? item.name : "Ítem",
        qty: Math.max(0, Math.round(Number(item?.qty) || 0)),
        unit_price: roundTwo(Number(item?.unit_price) || 0),
      }))
    : [];

  const actual_total_original = roundTwo(Number(raw.actual_total_original) || 0);
  let actual_total_usd = roundTwo(Number(raw.actual_total_usd) || 0);

  if (
    actual_total_usd === 0 &&
    actual_total_original > 0 &&
    currency_detected === "BS" &&
    context.exchange_rate_bs > 0
  ) {
    actual_total_usd = roundTwo(actual_total_original / context.exchange_rate_bs);
  }

  let variance_pct = roundTwo(Number(raw.variance_pct));
  if (!Number.isFinite(variance_pct)) {
    variance_pct =
      context.expected_total_usd > 0
        ? roundTwo(
            ((actual_total_usd - context.expected_total_usd) /
              context.expected_total_usd) *
              100
          )
        : 0;
  }

  let validation_status: "aprobado" | "incidencia" =
    raw.validation_status === "aprobado" ? "aprobado" : "incidencia";
  let reason =
    typeof raw.reason === "string" && raw.reason.trim().length > 0
      ? raw.reason.trim()
      : "Validación procesada.";

  if (!is_readable) {
    validation_status = "incidencia";
    if (!reason) reason = "La fotografía no es legible o no corresponde a una factura válida.";
  } else if (context.category === "agua" && Math.abs(variance_pct) > 2) {
    validation_status = "incidencia";
    reason = `Variación de ${variance_pct}% supera el margen ±2% permitido para agua.`;
  } else if (
    (context.category === "despensa" || context.category === "limpieza") &&
    Math.abs(variance_pct) > 10
  ) {
    validation_status = "incidencia";
    reason = `Variación de ${variance_pct}% supera el margen ±10% permitido.`;
  }

  return {
    is_readable,
    currency_detected,
    extracted_items,
    actual_total_original,
    actual_total_usd,
    variance_pct,
    validation_status,
    reason,
  };
}

export async function validateReceiptImage(params: {
  imageBase64: string;
  mimeType: string;
  context: ReceiptOcrContext;
}): Promise<ReceiptOcrResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const cleanBase64 = params.imageBase64.replace(/^data:[^;]+;base64,/, "");

  if (!apiKey || !cleanBase64) {
    return {
      is_readable: false,
      currency_detected: "USD",
      extracted_items: [],
      actual_total_original: 0,
      actual_total_usd: 0,
      variance_pct: 0,
      validation_status: "incidencia",
      reason: "Falta configuración de clave o imagen de factura vacía.",
    };
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({
      model: DEFAULT_GEMINI_MODEL,
      systemInstruction: RECEIPT_OCR_SYSTEM_PROMPT,
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.1,
      },
    });

    const result = await model.generateContent([
      JSON.stringify(params.context),
      {
        inlineData: {
          data: cleanBase64,
          mimeType: params.mimeType || "image/jpeg",
        },
      },
    ]);

    const text = result.response.text();
    const parsed = JSON.parse(text) as Partial<ReceiptOcrResult>;
    return normalizeReceiptOcrResult(parsed, params.context);
  } catch (error) {
    console.error("[Suscrito][Receipt OCR Error]", error);
    return {
      is_readable: false,
      currency_detected: "USD",
      extracted_items: [],
      actual_total_original: 0,
      actual_total_usd: 0,
      variance_pct: 0,
      validation_status: "incidencia",
      reason:
        "No pudimos leer la fotografía automáticamente. Toma una foto más nítida o solicita revisión administrativa.",
    };
  }
}

function normalizePrecheckResult(
  raw: Partial<PaymentProofPrecheckResult>,
  context: PaymentProofPrecheckContext
): PaymentProofPrecheckResult {
  const is_readable = Boolean(raw.is_readable);
  const method_detected: "pago_movil" | "binance" | "otro" =
    raw.method_detected === "pago_movil" || raw.method_detected === "binance"
      ? raw.method_detected
      : "otro";

  const currency_detected: "BS" | "USD" | "USDT" =
    raw.currency_detected === "BS" ||
    raw.currency_detected === "USD" ||
    raw.currency_detected === "USDT"
      ? raw.currency_detected
      : method_detected === "pago_movil"
      ? "BS"
      : "USDT";

  const amount_detected_original = roundTwo(
    Number(raw.amount_detected_original) || 0
  );
  let amount_detected_usd = roundTwo(Number(raw.amount_detected_usd) || 0);

  if (
    amount_detected_usd === 0 &&
    amount_detected_original > 0 &&
    currency_detected === "BS" &&
    context.exchange_rate_bs > 0
  ) {
    amount_detected_usd = roundTwo(
      amount_detected_original / context.exchange_rate_bs
    );
  } else if (
    amount_detected_usd === 0 &&
    amount_detected_original > 0 &&
    (currency_detected === "USD" || currency_detected === "USDT")
  ) {
    amount_detected_usd = amount_detected_original;
  }

  let variance_pct = roundTwo(Number(raw.variance_pct));
  if (!Number.isFinite(variance_pct)) {
    variance_pct =
      context.expected_amount_usd > 0
        ? roundTwo(
            ((amount_detected_usd - context.expected_amount_usd) /
              context.expected_amount_usd) *
              100
          )
        : 0;
  }

  const maxTolerance = method_detected === "binance" ? 1 : 2;
  let precheck_status: "aprobado" | "incidencia" =
    raw.precheck_status === "aprobado" ? "aprobado" : "incidencia";
  let summary =
    typeof raw.summary === "string" && raw.summary.trim().length > 0
      ? raw.summary.trim()
      : "Pre-revisión completada.";

  if (!is_readable) {
    precheck_status = "incidencia";
    summary = "La imagen no se lee con claridad para validar el monto.";
  } else if (Math.abs(variance_pct) > maxTolerance) {
    precheck_status = "incidencia";
    summary = `El monto detectado (${amount_detected_usd.toFixed(2)} USD) difiere ${variance_pct}% respecto al pedido.`;
  }

  return {
    is_readable,
    method_detected,
    reference_number:
      typeof raw.reference_number === "string" ? raw.reference_number.trim() : "",
    bank_or_platform:
      typeof raw.bank_or_platform === "string" ? raw.bank_or_platform.trim() : "",
    date_detected:
      typeof raw.date_detected === "string" ? raw.date_detected.trim() : "",
    currency_detected,
    amount_detected_original,
    amount_detected_usd,
    variance_pct,
    precheck_status,
    summary,
  };
}

export async function precheckPaymentProofImage(params: {
  imageBase64: string;
  mimeType: string;
  context: PaymentProofPrecheckContext;
}): Promise<PaymentProofPrecheckResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const cleanBase64 = params.imageBase64.replace(/^data:[^;]+;base64,/, "");

  if (!apiKey || !cleanBase64) {
    return {
      is_readable: false,
      method_detected: "otro",
      reference_number: "",
      bank_or_platform: "",
      date_detected: "",
      currency_detected: "BS",
      amount_detected_original: 0,
      amount_detected_usd: 0,
      variance_pct: 0,
      precheck_status: "incidencia",
      summary: "No se pudo ejecutar la pre-revisión automática de la imagen.",
    };
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({
      model: DEFAULT_GEMINI_MODEL,
      systemInstruction: PAYMENT_PROOF_PRECHECK_PROMPT,
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.1,
      },
    });

    const result = await model.generateContent([
      JSON.stringify(params.context),
      {
        inlineData: {
          data: cleanBase64,
          mimeType: params.mimeType || "image/jpeg",
        },
      },
    ]);

    const text = result.response.text();
    const parsed = JSON.parse(text) as Partial<PaymentProofPrecheckResult>;
    return normalizePrecheckResult(parsed, params.context);
  } catch (error) {
    console.error("[Suscrito][Payment Precheck Error]", error);
    return {
      is_readable: false,
      method_detected: "otro",
      reference_number: "",
      bank_or_platform: "",
      date_detected: "",
      currency_detected: "BS",
      amount_detected_original: 0,
      amount_detected_usd: 0,
      variance_pct: 0,
      precheck_status: "incidencia",
      summary: "Requiere verificación manual por el administrador.",
    };
  }
}
