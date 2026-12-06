import { NextResponse } from "next/server";
import { resolveAuthenticatedHomePath } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { UserRole } from "@/types/database";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error && data.user) {
      const { data: profile } = await supabase
        .from("users")
        .select("role")
        .eq("id", data.user.id)
        .maybeSingle<{ role: UserRole }>();

      const role =
        profile?.role ??
        ((data.user.user_metadata?.role as UserRole | undefined) || "cliente");

      const targetPath = await resolveAuthenticatedHomePath(
        supabase,
        data.user.id,
        role
      );

      return NextResponse.redirect(`${origin}${targetPath}`);
    }
  }

  return NextResponse.redirect(`${origin}/login`);
}
