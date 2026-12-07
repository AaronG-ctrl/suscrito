import { cookies, headers } from "next/headers";
import { WelcomeFlow } from "@/components/landing/WelcomeFlow";
import { LAST_ROUTE_COOKIE, resolveUserHomePath } from "@/lib/authRedirect";
import { createClient } from "@/lib/supabase/server";

interface HomePageProps {
  searchParams: Promise<{
    switch?: string;
    to?: string;
    welcome?: string;
  }>;
}

function sanitizeInternalPath(raw?: string | null): string | null {
  const trimmed = raw?.trim();
  if (!trimmed || !trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return null;
  }
  return trimmed;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const params = await searchParams;
  const switchMode =
    params.switch === "business" || params.switch === "hogar"
      ? params.switch
      : null;

  if (switchMode) {
    const isBusiness = switchMode === "business";
    const targetTo =
      sanitizeInternalPath(params.to) ??
      (isBusiness ? "/business" : "/?welcome=1");

    return (
      <WelcomeFlow
        key={`switch-${switchMode}-${targetTo}`}
        autoRedirect
        isBusiness={isBusiness}
        initialRedirectPath={targetTo}
        redirectDelayMs={1850}
      />
    );
  }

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
      key={isBusiness ? "home-business" : "home-hogar"}
      autoRedirect={autoRedirect}
      isBusiness={isBusiness}
      initialRedirectPath={initialRedirectPath}
      redirectDelayMs={autoRedirect ? 1650 : 0}
    />
  );
}
