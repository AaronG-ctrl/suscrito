import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { UserRole } from "@/types/database";

function getRoleHome(role: string | null | undefined): string {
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

const PROTECTED_PREFIXES: Array<{ prefix: string; role: UserRole }> = [
  { prefix: "/cliente", role: "cliente" },
  { prefix: "/comprador", role: "comprador" },
  { prefix: "/admin", role: "admin" },
];

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const matchedProtected = PROTECTED_PREFIXES.find((item) =>
    pathname === item.prefix || pathname.startsWith(`${item.prefix}/`)
  );
  const isProtectedBusinessPanel =
    pathname === "/business/panel" || pathname.startsWith("/business/panel/");
  const isAuthPage = pathname === "/login" || pathname === "/registro";

  if (!user && (matchedProtected || isProtectedBusinessPanel)) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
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
      const homeUrl = request.nextUrl.clone();
      homeUrl.pathname = getRoleHome(role);
      homeUrl.search = "";
      return NextResponse.redirect(homeUrl);
    }

    if (matchedProtected && role !== matchedProtected.role && role !== "admin") {
      const homeUrl = request.nextUrl.clone();
      homeUrl.pathname = getRoleHome(role);
      homeUrl.search = "";
      return NextResponse.redirect(homeUrl);
    }
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest\\.webmanifest|icons/|api/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
