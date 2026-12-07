import { cookies, headers } from "next/headers";
import { WelcomeFlow } from "@/components/landing/WelcomeFlow";
import { LAST_ROUTE_COOKIE, resolveUserHomePath } from "@/lib/authRedirect";
import { createClient } from "@/lib/supabase/server";

export default async function HomePage() {
  const headerStore = await headers();
  const autoRedirect = headerStore.get("x-suscrito-authenticated") === "1";

  let initialRedirectPath: string | null = null;
  if (autoRedirect) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const cookieStore = await cookies();
      const savedRoute = cookieStore.get(LAST_ROUTE_COOKIE)?.value ?? null;
      initialRedirectPath = await resolveUserHomePath(
        supabase,
        user,
        savedRoute
      );
    }
  }

  const isBusiness = Boolean(initialRedirectPath?.startsWith("/business"));

  return (
    <WelcomeFlow
      autoRedirect={autoRedirect}
      isBusiness={isBusiness}
      initialRedirectPath={initialRedirectPath}
    />
  );
}
