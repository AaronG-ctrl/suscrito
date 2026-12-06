import { createBrowserClient } from "@supabase/ssr";
import { PERSISTENT_COOKIE_MAX_AGE } from "@/lib/authRedirect";

export function createClient() {
  const isHttps =
    typeof window !== "undefined" && window.location.protocol === "https:";
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: {
        maxAge: PERSISTENT_COOKIE_MAX_AGE,
        path: "/",
        sameSite: "lax",
        secure: isHttps,
      },
    }
  );
}
