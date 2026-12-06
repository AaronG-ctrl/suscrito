import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { PERSISTENT_COOKIE_MAX_AGE } from "@/lib/authRedirect";

export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, {
                ...options,
                maxAge: options.maxAge ?? PERSISTENT_COOKIE_MAX_AGE,
                path: options.path ?? "/",
                sameSite: options.sameSite ?? "lax",
                secure:
                  process.env.NODE_ENV === "production" ? true : options.secure,
              });
            });
          } catch {
            // Ignored when called from a Server Component where cookies are read-only
          }
        },
      },
    }
  );
}
