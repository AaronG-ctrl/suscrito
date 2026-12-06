import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

const DOLAR_API_OFICIAL_URL = "https://ve.dolarapi.com/v1/dolares/oficial";

function getCaracasDateString(date: Date = new Date()): string {
  const caracasMs = date.getTime() - 4 * 60 * 60 * 1000;
  return new Date(caracasMs).toISOString().slice(0, 10);
}

export async function getLiveBcvRate(options?: {
  forceRefresh?: boolean;
}): Promise<{
  tasaBcv: number;
  updatedAt: string | null;
  syncedNow: boolean;
}> {
  const admin = createAdminClient();
  const { data: row } = await admin
    .from("system_config")
    .select("value, updated_at")
    .eq("key", "tasa_bcv_bs")
    .maybeSingle<{ value: string; updated_at: string | null }>();

  const currentVal = Number(row?.value);
  const hasValidCurrent = Number.isFinite(currentVal) && currentVal > 60;
  const todayCaracas = getCaracasDateString();
  const rowDayCaracas = row?.updated_at
    ? getCaracasDateString(new Date(row.updated_at))
    : null;

  const needsSync =
    Boolean(options?.forceRefresh) ||
    !hasValidCurrent ||
    rowDayCaracas !== todayCaracas;

  if (!needsSync && hasValidCurrent) {
    return {
      tasaBcv: currentVal,
      updatedAt: row?.updated_at ?? null,
      syncedNow: false,
    };
  }

  try {
    const response = await fetch(DOLAR_API_OFICIAL_URL, {
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
    });

    if (response.ok) {
      const payload = (await response.json()) as {
        promedio?: number;
        fechaActualizacion?: string;
      };
      const oficial = Number(payload.promedio);

      if (Number.isFinite(oficial) && oficial > 0) {
        const rounded = Math.round(oficial * 100) / 100;
        const nowIso = new Date().toISOString();

        await admin.from("system_config").upsert(
          {
            key: "tasa_bcv_bs",
            value: rounded.toFixed(2),
            updated_at: nowIso,
          },
          { onConflict: "key" }
        );

        return {
          tasaBcv: rounded,
          updatedAt: nowIso,
          syncedNow: true,
        };
      }
    }
  } catch (err) {
    console.warn("[Suscrito][BCV Sync Warning]", err);
  }

  return {
    tasaBcv: Number.isFinite(currentVal) && currentVal > 0 ? currentVal : 50,
    updatedAt: row?.updated_at ?? null,
    syncedNow: false,
  };
}
