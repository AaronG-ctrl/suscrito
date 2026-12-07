import { NextResponse, type NextRequest } from "next/server";
import {
  B2B_MAGIC_COOKIE_MAX_AGE,
  B2B_MAGIC_COOKIE_NAME,
  createB2BMagicCookieValue,
} from "@/lib/b2bMagicSession";
import { createAdminClient } from "@/lib/supabase/admin";
import type { B2BClient } from "@/types/business";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const cleanToken = String(token ?? "").trim();

  const targetParam = request.nextUrl.searchParams.get("to");
  const destinationPath =
    targetParam === "cuenta" ? "/business/cuenta" : "/business";

  if (!cleanToken || cleanToken.length < 16) {
    const fallback = request.nextUrl.clone();
    fallback.pathname = "/business";
    fallback.search = "";
    return NextResponse.redirect(fallback);
  }

  const admin = createAdminClient();
  const { data: client } = await admin
    .from("b2b_clients")
    .select("id, supplier_id, access_token, active")
    .eq("access_token", cleanToken)
    .eq("active", true)
    .maybeSingle<
      Pick<B2BClient, "id" | "supplier_id" | "access_token" | "active">
    >();

  if (!client || !client.access_token) {
    const fallback = request.nextUrl.clone();
    fallback.pathname = "/business";
    fallback.search = "";
    return NextResponse.redirect(fallback);
  }

  const redirectUrl = request.nextUrl.clone();
  redirectUrl.pathname = destinationPath;
  redirectUrl.search = "";

  const response = NextResponse.redirect(redirectUrl);
  response.cookies.set(
    B2B_MAGIC_COOKIE_NAME,
    createB2BMagicCookieValue({
      clientId: client.id,
      supplierId: client.supplier_id,
      accessToken: client.access_token,
    }),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: B2B_MAGIC_COOKIE_MAX_AGE,
    }
  );

  return response;
}
