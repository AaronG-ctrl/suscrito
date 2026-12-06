import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  LAST_ROUTE_COOKIE,
  resolvePreferredReturnPath,
} from "@/lib/authRedirect";
import { createClient } from "@/lib/supabase/server";
import type { UserRole } from "@/types/database";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ path: null }, { status: 200 });
  }

  const { data: profile } = await supabase
    .from("users")
    .select("role")
    .eq("id", user.id)
    .maybeSingle<{ role: UserRole }>();

  const role: UserRole =
    profile?.role ??
    ((user.user_metadata?.role as UserRole | undefined) || "cliente");

  const cookieStore = await cookies();
  const savedRoute = cookieStore.get(LAST_ROUTE_COOKIE)?.value ?? null;
  const path = await resolvePreferredReturnPath(
    supabase,
    user.id,
    role,
    savedRoute
  );

  return NextResponse.json({ path }, { status: 200 });
}
