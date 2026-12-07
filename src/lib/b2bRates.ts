export type B2BRateType =
  | "USD"
  | "EUR"
  | "USDT"
  | "AVG_USD_USDT"
  | "AVG_EUR_USDT"
  | "AVG_USD_EUR"
  | "CUSTOM";

export interface B2BRateSnapshot {
  tasaBcv: number;
  tasaBcvEur: number;
  tasaUsdt: number;
  tasaUsdtIsManual: boolean;
  customRateBs: number | null;
  showCatalogPrices: boolean;
  updatedAt: string | null;
}

export interface B2BRateOptionMeta {
  value: B2BRateType;
  label: string;
  shortLabel: string;
  description: string;
  group: "standard" | "average" | "custom";
}

export const B2B_RATE_OPTIONS: readonly B2BRateOptionMeta[] = [
  {
    value: "USD",
    label: "BCV Dólar ($)",
    shortLabel: "BCV $",
    description: "Tasa oficial BCV del dólar estadounidense",
    group: "standard",
  },
  {
    value: "EUR",
    label: "BCV Euro (€)",
    shortLabel: "BCV €",
    description: "Tasa oficial BCV del euro",
    group: "standard",
  },
  {
    value: "USDT",
    label: "USDT (Binance)",
    shortLabel: "USDT",
    description: "Referencia paralela / promedio USDT en Binance",
    group: "standard",
  },
  {
    value: "AVG_USD_USDT",
    label: "Promedio (BCV $ + USDT)",
    shortLabel: "Prom. $ + USDT",
    description: "Mitad exacta entre BCV Dólar y USDT",
    group: "average",
  },
  {
    value: "AVG_EUR_USDT",
    label: "Promedio (BCV € + USDT)",
    shortLabel: "Prom. € + USDT",
    description: "Mitad exacta entre BCV Euro y USDT",
    group: "average",
  },
  {
    value: "AVG_USD_EUR",
    label: "Promedio (BCV $ + BCV €)",
    shortLabel: "Prom. $ + €",
    description: "Mitad exacta entre BCV Dólar y BCV Euro",
    group: "average",
  },
  {
    value: "CUSTOM",
    label: "Tasa personalizada",
    shortLabel: "Personalizada",
    description: "Monto fijo en Bs definido manualmente",
    group: "custom",
  },
] as const;

export function isValidB2BRateType(value: unknown): value is B2BRateType {
  return (
    value === "USD" ||
    value === "EUR" ||
    value === "USDT" ||
    value === "AVG_USD_USDT" ||
    value === "AVG_EUR_USDT" ||
    value === "AVG_USD_EUR" ||
    value === "CUSTOM"
  );
}

export function normalizeB2BRateType(value: unknown): B2BRateType {
  return isValidB2BRateType(value) ? value : "USD";
}

export function getB2BRateMeta(rateType: B2BRateType): B2BRateOptionMeta {
  return (
    B2B_RATE_OPTIONS.find((opt) => opt.value === rateType) ??
    B2B_RATE_OPTIONS[0]
  );
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function resolveB2BRateValue(
  rateType: B2BRateType,
  snapshot: Pick<
    B2BRateSnapshot,
    "tasaBcv" | "tasaBcvEur" | "tasaUsdt" | "customRateBs"
  >,
  overrideCustomRateBs?: number | null
): {
  rateType: B2BRateType;
  rateBs: number;
  rateLabel: string;
  shortLabel: string;
} {
  const safeUsd =
    Number.isFinite(snapshot.tasaBcv) && snapshot.tasaBcv > 0
      ? snapshot.tasaBcv
      : 50;
  const safeEur =
    Number.isFinite(snapshot.tasaBcvEur) && snapshot.tasaBcvEur > 0
      ? snapshot.tasaBcvEur
      : round2(safeUsd * 1.08);
  const safeUsdt =
    Number.isFinite(snapshot.tasaUsdt) && snapshot.tasaUsdt > 0
      ? snapshot.tasaUsdt
      : safeUsd;

  const meta = getB2BRateMeta(rateType);

  let rateBs: number;
  switch (rateType) {
    case "EUR":
      rateBs = round2(safeEur);
      break;
    case "USDT":
      rateBs = round2(safeUsdt);
      break;
    case "AVG_USD_USDT":
      rateBs = round2((safeUsd + safeUsdt) / 2);
      break;
    case "AVG_EUR_USDT":
      rateBs = round2((safeEur + safeUsdt) / 2);
      break;
    case "AVG_USD_EUR":
      rateBs = round2((safeUsd + safeEur) / 2);
      break;
    case "CUSTOM": {
      const candidate =
        overrideCustomRateBs && overrideCustomRateBs > 0
          ? overrideCustomRateBs
          : snapshot.customRateBs && snapshot.customRateBs > 0
          ? snapshot.customRateBs
          : safeUsd;
      rateBs = round2(candidate);
      break;
    }
    case "USD":
    default:
      rateBs = round2(safeUsd);
      break;
  }

  return {
    rateType,
    rateBs,
    rateLabel: meta.label,
    shortLabel: meta.shortLabel,
  };
}

export function formatB2BAppliedRate(order: {
  exchange_rate_bs?: number | null;
  exchange_rate_type?: string | null;
  exchange_rate_label?: string | null;
}): string | null {
  const rateBs = Number(order.exchange_rate_bs || 0);
  if (!Number.isFinite(rateBs) || rateBs <= 0) return null;

  const label =
    order.exchange_rate_label?.trim() ||
    (order.exchange_rate_type
      ? getB2BRateMeta(normalizeB2BRateType(order.exchange_rate_type))
          .shortLabel
      : "BCV $");

  return `${label} · Bs. ${rateBs.toLocaleString("es-VE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
