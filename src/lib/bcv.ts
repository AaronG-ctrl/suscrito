import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { B2BRateSnapshot } from "@/lib/b2bRates";

const DOLAR_API_OFICIAL_URL = "https://ve.dolarapi.com/v1/dolares/oficial";
const EURO_API_OFICIAL_URL = "https://ve.dolarapi.com/v1/euros/oficial";
const DOLAR_API_PARALELO_URL = "https://ve.dolarapi.com/v1/dolares/paralelo";

export type B2BRateCurrency = "USD" | "EUR";

function getCaracasDateString(date: Date = new Date()): string {
  const caracasMs = date.getTime() - 4 * 60 * 60 * 1000;
  return new Date(caracasMs).toISOString().slice(0, 10);
}

async function fetchOfficialRate(url: string): Promise<number | null> {
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
    });

    if (!response.ok) return null;

    const payload = (await response.json()) as { promedio?: number };
    const oficial = Number(payload.promedio);
    if (!Number.isFinite(oficial) || oficial <= 0) return null;

    return Math.round(oficial * 100) / 100;
  } catch (err) {
    console.warn("[Suscrito][BCV Sync Warning]", url, err);
    return null;
  }
}

export async function getB2BRatePreference(): Promise<B2BRateCurrency> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("system_config")
    .select("value")
    .eq("key", "b2b_rate_mode")
    .maybeSingle<{ value: string }>();

  return data?.value === "EUR" ? "EUR" : "USD";
}

export async function getLiveBcvRate(options?: {
  forceRefresh?: boolean;
}): Promise<{
  tasaBcv: number;
  tasaBcvEur: number;
  updatedAt: string | null;
  syncedNow: boolean;
}> {
  const admin = createAdminClient();
  const { data: rows } = await admin
    .from("system_config")
    .select("key, value, updated_at")
    .in("key", ["tasa_bcv_bs", "tasa_bcv_eur_bs"]);

  const usdRow = rows?.find((r) => r.key === "tasa_bcv_bs");
  const eurRow = rows?.find((r) => r.key === "tasa_bcv_eur_bs");

  const currentUsd = Number(usdRow?.value);
  const currentEur = Number(eurRow?.value);
  const hasValidUsd = Number.isFinite(currentUsd) && currentUsd > 60;
  const hasValidEur = Number.isFinite(currentEur) && currentEur > 60;

  const todayCaracas = getCaracasDateString();
  const usdDay = usdRow?.updated_at
    ? getCaracasDateString(new Date(usdRow.updated_at))
    : null;
  const eurDay = eurRow?.updated_at
    ? getCaracasDateString(new Date(eurRow.updated_at))
    : null;

  const needsSync =
    Boolean(options?.forceRefresh) ||
    !hasValidUsd ||
    !hasValidEur ||
    usdDay !== todayCaracas ||
    eurDay !== todayCaracas;

  if (!needsSync && hasValidUsd && hasValidEur) {
    return {
      tasaBcv: currentUsd,
      tasaBcvEur: currentEur,
      updatedAt: usdRow?.updated_at ?? eurRow?.updated_at ?? null,
      syncedNow: false,
    };
  }

  const [freshUsd, freshEur] = await Promise.all([
    fetchOfficialRate(DOLAR_API_OFICIAL_URL),
    fetchOfficialRate(EURO_API_OFICIAL_URL),
  ]);

  const nowIso = new Date().toISOString();
  const upserts: Array<{ key: string; value: string; updated_at: string }> = [];

  if (freshUsd !== null) {
    upserts.push({
      key: "tasa_bcv_bs",
      value: freshUsd.toFixed(2),
      updated_at: nowIso,
    });
  }
  if (freshEur !== null) {
    upserts.push({
      key: "tasa_bcv_eur_bs",
      value: freshEur.toFixed(2),
      updated_at: nowIso,
    });
  }

  if (upserts.length > 0) {
    await admin.from("system_config").upsert(upserts, { onConflict: "key" });
  }

  const finalUsd =
    freshUsd ?? (Number.isFinite(currentUsd) && currentUsd > 0 ? currentUsd : 50);
  const finalEur =
    freshEur ??
    (Number.isFinite(currentEur) && currentEur > 0
      ? currentEur
      : Math.round(finalUsd * 1.08 * 100) / 100);

  return {
    tasaBcv: finalUsd,
    tasaBcvEur: finalEur,
    updatedAt: upserts.length > 0 ? nowIso : usdRow?.updated_at ?? null,
    syncedNow: upserts.length > 0,
  };
}

export async function getB2BRateSnapshot(options?: {
  forceRefresh?: boolean;
  syncUsdtFromApi?: boolean;
}): Promise<B2BRateSnapshot & { syncedNow: boolean }> {
  const admin = createAdminClient();
  const { data: rows } = await admin
    .from("system_config")
    .select("key, value, updated_at")
    .in("key", [
      "tasa_bcv_bs",
      "tasa_bcv_eur_bs",
      "tasa_usdt_bs",
      "tasa_usdt_manual_override",
      "b2b_custom_rate_bs",
      "b2b_show_catalog_prices",
    ]);

  const byKey = new Map((rows ?? []).map((r) => [r.key, r]));
  const usdRow = byKey.get("tasa_bcv_bs");
  const eurRow = byKey.get("tasa_bcv_eur_bs");
  const usdtRow = byKey.get("tasa_usdt_bs");
  const usdtManualRow = byKey.get("tasa_usdt_manual_override");
  const customRow = byKey.get("b2b_custom_rate_bs");
  const showPricesRow = byKey.get("b2b_show_catalog_prices");

  const currentUsd = Number(usdRow?.value);
  const currentEur = Number(eurRow?.value);
  const currentUsdt = Number(usdtRow?.value);
  const currentCustom = Number(customRow?.value);

  const hasValidUsd = Number.isFinite(currentUsd) && currentUsd > 60;
  const hasValidEur = Number.isFinite(currentEur) && currentEur > 60;
  const hasValidUsdt = Number.isFinite(currentUsdt) && currentUsdt > 60;
  const isUsdtManual = usdtManualRow?.value === "true";

  const todayCaracas = getCaracasDateString();
  const usdDay = usdRow?.updated_at
    ? getCaracasDateString(new Date(usdRow.updated_at))
    : null;
  const eurDay = eurRow?.updated_at
    ? getCaracasDateString(new Date(eurRow.updated_at))
    : null;
  const usdtDay = usdtRow?.updated_at
    ? getCaracasDateString(new Date(usdtRow.updated_at))
    : null;

  const needsBcvSync =
    Boolean(options?.forceRefresh) ||
    !hasValidUsd ||
    !hasValidEur ||
    usdDay !== todayCaracas ||
    eurDay !== todayCaracas;

  const needsUsdtSync =
    Boolean(options?.syncUsdtFromApi) ||
    (!isUsdtManual &&
      (Boolean(options?.forceRefresh) ||
        !hasValidUsdt ||
        usdtDay !== todayCaracas));

  const [freshUsd, freshEur, freshUsdt] = await Promise.all([
    needsBcvSync ? fetchOfficialRate(DOLAR_API_OFICIAL_URL) : Promise.resolve(null),
    needsBcvSync ? fetchOfficialRate(EURO_API_OFICIAL_URL) : Promise.resolve(null),
    needsUsdtSync ? fetchOfficialRate(DOLAR_API_PARALELO_URL) : Promise.resolve(null),
  ]);

  const nowIso = new Date().toISOString();
  const upserts: Array<{ key: string; value: string; updated_at: string }> = [];

  if (freshUsd !== null) {
    upserts.push({ key: "tasa_bcv_bs", value: freshUsd.toFixed(2), updated_at: nowIso });
  }
  if (freshEur !== null) {
    upserts.push({ key: "tasa_bcv_eur_bs", value: freshEur.toFixed(2), updated_at: nowIso });
  }
  if (freshUsdt !== null) {
    upserts.push({ key: "tasa_usdt_bs", value: freshUsdt.toFixed(2), updated_at: nowIso });
    if (options?.syncUsdtFromApi && isUsdtManual) {
      upserts.push({ key: "tasa_usdt_manual_override", value: "false", updated_at: nowIso });
    }
  }

  if (upserts.length > 0) {
    await admin.from("system_config").upsert(upserts, { onConflict: "key" });
  }

  const finalUsd =
    freshUsd ?? (Number.isFinite(currentUsd) && currentUsd > 0 ? currentUsd : 50);
  const finalEur =
    freshEur ??
    (Number.isFinite(currentEur) && currentEur > 0
      ? currentEur
      : Math.round(finalUsd * 1.08 * 100) / 100);
  const finalUsdt =
    freshUsdt ??
    (Number.isFinite(currentUsdt) && currentUsdt > 0 ? currentUsdt : finalUsd);

  return {
    tasaBcv: finalUsd,
    tasaBcvEur: finalEur,
    tasaUsdt: finalUsdt,
    tasaUsdtIsManual:
      options?.syncUsdtFromApi && freshUsdt !== null ? false : isUsdtManual,
    customRateBs:
      Number.isFinite(currentCustom) && currentCustom > 0 ? currentCustom : null,
    showCatalogPrices: showPricesRow?.value === "true",
    updatedAt:
      upserts.length > 0
        ? nowIso
        : usdRow?.updated_at ?? usdtRow?.updated_at ?? null,
    syncedNow: upserts.length > 0,
  };
}
