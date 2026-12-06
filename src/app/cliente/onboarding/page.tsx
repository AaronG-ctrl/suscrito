import { OnboardingWizard } from "@/components/cliente/OnboardingWizard";
import { getCurrentUserWithProfile } from "@/lib/auth";
import { getLiveBcvRate } from "@/lib/bcv";
import { createClient } from "@/lib/supabase/server";
import type { Product, Subscription, ZoneSlot } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function ClienteOnboardingPage() {
  const current = await getCurrentUserWithProfile();
  const supabase = await createClient();

  const [
    { data: slots },
    { data: products },
    { tasaBcv },
    { data: existingSub },
  ] = await Promise.all([
    supabase
      .from("zones_slots")
      .select("*")
      .eq("active", true)
      .order("day_of_week", { ascending: true })
      .returns<ZoneSlot[]>(),
    supabase
      .from("products")
      .select("*")
      .eq("active", true)
      .returns<Product[]>(),
    getLiveBcvRate(),
    current
      ? supabase
          .from("subscriptions")
          .select("*")
          .eq("client_id", current.userId)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle<Subscription>()
      : Promise.resolve({ data: null }),
  ]);

  const activeProducts = products ?? [];
  const refillProduct =
    activeProducts.find((p) => p.is_swap_item) ?? activeProducts[0] ?? null;
  const containerProduct =
    activeProducts.find((p) => !p.is_swap_item) ?? null;

  return (
    <OnboardingWizard
      profile={current?.profile ?? null}
      zonesSlots={slots ?? []}
      refillProduct={refillProduct}
      containerProduct={containerProduct}
      tasaBcv={tasaBcv}
      existingSubscription={existingSub ?? null}
    />
  );
}
