import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { UserRole } from "@/types/database";

const ALLOWED_BUCKETS = new Set(["payment_proofs", "receipts", "shopper_docs"]);

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }

    const body = (await request.json()) as { bucket?: string; path?: string };
    const bucket = body.bucket?.trim() ?? "";
    const path = body.path?.trim() ?? "";

    if (!ALLOWED_BUCKETS.has(bucket) || !path || path.includes("..")) {
      return NextResponse.json({ error: "Parámetros inválidos" }, { status: 400 });
    }

    const { data: profile } = await supabase
      .from("users")
      .select("role")
      .eq("id", user.id)
      .maybeSingle<{ role: UserRole }>();

    const role: UserRole =
      profile?.role ??
      ((user.user_metadata?.role as UserRole | undefined) || "cliente");

    let allowed = false;

    if (role === "admin") {
      allowed = true;
    } else if (role === "cliente") {
      if (bucket === "payment_proofs" && path.startsWith(`${user.id}/`)) {
        allowed = true;
      } else {
        const { data: orderMatch } = await supabase
          .from("orders")
          .select("id")
          .eq("client_id", user.id)
          .or(`payment_proof_url.eq.${path},no_show_photo_url.eq.${path}`)
          .limit(1)
          .maybeSingle<{ id: string }>();
        allowed = Boolean(orderMatch);
      }
    } else if (role === "comprador") {
      if (
        (bucket === "receipts" || bucket === "shopper_docs") &&
        path.startsWith(`${user.id}/`)
      ) {
        allowed = true;
      }
    }

    if (!allowed) {
      return NextResponse.json({ error: "Acceso denegado" }, { status: 403 });
    }

    const admin = createAdminClient();
    const { data, error } = await admin.storage
      .from(bucket)
      .createSignedUrl(path, 3600);

    if (error || !data?.signedUrl) {
      return NextResponse.json(
        { error: error?.message || "No se pudo firmar la URL" },
        { status: 404 }
      );
    }

    return NextResponse.json({ signedUrl: data.signedUrl });
  } catch (error) {
    console.error("[API /storage/signed-url]", error);
    return NextResponse.json(
      { error: "Error generando URL firmada" },
      { status: 500 }
    );
  }
}
