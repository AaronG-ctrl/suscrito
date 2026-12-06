import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  LAST_ROUTE_COOKIE,
  PERSISTENT_COOKIE_MAX_AGE,
  getRoleHomePath,
  isRememberableWorkspacePath,
  resolvePreferredReturnPath,
} from "@/lib/authRedirect";
import type { UserRole } from "@/types/database";

const PROTECTED_PREFIXES: Array<{ prefix: string; role: UserRole }> = [
  { prefix: "/cliente", role: "cliente" },
  { prefix: "/comprador", role: "comprador" },
  { prefix: "/admin", role: "admin" },
];

const isProduction = process.env.NODE_ENV === "production";

function normalizeCookieOptions(options: CookieOptions): CookieOptions {
  return {
    ...options,
    maxAge: options.maxAge ?? PERSISTENT_COOKIE_MAX_AGE,
    path: options.path ?? "/",
    sameSite: options.sameSite ?? "lax",
    secure: isProduction ? true : options.secure,
  };
}

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });
  let pendingCookies: Array<{
    name: string;
    value: string;
    options: CookieOptions;
  }> = [];

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(
          cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>
        ) {
          pendingCookies = cookiesToSet;
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, normalizeCookieOptions(options))
          );
        },
      },
    }
  );

  function redirectWithCookies(url: URL) {
    const redirectResponse = NextResponse.redirect(url);
    pendingCookies.forEach(({ name, value, options }) => {
      redirectResponse.cookies.set(name, value, normalizeCookieOptions(options));
    });
    return redirectResponse;
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const matchedProtected = PROTECTED_PREFIXES.find(
    (item) => pathname === item.prefix || pathname.startsWith(`${item.prefix}/`)
  );
  const isProtectedBusinessPanel =
    pathname === "/business/panel" || pathname.startsWith("/business/panel/");
  const isAuthPage = pathname === "/login" || pathname === "/registro";
  const isWelcomePage =
    pathname === "/" && request.nextUrl.searchParams.get("welcome") !== "1";

  if (!user && (matchedProtected || isProtectedBusinessPanel)) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("redirect", pathname);
    return redirectWithCookies(loginUrl);
  }

  if (user && isWelcomePage) {
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-suscrito-authenticated", "1");
    const nextWithAuthHeader = NextResponse.next({
      request: { headers: requestHeaders },
    });
    supabaseResponse.cookies.getAll().forEach((cookie) => {
      nextWithAuthHeader.cookies.set(cookie);
    });
    return nextWithAuthHeader;
  }

  if (user && (matchedProtected || isAuthPage)) {
    const { data: profile } = await supabase
      .from("users")
      .select("role")
      .eq("id", user.id)
      .maybeSingle<{ role: UserRole }>();

    const role: UserRole =
      profile?.role ??
      ((user.user_metadata?.role as UserRole | undefined) || "cliente");

    if (isAuthPage) {
      const redirectParam = request.nextUrl.searchParams.get("redirect");
      const savedRoute = request.cookies.get(LAST_ROUTE_COOKIE)?.value ?? null;
      const homeUrl = request.nextUrl.clone();
      homeUrl.pathname = await resolvePreferredReturnPath(
        supabase,
        user.id,
        role,
        redirectParam || savedRoute
      );
      homeUrl.search = "";
      return redirectWithCookies(homeUrl);
    }

    if (matchedProtected && role !== matchedProtected.role && role !== "admin") {
      const homeUrl = request.nextUrl.clone();
      homeUrl.pathname = getRoleHomePath(role);
      homeUrl.search = "";
      return redirectWithCookies(homeUrl);
    }
  }

  if (
    user &&
    isRememberableWorkspacePath(pathname) &&
    request.cookies.get(LAST_ROUTE_COOKIE)?.value !== pathname
  ) {
    supabaseResponse.cookies.set(LAST_ROUTE_COOKIE, pathname, {
      path: "/",
      maxAge: PERSISTENT_COOKIE_MAX_AGE,
      sameSite: "lax",
      secure: isProduction,
    });
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest\\.webmanifest|icons/|api/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
