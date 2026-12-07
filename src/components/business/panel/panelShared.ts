import {
  B2B_BUSINESS_TYPE_OPTIONS,
  normalizeB2BBusinessType,
  type B2BClient,
  type B2BClientPayment,
  type B2BDeliveryStatus,
  type B2BOrder,
  type B2BOrderItem,
  type B2BProduct,
} from "@/types/business";

export const SPECIFIC_BUSINESS_TYPES = B2B_BUSINESS_TYPE_OPTIONS.filter(
  (o) => o.value !== "general"
);

export const CATEGORIES = [
  "Envases y contenedores",
  "Tinas, vasos y copas",
  "Bolsas",
  "Cubiertos, pitillos y complementos",
  "Servilletas, toallas y papel",
  "Empaque, envoltura y protección",
  "Cajas y presentación",
  "Limpieza",
] as const;

export interface PanelOrderRow extends B2BOrder {
  client: Pick<
    B2BClient,
    | "id"
    | "business_name"
    | "phone"
    | "address"
    | "preferred_rate_type"
    | "custom_rate_bs"
    | "payment_terms_days"
    | "user_id"
    | "access_token"
  > | null;
  items: B2BOrderItem[];
  payments: B2BClientPayment[];
}

export interface PanelProductRow extends B2BProduct {
  cost_price_usd: number;
}

export interface PanelKpis {
  receivableUsd: number;
  payableWholesalersUsd: number;
  monthEstimatedProfitUsd: number;
  realFreeCashUsd: number;
  activeOrdersCount: number;
  monthSalesUsd: number;
  monthExpensesUsd: number;
  purchasesCount: number;
}

export type PanelTab =
  | "pedidos"
  | "comercios"
  | "catalogo"
  | "finanzas"
  | "resumen";

export const VALID_PANEL_TABS = new Set<PanelTab>([
  "pedidos",
  "comercios",
  "catalogo",
  "finanzas",
  "resumen",
]);

export type OrderFilter =
  | "TODOS"
  | "POR_COTIZAR"
  | "COTIZADOS"
  | "POR_COBRAR"
  | "EN_PROCESO"
  | "ENTREGADOS";

export const STANDARD_DELIVERY_STATUSES: B2BDeliveryStatus[] = [
  "RECIBIDO",
  "PREPARANDO",
  "EN_RUTA",
  "ENTREGADO",
  "CANCELADO",
];

export const DEFAULT_PUBLIC_ORIGIN = "https://suscrito-omega.vercel.app";

export function formatDateShort(iso: string) {
  return new Intl.DateTimeFormat("es-VE", {
    day: "2-digit",
    month: "short",
  }).format(new Date(iso));
}

export function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function buildClientWhatsappUrl(
  phone: string | null | undefined,
  text: string
): string | null {
  if (!phone) return null;
  const digits = phone.replace(/[^0-9]/g, "");
  if (!digits) return null;
  const normalized = digits.startsWith("58")
    ? digits
    : `58${digits.replace(/^0/, "")}`;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}

export function buildBusinessMagicAccessUrl(
  origin: string,
  accessToken: string,
  to?: "cuenta"
): string {
  const base = `${origin.replace(/\/+$/, "")}/business/acceso/${accessToken}`;
  return to === "cuenta" ? `${base}?to=cuenta` : base;
}

export function buildBusinessRegisterUrl(
  origin: string,
  client?: Pick<B2BClient, "business_name" | "phone" | "business_type">
): string {
  const base = `${origin.replace(/\/+$/, "")}/business/registro`;
  if (!client) return base;

  const params = new URLSearchParams();
  const cleanName = client.business_name?.trim();
  const cleanPhone = client.phone?.trim();
  const cleanType = normalizeB2BBusinessType(client.business_type);
  if (cleanName) params.set("name", cleanName);
  if (cleanPhone) params.set("phone", cleanPhone);
  if (cleanType !== "general") params.set("type", cleanType);

  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

export function buildInviteWhatsappUrl(
  client: B2BClient,
  accessUrl: string,
  supplierName: string
): string | null {
  const greetingName = client.contact_name?.trim() || client.business_name;
  const msg = [
    `Hola ${greetingName}, te saluda ${supplierName}.`,
    `Aquí tienes el enlace de ${client.business_name} para hacer pedidos y revisar tu estado de cuenta directo: ${accessUrl}`,
  ].join("\n");
  return buildClientWhatsappUrl(client.phone, msg);
}

export function buildGeneralRegisterWhatsappUrl(
  registerUrl: string,
  supplierName: string
): string {
  const msg = `Hola, te saluda ${supplierName}. Registra tu comercio en Suscrito Negocios para ver nuestro catálogo y hacer tus pedidos directo: ${registerUrl}`;
  return `https://wa.me/?text=${encodeURIComponent(msg)}`;
}
