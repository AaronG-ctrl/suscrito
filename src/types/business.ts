import type { BadgeVariant } from "@/components/ui/Badge";
import type { PaymentProofPrecheckResult } from "@/types/domain";

export type B2BBusinessType =
  | "general"
  | "pizzeria"
  | "sushi_asiatica"
  | "hamburgueseria_fastfood"
  | "panaderia_pasteleria"
  | "restaurante_criollo"
  | "saludable_poke"
  | "charcuteria_abasto";

export const B2B_BUSINESS_TYPE_OPTIONS: ReadonlyArray<{
  value: B2BBusinessType;
  label: string;
  shortLabel: string;
}> = [
  { value: "general", label: "General / Mixto (ver todo)", shortLabel: "General" },
  { value: "pizzeria", label: "Pizzería / Trattoria", shortLabel: "Pizzería" },
  { value: "sushi_asiatica", label: "Sushi / Comida asiática", shortLabel: "Sushi / Asiática" },
  {
    value: "hamburgueseria_fastfood",
    label: "Hamburguesería / Comida rápida",
    shortLabel: "Hamburguesería",
  },
  {
    value: "panaderia_pasteleria",
    label: "Panadería / Pastelería / Café",
    shortLabel: "Panadería / Café",
  },
  {
    value: "restaurante_criollo",
    label: "Restaurante / Pollería / Criolla",
    shortLabel: "Restaurante",
  },
  {
    value: "saludable_poke",
    label: "Ensaladas / Poke / Café Deli",
    shortLabel: "Poke / Deli",
  },
  {
    value: "charcuteria_abasto",
    label: "Charcutería / Bodegón / Carnicería",
    shortLabel: "Charcutería",
  },
];

export const B2B_BUSINESS_TYPE_LABELS: Record<B2BBusinessType, string> = {
  general: "General / Mixto (ver todo)",
  pizzeria: "Pizzería / Trattoria",
  sushi_asiatica: "Sushi / Comida asiática",
  hamburgueseria_fastfood: "Hamburguesería / Comida rápida",
  panaderia_pasteleria: "Panadería / Pastelería / Café",
  restaurante_criollo: "Restaurante / Pollería / Criolla",
  saludable_poke: "Ensaladas / Poke / Café Deli",
  charcuteria_abasto: "Charcutería / Bodegón / Carnicería",
};

export const B2B_BUSINESS_TYPE_SHORT_LABELS: Record<B2BBusinessType, string> = {
  general: "General",
  pizzeria: "Pizzería",
  sushi_asiatica: "Sushi / Asiática",
  hamburgueseria_fastfood: "Hamburguesería",
  panaderia_pasteleria: "Panadería / Café",
  restaurante_criollo: "Restaurante",
  saludable_poke: "Poke / Deli",
  charcuteria_abasto: "Charcutería",
};

const VALID_BUSINESS_TYPES = new Set<B2BBusinessType>(
  B2B_BUSINESS_TYPE_OPTIONS.map((o) => o.value)
);

export function normalizeB2BBusinessType(
  raw: string | null | undefined
): B2BBusinessType {
  const clean = String(raw ?? "").trim() as B2BBusinessType;
  return VALID_BUSINESS_TYPES.has(clean) ? clean : "general";
}

export function sanitizeHiddenBusinessTypes(
  raw: readonly string[] | null | undefined
): B2BBusinessType[] {
  const set = new Set<B2BBusinessType>();
  for (const item of raw ?? []) {
    const normalized = normalizeB2BBusinessType(item);
    if (normalized !== "general") {
      set.add(normalized);
    }
  }
  return Array.from(set);
}

export function isProductVisibleForBusinessType(
  product: Pick<B2BProduct, "hidden_for_types">,
  businessType: B2BBusinessType | null | undefined
): boolean {
  const normalized = normalizeB2BBusinessType(businessType);
  if (normalized === "general") return true;
  return !(product.hidden_for_types ?? []).includes(normalized);
}

export type B2BMemberRole = "owner" | "manager" | "driver";

export function formatB2BOrderNumber(
  orderNumber: number | null | undefined
): string {
  const num = Number(orderNumber);
  if (!Number.isFinite(num) || num <= 0) return "";
  return `#${String(Math.trunc(num)).padStart(3, "0")}`;
}

export type B2BDeliveryStatus =
  | "POR_COTIZAR"
  | "COTIZADO"
  | "RECIBIDO"
  | "PREPARANDO"
  | "EN_RUTA"
  | "ENTREGADO"
  | "CANCELADO";

export type B2BPaymentStatus =
  | "POR_COBRAR"
  | "ABONADO"
  | "PAGADO"
  | "ANULADO";

export type B2BRateType =
  | "USD"
  | "EUR"
  | "USDT"
  | "AVG_USD_USDT"
  | "AVG_EUR_USDT"
  | "AVG_USD_EUR"
  | "CUSTOM";

export type B2BPaymentModality =
  | "INMEDIATO"
  | "CONTRA_ENTREGA"
  | "CREDITO";

export type B2BDocumentType = "NOTA_ENTREGA" | "FACTURA_FISCAL";

export type B2BPaymentMethod =
  | "PAGO_MOVIL"
  | "TRANSFERENCIA"
  | "ZELLE"
  | "BINANCE"
  | "EFECTIVO_USD"
  | "EFECTIVO_BS"
  | "OTRO";

export type B2BClientPaymentStatus = "EN_REVISION" | "VERIFICADO" | "RECHAZADO";

export type B2BWholesalerPurchaseStatus = "POR_PAGAR" | "ABONADO" | "PAGADO";

export type B2BExpenseCategory =
  | "TRANSPORTE"
  | "EMPAQUE"
  | "MERMA_CAMBIO"
  | "COMISION"
  | "OTRO";

export interface B2BSupplier {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  contact_name: string | null;
  whatsapp_primary: string | null;
  whatsapp_secondary: string | null;
  city: string;
  schedule_text: string | null;
  default_iva_pct: number;
  pago_movil_bank?: string | null;
  pago_movil_phone?: string | null;
  pago_movil_document?: string | null;
  pago_movil_qr_url?: string | null;
  active: boolean;
  created_at: string;
}

export interface B2BSupplierMember {
  id: string;
  supplier_id: string;
  user_id: string;
  member_role: B2BMemberRole;
  created_at: string;
}

export interface B2BWholesaler {
  id: string;
  supplier_id: string;
  name: string;
  phone: string | null;
  location: string | null;
  notes: string | null;
  access_token?: string | null;
  active: boolean;
  created_at: string;
}

export interface B2BProduct {
  id: string;
  supplier_id: string;
  sku: string | null;
  name: string;
  category: string;
  presentation: string;
  description: string | null;
  image_url: string | null;
  sale_price_usd: number;
  sort_order: number;
  in_stock: boolean;
  active: boolean;
  hidden_for_types: B2BBusinessType[];
  created_at: string;
  updated_at: string;
}

export type B2BPublicProduct = Omit<B2BProduct, "sale_price_usd">;

export interface B2BProductCost {
  product_id: string;
  supplier_id: string;
  cost_price_usd: number;
  default_wholesaler_id: string | null;
  notes: string | null;
  updated_at: string;
}

export interface B2BClient {
  id: string;
  supplier_id: string;
  user_id: string | null;
  business_name: string;
  contact_name: string | null;
  phone: string | null;
  rif: string | null;
  address: string | null;
  zone: string | null;
  default_requires_iva: boolean;
  credit_limit_usd: number | null;
  payment_terms_days: number;
  business_type: B2BBusinessType;
  preferred_rate_type: B2BRateType;
  custom_rate_bs: number | null;
  notes: string | null;
  access_token?: string | null;
  active: boolean;
  created_at: string;
}

export interface B2BOrder {
  id: string;
  order_number: number;
  supplier_id: string;
  client_id: string;
  created_by_user_id: string | null;
  delivery_status: B2BDeliveryStatus;
  payment_status: B2BPaymentStatus;
  payment_modality: B2BPaymentModality;
  document_type: B2BDocumentType;
  includes_iva: boolean;
  iva_pct: number;
  subtotal_usd: number;
  iva_amount_usd: number;
  total_usd: number;
  paid_usd: number;
  exchange_rate_bs: number | null;
  exchange_rate_type: B2BRateType;
  exchange_rate_label: string | null;
  delivery_address: string | null;
  delivery_pin: string;
  due_date: string | null;
  credit_days?: number | null;
  scheduled_delivery_date?: string | null;
  delivered_at: string | null;
  route_id: string | null;
  notes: string | null;
  quoted_at: string | null;
  client_approved_at: string | null;
  client_rejected_at: string | null;
  quote_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface B2BOrderItem {
  id: string;
  order_id: string;
  product_id: string | null;
  product_name: string;
  presentation: string;
  qty: number;
  unit_price_usd: number;
  line_total_usd: number;
  created_at: string;
}

export interface B2BOrderItemCost {
  order_item_id: string;
  supplier_id: string;
  wholesaler_id: string | null;
  unit_cost_usd: number;
  line_cost_usd: number;
  created_at: string;
}

export interface B2BClientPayment {
  id: string;
  supplier_id: string;
  client_id: string;
  order_id: string | null;
  amount_usd: number;
  amount_bs: number | null;
  exchange_rate_bs: number | null;
  exchange_rate_type?: B2BRateType;
  exchange_rate_label?: string | null;
  payment_method: B2BPaymentMethod;
  reference: string | null;
  proof_url: string | null;
  status: B2BClientPaymentStatus;
  paid_at: string;
  recorded_by_user_id: string | null;
  notes: string | null;
  ai_precheck?: PaymentProofPrecheckResult | null;
  reviewed_by_user_id?: string | null;
  reviewed_at?: string | null;
  rejection_reason?: string | null;
  created_at: string;
}

export interface B2BWholesalerPurchase {
  id: string;
  supplier_id: string;
  wholesaler_id: string;
  order_id: string | null;
  reference_code: string | null;
  total_usd: number;
  paid_usd: number;
  status: B2BWholesalerPurchaseStatus;
  receipt_url: string | null;
  purchased_at: string;
  due_date: string | null;
  notes: string | null;
  created_at: string;
}

export interface B2BWholesalerPayment {
  id: string;
  supplier_id: string;
  wholesaler_id: string;
  purchase_id: string | null;
  amount_usd: number;
  amount_bs: number | null;
  exchange_rate_bs: number | null;
  exchange_rate_type?: B2BRateType;
  exchange_rate_label?: string | null;
  payment_method: B2BPaymentMethod;
  reference: string | null;
  proof_url: string | null;
  paid_at: string;
  recorded_by_user_id: string | null;
  notes: string | null;
  created_at: string;
}

export interface B2BExpense {
  id: string;
  supplier_id: string;
  category: B2BExpenseCategory;
  description: string;
  amount_usd: number;
  incurred_at: string;
  order_id: string | null;
  recorded_by_user_id: string | null;
  created_at: string;
}

export type B2BFollowupSource = "manual" | "smart_suggestion";

export interface B2BClientFollowup {
  id: string;
  supplier_id: string;
  client_id: string;
  frequency_days: number;
  next_due_date: string;
  last_contacted_at: string | null;
  suggested_products: string[];
  custom_note: string | null;
  source: B2BFollowupSource;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export const B2B_DELIVERY_STATUS_META: Record<
  B2BDeliveryStatus,
  { label: string; variant: BadgeVariant }
> = {
  POR_COTIZAR: { label: "Por cotizar", variant: "warning" },
  COTIZADO: { label: "Presupuesto listo", variant: "ai" },
  RECIBIDO: { label: "Recibido", variant: "neutral" },
  PREPARANDO: { label: "Preparando", variant: "info" },
  EN_RUTA: { label: "En ruta", variant: "ai" },
  ENTREGADO: { label: "Entregado", variant: "success" },
  CANCELADO: { label: "Cancelado", variant: "danger" },
};

export function isB2BOrderBillable(
  order: Pick<B2BOrder, "delivery_status" | "payment_status">
): boolean {
  return (
    order.delivery_status !== "POR_COTIZAR" &&
    order.delivery_status !== "COTIZADO" &&
    order.delivery_status !== "CANCELADO" &&
    order.payment_status !== "ANULADO"
  );
}

export const B2B_PAYMENT_STATUS_META: Record<
  B2BPaymentStatus,
  { label: string; variant: BadgeVariant }
> = {
  POR_COBRAR: { label: "Por cobrar", variant: "warning" },
  ABONADO: { label: "Abonado parcial", variant: "info" },
  PAGADO: { label: "Pagado", variant: "success" },
  ANULADO: { label: "Anulado", variant: "danger" },
};

export const B2B_PAYMENT_MODALITY_LABELS: Record<B2BPaymentModality, string> = {
  INMEDIATO: "Pago inmediato",
  CONTRA_ENTREGA: "Contra entrega",
  CREDITO: "A crédito / Abonos",
};

export const B2B_PAYMENT_METHOD_LABELS: Record<B2BPaymentMethod, string> = {
  PAGO_MOVIL: "Pago Móvil",
  TRANSFERENCIA: "Transferencia",
  ZELLE: "Zelle",
  BINANCE: "Binance",
  EFECTIVO_USD: "Efectivo USD",
  EFECTIVO_BS: "Efectivo Bs",
  OTRO: "Otro",
};

export const B2B_EXPENSE_CATEGORY_LABELS: Record<B2BExpenseCategory, string> = {
  TRANSPORTE: "Transporte / Gasolina",
  EMPAQUE: "Empaque / Embalaje",
  MERMA_CAMBIO: "Merma o cambio",
  COMISION: "Comisión",
  OTRO: "Otro gasto",
};
