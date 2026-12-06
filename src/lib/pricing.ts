import type { BadgeVariant } from "@/components/ui/Badge";
import type { OrderStatus, Product } from "@/types/database";

const DAY_NAMES = [
  "Domingo",
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
] as const;

const MONTH_SHORT_ES = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
] as const;

export function formatUsd(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatBs(amount: number): string {
  return `Bs. ${new Intl.NumberFormat("es-VE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)}`;
}

export function usdToBs(usd: number, tasaBcv: number): number {
  return Math.round(usd * tasaBcv * 100) / 100;
}

export function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

export function formatDayOfWeek(dayOfWeek: number): string {
  return DAY_NAMES[dayOfWeek] ?? "Día";
}

function formatHourShort(timeStr: string): string {
  const [hStr, mStr] = timeStr.split(":");
  const h = Number(hStr);
  const m = mStr ?? "00";
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m} ${suffix}`;
}

export function formatSlotRange(startTime: string, endTime: string): string {
  return `${formatHourShort(startTime)} – ${formatHourShort(endTime)}`;
}

/**
 * Returns YYYY-MM-DD in Venezuela time (UTC-4) for the next delivery matching dayOfWeek,
 * guaranteeing confirmation margin before cutoffTime.
 */
export function getNextRunDateForSlot(
  dayOfWeek: number,
  cutoffTime = "20:00:00",
  now: Date = new Date()
): string {
  // Shift to UTC-4 (Caracas)
  const caracasMs = now.getTime() - 4 * 60 * 60 * 1000;
  const caracas = new Date(caracasMs);

  const currentDow = caracas.getUTCDay();
  let diff = (dayOfWeek - currentDow + 7) % 7;

  // If delivery is today, move to next week
  if (diff === 0) {
    diff = 7;
  } else if (diff === 1) {
    // If delivery is tomorrow, check whether today's cutoff already passed
    const [cutH, cutM] = cutoffTime.split(":").map((v) => Number(v) || 0);
    const nowMinutes = caracas.getUTCHours() * 60 + caracas.getUTCMinutes();
    const cutoffMinutes = cutH * 60 + cutM;
    if (nowMinutes >= cutoffMinutes) {
      diff += 7;
    }
  }

  const target = new Date(
    Date.UTC(
      caracas.getUTCFullYear(),
      caracas.getUTCMonth(),
      caracas.getUTCDate() + diff
    )
  );

  return target.toISOString().slice(0, 10);
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  return dt.toISOString().slice(0, 10);
}

export function formatIsoDateEs(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = DAY_NAMES[dt.getUTCDay()] ?? "";
  const month = MONTH_SHORT_ES[dt.getUTCMonth()] ?? "";
  return `${dow} ${d} ${month}`;
}

export function calculateOrderTotals(params: {
  bottlesQty: number;
  newContainersQty: number;
  refillProduct?: Product | null;
  containerProduct?: Product | null;
}) {
  const bottles = Math.max(0, Math.round(params.bottlesQty));
  const containers = Math.max(0, Math.round(params.newContainersQty));

  const refillBase = Number(params.refillProduct?.base_price_usd ?? 1.0);
  const refillShopper = Number(params.refillProduct?.service_fee_shopper_usd ?? 1.0);
  const refillPlatform = Number(params.refillProduct?.platform_fee_usd ?? 0.5);

  const containerBase = Number(params.containerProduct?.base_price_usd ?? 8.0);
  const containerShopper = Number(params.containerProduct?.service_fee_shopper_usd ?? 0.0);
  const containerPlatform = Number(params.containerProduct?.platform_fee_usd ?? 0.0);

  const subtotal_products_usd = roundMoney(
    bottles * refillBase + containers * containerBase
  );
  const shopper_fee_usd = roundMoney(
    bottles * refillShopper + containers * containerShopper
  );
  const platform_fee_usd = roundMoney(
    bottles * refillPlatform + containers * containerPlatform
  );
  const total_amount_usd = roundMoney(
    subtotal_products_usd + shopper_fee_usd + platform_fee_usd
  );

  return {
    subtotal_products_usd,
    shopper_fee_usd,
    platform_fee_usd,
    total_amount_usd,
  };
}

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; variant: BadgeVariant; description: string }
> = {
  PROGRAMADO: {
    label: "Programado",
    variant: "neutral",
    description: "Tu entrega está programada. Te avisaremos 24h antes para confirmar.",
  },
  PENDIENTE_CONFIRMACION: {
    label: "Pendiente de pago",
    variant: "warning",
    description: "Confirma tus botellones y sube tu comprobante antes de las 8:00 PM.",
  },
  PAGO_EN_REVISION: {
    label: "Pago en revisión",
    variant: "info",
    description: "Ya recibimos tu comprobante. Estamos validándolo para confirmar tu ruta.",
  },
  CONFIRMADO_PAGADO: {
    label: "Confirmado y pagado",
    variant: "success",
    description: "Pago aprobado. Ten tus envases vacíos listos para el intercambio.",
  },
  EN_RUTA: {
    label: "En ruta",
    variant: "ai",
    description: "Tu comprador salió hacia tu dirección. Entrega el PIN al recibir el agua.",
  },
  ENTREGADO: {
    label: "Entregado",
    variant: "success",
    description: "Entrega completada con éxito.",
  },
  AUSENTE: {
    label: "Ausente / Reprogramado",
    variant: "danger",
    description: "No pudimos ubicarte en el bloque horario. Revisa los detalles para reprogramar.",
  },
  SALTADO: {
    label: "Semana saltada",
    variant: "neutral",
    description: "Saltaste esta entrega sin costo ni penalizaciones.",
  },
};
