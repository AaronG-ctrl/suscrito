import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { LAST_ROUTE_COOKIE, resolveUserHomePath } from "@/lib/authRedirect";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ path: null }, { status: 200 });
  }

  const cookieStore = await cookies();
  const savedRoute = cookieStore.get(LAST_ROUTE_COOKIE)?.value ?? null;
  const path = await resolveUserHomePath(supabase, user, savedRoute);

  return NextResponse.json({ path }, { status: 200 });
}
