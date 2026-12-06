export type UserRole = "cliente" | "comprador" | "admin";

export type OrderStatus =
  | "PROGRAMADO"
  | "PENDIENTE_CONFIRMACION"
  | "PAGO_EN_REVISION"
  | "CONFIRMADO_PAGADO"
  | "EN_RUTA"
  | "ENTREGADO"
  | "AUSENTE"
  | "SALTADO";

export type SubscriptionStatus = "activa" | "pausada" | "cancelada";

export type RouteStatus = "planificada" | "comprando" | "en_ruta" | "completada";

export type ReceiptValidationStatus = "pendiente" | "aprobado" | "incidencia";

export interface ZoneSlot {
  id: string;
  zone_name: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  cutoff_time: string;
  active: boolean | null;
  created_at: string | null;
}

export interface UserProfile {
  id: string;
  role: UserRole;
  full_name: string;
  phone: string | null;
  address: string | null;
  zone_id: string | null;
  has_elevator: boolean | null;
  favorite_shopper_id: string | null;
  bottle_balance: number | null;
  is_verified_shopper: boolean | null;
  vehicle_model: string | null;
  vehicle_plate: string | null;
  avatar_url: string | null;
  created_at: string | null;
}

export interface Product {
  id: string;
  name: string;
  category: string;
  base_price_usd: number;
  service_fee_shopper_usd: number;
  platform_fee_usd: number;
  is_swap_item: boolean | null;
  active: boolean | null;
  created_at: string | null;
}

export interface SubscriptionItemJson {
  product_id?: string;
  product_name: string;
  qty: number;
  unit_price_usd?: number;
}

export interface Subscription {
  id: string;
  client_id: string;
  frequency_days: number;
  zone_slot_id: string;
  next_run_date: string;
  status: SubscriptionStatus;
  items_json: SubscriptionItemJson[];
  created_at: string | null;
}

export interface Route {
  id: string;
  shopper_id: string | null;
  zone_slot_id: string;
  scheduled_date: string;
  status: RouteStatus;
  guaranteed_min_pay_usd: number | null;
  operating_budget_assigned_usd: number | null;
  shopper_checked_in: boolean | null;
  current_lat?: number | null;
  current_lng?: number | null;
  location_updated_at?: string | null;
  created_at: string | null;
}

export interface Order {
  id: string;
  subscription_id: string | null;
  client_id: string;
  route_id: string | null;
  status: OrderStatus;
  subtotal_products_usd: number;
  shopper_fee_usd: number;
  platform_fee_usd: number;
  total_amount_usd: number;
  exchange_rate_bs: number | null;
  delivery_pin: string;
  payment_proof_url: string | null;
  no_show_photo_url: string | null;
  bottles_delivered: number | null;
  bottles_returned: number | null;
  client_rating: number | null;
  created_at: string | null;
}

export interface ReceiptValidation {
  id: string;
  order_id: string | null;
  route_id: string | null;
  receipt_image_url: string;
  ocr_extracted_json: Record<string, unknown> | null;
  expected_total_usd: number;
  actual_total_usd: number | null;
  variance_pct: number | null;
  validation_status: ReceiptValidationStatus;
  created_at: string | null;
}

export interface WalletLedgerEntry {
  id: string;
  user_id: string;
  wallet_type: string;
  amount_usd: number;
  tx_type: string;
  reference_order_id: string | null;
  description: string | null;
  created_at: string | null;
}

export interface SystemConfigRow {
  key: string;
  value: string;
  updated_at: string | null;
}
