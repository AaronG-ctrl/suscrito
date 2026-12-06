import { createClient } from "@/lib/supabase/server";
import type { UserProfile, UserRole } from "@/types/database";

export function getRoleHomePath(role: UserRole | string | null | undefined): string {
  switch (role) {
    case "admin":
      return "/admin/dashboard";
    case "comprador":
      return "/comprador/dashboard";
    case "cliente":
    default:
      return "/cliente/dashboard";
  }
}

export async function getCurrentUserWithProfile(): Promise<{
  userId: string;
  email: string | null;
  profile: UserProfile | null;
} | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: profile } = await supabase
    .from("users")
    .select("*")
    .eq("id", user.id)
    .maybeSingle<UserProfile>();

  return {
    userId: user.id,
    email: user.email ?? null,
    profile: profile ?? null,
  };
}
