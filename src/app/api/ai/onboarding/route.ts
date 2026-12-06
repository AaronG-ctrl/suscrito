import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { generateOnboardingPlan } from "@/lib/ai/gemini";
import type { OnboardingInput } from "@/types/domain";

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }

    const body = (await request.json()) as Partial<OnboardingInput>;

    const profileType = body.profile_type === "comercio" ? "comercio" : "hogar";
    const peopleCount = Number(body.people_count);
    if (!Number.isInteger(peopleCount) || peopleCount < 1 || peopleCount > 50) {
      return NextResponse.json(
        { error: "people_count debe ser un entero entre 1 y 50" },
        { status: 400 }
      );
    }

    const input: OnboardingInput = {
      profile_type: profileType,
      people_count: peopleCount,
      has_own_bottles: Boolean(body.has_own_bottles),
      has_elevator: Boolean(body.has_elevator),
      preferred_slot:
        typeof body.preferred_slot === "string" && body.preferred_slot.trim()
          ? body.preferred_slot.trim()
          : "Viernes 8:00 AM – 11:00 AM",
    };

    const result = await generateOnboardingPlan(input);
    return NextResponse.json(result);
  } catch (error) {
    console.error("[API /ai/onboarding]", error);
    return NextResponse.json(
      { error: "Error procesando el plan de onboarding" },
      { status: 500 }
    );
  }
}
