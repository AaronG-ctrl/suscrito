import type { PanelOrderRow } from "@/components/business/BusinessPanelClient";
import { resolveClientBusinessUrl } from "@/lib/b2bWhatsapp";
import { formatBs, formatUsd, roundMoney, usdToBs } from "@/lib/pricing";
import {
  B2B_BUSINESS_TYPE_SHORT_LABELS,
  formatB2BOrderNumber,
  isB2BOrderBillable,
  normalizeB2BBusinessType,
  type B2BBusinessType,
  type B2BClient,
  type B2BClientFollowup,
  type B2BProduct,
} from "@/types/business";

export const PUBLIC_BUSINESS_URL = "https://suscrito-omega.vercel.app/business";
export const PUBLIC_ACCOUNT_URL =
  "https://suscrito-omega.vercel.app/business/cuenta";

const CARACAS_OFFSET_MS = 4 * 60 * 60 * 1000;

export function formatFollowupFrequencyShort(frequencyDays: number): string {
  return frequencyDays <= 0 ? "Único" : `c/${frequencyDays}d`;
}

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

function stableSeedFromString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

export function pickInitialVariantIndex(seedKey: string): number {
  const dayBucket = Math.floor(Date.now() / (1000 * 60 * 60 * 24));
  return (stableSeedFromString(seedKey) + dayBucket) % 5;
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

/**
 * 5 human, non-robotic WhatsApp message variants for order follow-ups.
 */
export function buildHumanFollowupMessage(params: {
  supplierName: string;
  client: Pick<
    B2BClient,
    "business_name" | "contact_name" | "business_type" | "user_id" | "access_token"
  >;
  habitualProducts?: string[];
  complementaryProducts?: string[];
  daysSinceLastOrder?: number;
  customNote?: string | null;
  variantIndex?: number;
  origin?: string | null;
}): string {
  const {
    supplierName,
    client,
    habitualProducts = [],
    daysSinceLastOrder,
    customNote,
    variantIndex = 0,
    origin,
  } = params;

  const catalogUrl = resolveClientBusinessUrl({
    origin,
    client,
    to: "catalog",
  });

  const variant = ((variantIndex % 5) + 5) % 5;
  const contact = client.contact_name?.trim();
  const greetingName = contact
    ? `${contact} (${client.business_name})`
    : client.business_name;
  const shortName = contact || client.business_name;

  const topHabitual = habitualProducts.slice(0, 2).join(" y ");
  const noteLine = customNote?.trim() || "";

  switch (variant) {
    case 0:
      return [
        `Hola ${greetingName}, ¿cómo va todo por allá? Te saluda el equipo de ${supplierName}.`,
        topHabitual && daysSinceLastOrder && daysSinceLastOrder >= 7
          ? `Pasaba a saludarte porque ya van unos ${daysSinceLastOrder} días desde tu último pedido y quería saber cómo están de stock con ${topHabitual}.`
          : topHabitual
          ? `Pasaba a consultar cómo van con sus insumos esta semana, especialmente ${topHabitual}.`
          : `Pasaba a saludarte y ponernos a la orden por si necesitan reponer insumos esta semana en ${client.business_name}.`,
        noteLine,
        topHabitual
          ? `Si necesitas reponer algo, me avisas por aquí mismo o puedes armar tu cotización sin compromiso alguno en nuestro catálogo: ${catalogUrl}`
          : `Te comparto nuestro catálogo para que armes tu cotización sin compromiso alguno cuando gustes: ${catalogUrl}`,
      ]
        .filter(Boolean)
        .join("\n\n");

    case 1:
      return [
        `¡Buenas ${shortName}! ¿Cómo arrancó la semana en ${client.business_name}?`,
        topHabitual
          ? `Te escribo de ${supplierName} para ver si ya les toca reponer ${topHabitual} antes de que se queden cortos.`
          : `Te escribo de ${supplierName} para saludarte y quedar a tu entera disposición con nuestros insumos para estos días.`,
        noteLine,
        `Cualquier cosa me respondes por acá y te lo preparamos rápido, o puedes entrar a nuestro catálogo y hacer tu cotización sin compromiso alguno: ${catalogUrl}`,
      ]
        .filter(Boolean)
        .join("\n\n");

    case 2:
      return [
        `Hola ${shortName}, feliz día. Por aquí ${supplierName} dándote una vuelta.`,
        topHabitual && daysSinceLastOrder && daysSinceLastOrder >= 6
          ? `Vi que hace ${daysSinceLastOrder} días fue tu último despacho (${topHabitual}) y quería confirmar si necesitan algo para el movimiento de esta semana.`
          : topHabitual
          ? `Quería confirmar si necesitas apartar insumos para esta semana, como ${topHabitual}.`
          : `Quería pasar a saludarte y confirmar si necesitan algún insumo para el movimiento de esta semana en ${client.business_name}.`,
        noteLine,
        `Te dejo por aquí nuestro catálogo para que puedas hacer tu cotización sin compromiso alguno: ${catalogUrl}`,
      ]
        .filter(Boolean)
        .join("\n\n");

    case 3:
      return [
        `¿Qué tal ${greetingName}? Esperamos que estén teniendo excelentes ventas.`,
        topHabitual
          ? `Estamos organizando rutas de despacho y te tengo presente por si necesitas ${topHabitual}.`
          : `Estamos armando los despachos de la zona y nos ponemos a la orden por si te incluimos con algún insumo esta semana.`,
        noteLine,
        `Me confirmas por aquí o si prefieres puedes armar tu cotización sin compromiso alguno directamente en el catálogo: ${catalogUrl}`,
      ]
        .filter(Boolean)
        .join("\n\n");

    case 4:
    default:
      return [
        `Hola ${shortName}, ¿cómo estás? Te saluda ${supplierName}.`,
        topHabitual
          ? `Solo pasando a saludar y ponerme a la orden con ${topHabitual} o cualquier otro insumo que necesiten en ${client.business_name}.`
          : `Solo pasando a saludar y ponernos a la orden por si necesitan reponer insumos en ${client.business_name}.`,
        noteLine,
        `Sin compromiso alguno: te dejo nuestro catálogo por si deseas hacer una cotización: ${catalogUrl}`,
      ]
        .filter(Boolean)
        .join("\n\n");
  }
}

/**
 * 5 human, non-robotic WhatsApp message variants for pending invoices / partial payments.
 */
export function buildHumanInvoiceFollowupMessage(params: {
  supplierName: string;
  client: Pick<
    B2BClient,
    "business_name" | "contact_name" | "user_id" | "access_token"
  >;
  pendingUsd: number;
  activeRate: number;
  rateLabel: string;
  openOrders: Array<{ order_number: number; total_usd: number; paid_usd: number }>;
  isOverdue: boolean;
  maxDaysDelivered: number;
  variantIndex?: number;
  origin?: string | null;
}): string {
  const {
    supplierName,
    client,
    pendingUsd,
    activeRate,
    rateLabel,
    openOrders,
    isOverdue,
    maxDaysDelivered,
    variantIndex = 0,
    origin,
  } = params;

  const accountUrl = resolveClientBusinessUrl({
    origin,
    client,
    to: "cuenta",
  });

  const variant = ((variantIndex % 5) + 5) % 5;
  const contact = client.contact_name?.trim();
  const shortName = contact || client.business_name;
  const greetingName = contact
    ? `${contact} (${client.business_name})`
    : client.business_name;

  const pendingBs = usdToBs(pendingUsd, activeRate);
  const amountLine = `${formatUsd(pendingUsd)} (${formatBs(pendingBs)} a ${rateLabel})`;
  const ordersSummary = openOrders
    .slice(0, 3)
    .map((o) => {
      const bal = roundMoney(Number(o.total_usd) - Number(o.paid_usd));
      return `• Pedido ${formatB2BOrderNumber(o.order_number)}: ${formatUsd(bal)}`;
    })
    .join("\n");

  switch (variant) {
    case 0:
      return [
        `Hola ${greetingName}, ¿cómo va todo? Te saluda el equipo de ${supplierName}.`,
        `Te escribo con cariño para recordarte el saldo pendiente de ${amountLine}:`,
        ordersSummary,
        `Si deseas hacer un abono o cancelar el total hoy, nos avisas por aquí. También puedes ver el detalle completo en tu cuenta: ${accountUrl}`,
      ]
        .filter(Boolean)
        .join("\n\n");

    case 1:
      return [
        `¡Buenas ${shortName}! Esperamos que todo esté marchando bien en ${client.business_name}.`,
        isOverdue
          ? `Estamos actualizando cuentas por cobrar de ${supplierName} y notamos un saldo vencido de ${amountLine}:`
          : `Estamos cerrando cuentas de la semana en ${supplierName} y te comparto tu estado actual por ${amountLine}:`,
        ordersSummary,
        `¿Cómo te queda más cómodo para abonarlo o cuadrarlo? Puedes revisar los productos y abonos aquí: ${accountUrl}`,
      ]
        .filter(Boolean)
        .join("\n\n");

    case 2:
      return [
        `Hola ${shortName}, feliz día. Por aquí ${supplierName}.`,
        maxDaysDelivered > 0
          ? `Ya pasaron ${maxDaysDelivered} días desde la entrega y quería coordinar contigo el pago o abono de tu saldo pendiente (${amountLine}):`
          : `Te paso por acá el resumen de tu saldo pendiente (${amountLine}) para que lo tengas a la mano:`,
        ordersSummary,
        `Cualquier abono que realices nos pasas el comprobante por aquí y lo cargamos de una vez. Tu detalle siempre está en ${accountUrl}`,
      ]
        .filter(Boolean)
        .join("\n\n");

    case 3:
      return [
        `¿Qué tal ${greetingName}? Te saluda ${supplierName}.`,
        `Solo pasaba a dejarte el recordatorio amigable de tus notas pendientes por ${amountLine}:`,
        ordersSummary,
        `Recuerda que puedes ir abonando por partes sin problema. Si ya realizaste algún pago me avisas para verificarlo; aquí ves el detalle: ${accountUrl}`,
      ]
        .filter(Boolean)
        .join("\n\n");

    case 4:
    default:
      return [
        `Hola ${shortName}, ¿cómo estás? Te escribimos de ${supplierName}.`,
        `Queríamos consultar cuándo tienes previsto pasar el pago o un abono a tu cuenta pendiente de ${amountLine}:`,
        ordersSummary,
        `Quedamos atentos por aquí para apoyarte con lo que necesites. También puedes consultar tu historial en ${accountUrl}`,
      ]
        .filter(Boolean)
        .join("\n\n");
  }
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
  const { supplierName, clients, orders, existingFollowups } = params;
  const activeFollowupClientIds = new Set(
    existingFollowups.filter((f) => f.active).map((f) => f.client_id)
  );

  const validOrdersByClient = new Map<string, PanelOrderRow[]>();
  for (const order of orders) {
    if (!isB2BOrderBillable(order)) {
      continue;
    }
    const list = validOrdersByClient.get(order.client_id) ?? [];
    list.push(order);
    validOrdersByClient.set(order.client_id, list);
  }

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

    if (
      clientOrders.length === 1 &&
      daysSinceLastOrder < Math.max(5, Math.floor(recommendedFrequencyDays * 0.5))
    ) {
      continue;
    }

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

    const complementaryProducts: string[] = [];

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
      variantIndex: pickInitialVariantIndex(client.id),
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

export type OutboxActionKind = "COBRO_FACTURA" | "SEGUIMIENTO_PEDIDO";

export interface OutboxItem {
  id: string;
  kind: OutboxActionKind;
  client: B2BClient;
  title: string;
  subtitle: string;
  urgencyLabel: string;
  urgencyVariant: "danger" | "warning" | "info" | "ai" | "neutral";
  priorityScore: number;
  defaultVariantIndex: number;
  followup?: B2BClientFollowup;
  suggestion?: FollowupSuggestion;
  invoiceMeta?: {
    pendingUsd: number;
    openOrders: PanelOrderRow[];
    isOverdue: boolean;
    maxDaysDelivered: number;
  };
  orderMeta?: {
    habitualProducts: string[];
    complementaryProducts: string[];
    daysSinceLastOrder?: number;
    customNote?: string | null;
  };
}

/**
 * Builds the unified "Bandeja de salida" feed combining:
 * 1) Pending/overdue invoices requiring payment or partial abono follow-up.
 * 2) Active periodic order follow-ups (due or upcoming).
 * 3) Deterministic smart order follow-up suggestions from order history + business_type.
 */
export function buildFollowupOutboxFeed(params: {
  supplierName: string;
  clients: B2BClient[];
  orders: PanelOrderRow[];
  products: B2BProduct[];
  followups: B2BClientFollowup[];
  activeRate: number;
  rateLabel: string;
}): OutboxItem[] {
  const {
    supplierName,
    clients,
    orders,
    products,
    followups,
    activeRate,
    rateLabel,
  } = params;

  const todayIso = getCaracasTodayIso();
  const clientsById = new Map<string, B2BClient>();
  for (const c of clients) clientsById.set(c.id, c);

  const activeOrders = orders.filter((o) => isB2BOrderBillable(o));

  const items: OutboxItem[] = [];

  // 1. Facturas / saldos pendientes (Cobro o Abono)
  const debtByClient = new Map<
    string,
    {
      client: B2BClient;
      pendingUsd: number;
      openOrders: PanelOrderRow[];
      isOverdue: boolean;
      maxDaysDelivered: number;
    }
  >();

  for (const o of activeOrders) {
    const bal = Math.max(
      0,
      roundMoney(Number(o.total_usd || 0) - Number(o.paid_usd || 0))
    );
    if (bal <= 0.01) continue;
    const client = clientsById.get(o.client_id);
    if (!client) continue;

    const entry = debtByClient.get(client.id) ?? {
      client,
      pendingUsd: 0,
      openOrders: [],
      isOverdue: false,
      maxDaysDelivered: 0,
    };

    entry.pendingUsd = roundMoney(entry.pendingUsd + bal);
    entry.openOrders.push(o);
    if (o.due_date && o.due_date < todayIso) entry.isOverdue = true;
    if (o.delivered_at) {
      entry.maxDaysDelivered = Math.max(
        entry.maxDaysDelivered,
        daysSinceIso(o.delivered_at)
      );
    }
    debtByClient.set(client.id, entry);
  }

  for (const debt of debtByClient.values()) {
    const pendingBs = usdToBs(debt.pendingUsd, activeRate);
    items.push({
      id: `invoice:${debt.client.id}`,
      kind: "COBRO_FACTURA",
      client: debt.client,
      title: "Seguimiento de factura por cobrar",
      subtitle: `${formatUsd(debt.pendingUsd)} (${formatBs(
        pendingBs
      )} a ${rateLabel}) · ${debt.openOrders.length} ${
        debt.openOrders.length === 1 ? "nota" : "notas"
      }`,
      urgencyLabel: debt.isOverdue
        ? "Factura vencida"
        : debt.maxDaysDelivered >= 5
        ? `${debt.maxDaysDelivered}d entregado`
        : "Saldo pendiente",
      urgencyVariant: debt.isOverdue
        ? "danger"
        : debt.maxDaysDelivered >= 5
        ? "warning"
        : "info",
      priorityScore:
        (debt.isOverdue ? 300 : 120) +
        debt.maxDaysDelivered * 5 +
        Math.min(50, Math.round(debt.pendingUsd)),
      defaultVariantIndex: pickInitialVariantIndex(`inv-${debt.client.id}`),
      invoiceMeta: {
        pendingUsd: debt.pendingUsd,
        openOrders: debt.openOrders,
        isOverdue: debt.isOverdue,
        maxDaysDelivered: debt.maxDaysDelivered,
      },
    });
  }

  // 2. Seguimientos periódicos activos (vencidos, hoy o próximos <= 2 días)
  for (const f of followups) {
    if (!f.active) continue;
    const client = clientsById.get(f.client_id);
    if (!client) continue;

    const diff = diffDaysFromToday(f.next_due_date);
    if (diff > 2) continue;

    const lastOrder = activeOrders.find((o) => o.client_id === client.id);
    const daysSinceLastOrder = lastOrder
      ? daysSinceIso(lastOrder.created_at)
      : undefined;

    items.push({
      id: `followup:${f.id}`,
      kind: "SEGUIMIENTO_PEDIDO",
      client,
      title:
        f.frequency_days <= 0
          ? "Recordatorio único"
          : "Seguimiento para nuevo pedido",
      subtitle:
        f.frequency_days <= 0
          ? f.suggested_products.length > 0
            ? `Único · Insumos: ${f.suggested_products.join(", ")}`
            : "Recordatorio único (sin periodicidad)"
          : f.suggested_products.length > 0
          ? `Cada ${f.frequency_days}d · Insumos: ${f.suggested_products.join(", ")}`
          : `Seguimiento periódico cada ${f.frequency_days} días`,
      urgencyLabel:
        diff < 0
          ? `Atrasado ${Math.abs(diff)}d`
          : diff === 0
          ? "Toca hoy"
          : `En ${diff}d`,
      urgencyVariant: diff < 0 ? "danger" : diff === 0 ? "warning" : "info",
      priorityScore: 200 - diff * 15,
      defaultVariantIndex: pickInitialVariantIndex(`fup-${f.id}`),
      followup: f,
      orderMeta: {
        habitualProducts: f.suggested_products,
        complementaryProducts: [],
        daysSinceLastOrder,
        customNote: f.custom_note,
      },
    });
  }

  // 3. Sugerencias inteligentes deterministas (clientes sin seguimiento activo)
  const suggestions = buildFollowupSuggestions({
    supplierName,
    clients,
    orders,
    products,
    existingFollowups: followups,
  });

  for (const s of suggestions) {
    items.push({
      id: `suggestion:${s.client.id}`,
      kind: "SEGUIMIENTO_PEDIDO",
      client: s.client,
      title: "Sugerencia de pedido",
      subtitle: s.reason,
      urgencyLabel: `Sugerido c/${s.recommendedFrequencyDays}d`,
      urgencyVariant: "ai",
      priorityScore: 80 + Math.min(100, s.priorityScore),
      defaultVariantIndex: pickInitialVariantIndex(`sug-${s.client.id}`),
      suggestion: s,
      orderMeta: {
        habitualProducts: s.habitualProducts,
        complementaryProducts: s.complementaryProducts,
        daysSinceLastOrder: s.daysSinceLastOrder,
      },
    });
  }

  return items.sort((a, b) => b.priorityScore - a.priorityScore);
}
