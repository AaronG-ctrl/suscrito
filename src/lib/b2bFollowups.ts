import type { PanelOrderRow } from "@/components/business/BusinessPanelClient";
import {
  B2B_BUSINESS_TYPE_SHORT_LABELS,
  isProductVisibleForBusinessType,
  normalizeB2BBusinessType,
  type B2BBusinessType,
  type B2BClient,
  type B2BClientFollowup,
  type B2BProduct,
} from "@/types/business";

export const PUBLIC_BUSINESS_URL = "https://suscrito-omega.vercel.app/business";

const CARACAS_OFFSET_MS = 4 * 60 * 60 * 1000;

export function getCaracasTodayIso(): string {
  return new Date(Date.now() - CARACAS_OFFSET_MS).toISOString().slice(0, 10);
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const base = new Date(`${isoDate.slice(0, 10)}T12:00:00Z`);
  base.setUTCDate(base.getUTCDate() + Math.round(days));
  return base.toISOString().slice(0, 10);
}

export function diffDaysFromToday(targetIsoDate: string): number {
  const today = new Date(`${getCaracasTodayIso()}T12:00:00Z`).getTime();
  const target = new Date(`${targetIsoDate.slice(0, 10)}T12:00:00Z`).getTime();
  return Math.round((target - today) / (1000 * 60 * 60 * 24));
}

export function daysSinceIso(isoTimestamp: string | null | undefined): number {
  if (!isoTimestamp) return 0;
  const diffMs = Date.now() - new Date(isoTimestamp).getTime();
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}

export function buildWhatsAppUrl(
  phone: string | null | undefined,
  message: string
): string | null {
  if (!phone) return null;
  const digits = phone.replace(/[^0-9]/g, "");
  if (!digits) return null;
  const normalized = digits.startsWith("58")
    ? digits
    : `58${digits.replace(/^0/, "")}`;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

const DEFAULT_FREQ_BY_BUSINESS_TYPE: Record<B2BBusinessType, number> = {
  pizzeria: 10,
  hamburgueseria_fastfood: 10,
  panaderia_pasteleria: 10,
  restaurante_criollo: 14,
  saludable_poke: 14,
  sushi_asiatica: 15,
  charcuteria_abasto: 15,
  general: 15,
};

function snapCommercialFrequency(rawDays: number): number {
  const clamped = Math.max(5, Math.min(60, Math.round(rawDays)));
  const anchors = [7, 10, 14, 15, 21, 30, 45, 60];
  for (const anchor of anchors) {
    if (Math.abs(clamped - anchor) <= 2) return anchor;
  }
  return clamped;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

export interface FollowupSuggestion {
  client: B2BClient;
  recommendedFrequencyDays: number;
  suggestedNextDate: string;
  orderCount: number;
  daysSinceLastOrder: number;
  avgIntervalDays: number | null;
  habitualProducts: string[];
  complementaryProducts: string[];
  reason: string;
  draftMessage: string;
  priorityScore: number;
}

export function buildHumanFollowupMessage(params: {
  supplierName: string;
  client: Pick<B2BClient, "business_name" | "contact_name" | "business_type">;
  habitualProducts?: string[];
  complementaryProducts?: string[];
  daysSinceLastOrder?: number;
  customNote?: string | null;
}): string {
  const {
    supplierName,
    client,
    habitualProducts = [],
    complementaryProducts = [],
    daysSinceLastOrder,
    customNote,
  } = params;

  const greetingName = client.contact_name?.trim()
    ? `${client.contact_name.trim()} (${client.business_name})`
    : client.business_name;

  const topHabitual = habitualProducts.slice(0, 2).join(" y ");
  const extraProduct = complementaryProducts[0];
  const businessType = normalizeB2BBusinessType(client.business_type);
  const rubroLabel = B2B_BUSINESS_TYPE_SHORT_LABELS[businessType].toLowerCase();

  const lines: string[] = [
    `Hola ${greetingName}, ¿cómo va todo por allá? Te saluda el equipo de ${supplierName}.`,
  ];

  if (topHabitual && daysSinceLastOrder && daysSinceLastOrder >= 7) {
    lines.push(
      `Pasaba a saludarte porque ya van unos ${daysSinceLastOrder} días desde tu último pedido y quería saber cómo están de stock con ${topHabitual}.`
    );
  } else if (topHabitual) {
    lines.push(
      `Pasaba a consultar cómo van con sus insumos esta semana, especialmente ${topHabitual}.`
    );
  } else {
    lines.push(
      `Pasaba a saludarte y consultar cómo van de insumos esta semana para el negocio.`
    );
  }

  if (extraProduct) {
    const rubroHint =
      businessType === "general"
        ? "para tu próximo pedido"
        : `para ${rubroLabel}`;
    lines.push(
      `Por cierto, también tenemos disponible ${extraProduct} ${rubroHint} por si te hace falta sumarlo.`
    );
  }

  if (customNote?.trim()) {
    lines.push(customNote.trim());
  }

  lines.push(
    `Si necesitas reponer algo, me avisas por aquí mismo o lo pides directo en 1 toque: ${PUBLIC_BUSINESS_URL}`
  );

  return lines.join("\n\n");
}

/**
 * Deterministic ($0/mes) engine that analyzes order history + business_type + catalog
 * to propose periodic WhatsApp follow-ups for clients without an active schedule.
 */
export function buildFollowupSuggestions(params: {
  supplierName: string;
  clients: B2BClient[];
  orders: PanelOrderRow[];
  products: B2BProduct[];
  existingFollowups: B2BClientFollowup[];
}): FollowupSuggestion[] {
  const { supplierName, clients, orders, products, existingFollowups } = params;
  const activeFollowupClientIds = new Set(
    existingFollowups.filter((f) => f.active).map((f) => f.client_id)
  );

  const validOrdersByClient = new Map<string, PanelOrderRow[]>();
  for (const order of orders) {
    if (
      order.delivery_status === "CANCELADO" ||
      order.payment_status === "ANULADO"
    ) {
      continue;
    }
    const list = validOrdersByClient.get(order.client_id) ?? [];
    list.push(order);
    validOrdersByClient.set(order.client_id, list);
  }

  const activeCatalog = products.filter((p) => p.active && p.in_stock);
  const todayIso = getCaracasTodayIso();
  const suggestions: FollowupSuggestion[] = [];

  for (const client of clients) {
    if (!client.active || activeFollowupClientIds.has(client.id)) continue;

    const clientOrders = (validOrdersByClient.get(client.id) ?? []).sort((a, b) =>
      a.created_at.localeCompare(b.created_at)
    );
    if (clientOrders.length === 0) continue;

    const lastOrder = clientOrders[clientOrders.length - 1];
    const daysSinceLastOrder = daysSinceIso(lastOrder.created_at);
    const businessType = normalizeB2BBusinessType(client.business_type);

    // Compute intervals between orders
    const intervals: number[] = [];
    for (let i = 1; i < clientOrders.length; i++) {
      const prevMs = new Date(clientOrders[i - 1].created_at).getTime();
      const currMs = new Date(clientOrders[i].created_at).getTime();
      const diff = Math.round((currMs - prevMs) / (1000 * 60 * 60 * 24));
      if (diff >= 2) intervals.push(diff);
    }

    const avgIntervalDays =
      intervals.length > 0 ? Math.round(median(intervals)) : null;
    const recommendedFrequencyDays =
      avgIntervalDays !== null
        ? snapCommercialFrequency(avgIntervalDays)
        : DEFAULT_FREQ_BY_BUSINESS_TYPE[businessType];

    // Skip single-order clients who just ordered very recently
    if (
      clientOrders.length === 1 &&
      daysSinceLastOrder < Math.max(5, Math.floor(recommendedFrequencyDays * 0.5))
    ) {
      continue;
    }

    // Rank habitual products from client's order items
    const productStats = new Map<
      string,
      { name: string; count: number; qty: number }
    >();
    for (const ord of clientOrders) {
      for (const item of ord.items) {
        const key = item.product_id || item.product_name;
        const curr = productStats.get(key) ?? {
          name: item.product_name,
          count: 0,
          qty: 0,
        };
        curr.count += 1;
        curr.qty += Number(item.qty || 0);
        productStats.set(key, curr);
      }
    }

    const habitualProducts = Array.from(productStats.values())
      .sort((a, b) => b.count - a.count || b.qty - a.qty)
      .slice(0, 3)
      .map((p) => p.name);

    const habitualNameSet = new Set(
      habitualProducts.map((n) => n.toLowerCase())
    );

    // Complementary products from Fasano catalog compatible with client's business_type
    const complementaryProducts = activeCatalog
      .filter(
        (p) =>
          isProductVisibleForBusinessType(p, businessType) &&
          !habitualNameSet.has(p.name.toLowerCase())
      )
      .slice(0, 2)
      .map((p) => p.name);

    const lastOrderIso = lastOrder.created_at.slice(0, 10);
    const predictedNext = addDaysToIsoDate(
      lastOrderIso,
      recommendedFrequencyDays
    );
    const suggestedNextDate = predictedNext < todayIso ? todayIso : predictedNext;

    const rubroShort = B2B_BUSINESS_TYPE_SHORT_LABELS[businessType];
    const reason =
      avgIntervalDays !== null
        ? `${clientOrders.length} pedidos · pide aprox. cada ${avgIntervalDays} días (rubro ${rubroShort})`
        : `1 pedido hace ${daysSinceLastOrder} días · ciclo sugerido para ${rubroShort}`;

    const draftMessage = buildHumanFollowupMessage({
      supplierName,
      client,
      habitualProducts,
      complementaryProducts,
      daysSinceLastOrder,
    });

    const overdueBonus =
      daysSinceLastOrder >= recommendedFrequencyDays ? 40 : 0;
    const priorityScore =
      clientOrders.length * 10 + daysSinceLastOrder + overdueBonus;

    suggestions.push({
      client,
      recommendedFrequencyDays,
      suggestedNextDate,
      orderCount: clientOrders.length,
      daysSinceLastOrder,
      avgIntervalDays,
      habitualProducts,
      complementaryProducts,
      reason,
      draftMessage,
      priorityScore,
    });
  }

  return suggestions.sort((a, b) => b.priorityScore - a.priorityScore);
}
