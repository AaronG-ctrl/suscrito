import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Order, Route, UserRole } from "@/types/database";

const ALLOWED_BUCKETS = new Set(["payment_proofs", "receipts", "shopper_docs"]);
const MAX_FILE_BYTES = 8 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const bucket = String(formData.get("bucket") ?? "").trim();
    const orderId = String(formData.get("orderId") ?? "").trim();
    const routeId = String(formData.get("routeId") ?? "").trim();
    const purpose = String(formData.get("purpose") ?? "").trim();

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Archivo no recibido." },
        { status: 400 }
      );
    }

    if (!ALLOWED_BUCKETS.has(bucket)) {
      return NextResponse.json(
        { error: "Bucket de destino no válido." },
        { status: 400 }
      );
    }

    if (file.size === 0 || file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: "El archivo debe pesar entre 1 byte y 8 MB." },
        { status: 400 }
      );
    }

    const isAllowedMime =
      file.type.startsWith("image/") || file.type === "application/pdf";
    if (!isAllowedMime) {
      return NextResponse.json(
        { error: "Solo se permiten imágenes (PNG, JPG, WEBP) o PDF." },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const { data: profile } = await admin
      .from("users")
      .select("role")
      .eq("id", user.id)
      .maybeSingle<{ role: UserRole }>();

    const role: UserRole =
      profile?.role ??
      ((user.user_metadata?.role as UserRole | undefined) || "cliente");

    const safeName = (file.name || "archivo.jpg").replace(
      /[^a-zA-Z0-9._-]/g,
      "_"
    );
    let destinationPath = "";

    if (bucket === "payment_proofs") {
      if (!orderId) {
        return NextResponse.json(
          { error: "Se requiere orderId para subir comprobante." },
          { status: 400 }
        );
      }

      const { data: order } = await admin
        .from("orders")
        .select("id, client_id")
        .eq("id", orderId)
        .maybeSingle<Pick<Order, "id" | "client_id">>();

      if (!order) {
        return NextResponse.json(
          { error: "Pedido no encontrado." },
          { status: 404 }
        );
      }

      if (role !== "admin" && order.client_id !== user.id) {
        return NextResponse.json(
          { error: "No autorizado para este pedido." },
          { status: 403 }
        );
      }

      destinationPath = `${user.id}/${orderId}/${Date.now()}-${safeName}`;
    } else if (bucket === "receipts") {
      if (role !== "comprador" && role !== "admin") {
        return NextResponse.json(
          { error: "Solo compradores o administradores pueden subir recibos." },
          { status: 403 }
        );
      }

      if (routeId) {
        const { data: route } = await admin
          .from("routes")
          .select("id, shopper_id")
          .eq("id", routeId)
          .maybeSingle<Pick<Route, "id" | "shopper_id">>();

        if (!route) {
          return NextResponse.json(
            { error: "Ruta no encontrada." },
            { status: 404 }
          );
        }

        if (role === "comprador" && route.shopper_id !== user.id) {
          return NextResponse.json(
            { error: "Esta ruta no está asignada a tu cuenta." },
            { status: 403 }
          );
        }
      }

      const prefix =
        purpose === "no_show" && orderId
          ? `no-show-${orderId}`
          : `route-${routeId || "general"}`;
      destinationPath = `${user.id}/${prefix}/${Date.now()}-${safeName}`;
    } else if (bucket === "shopper_docs") {
      if (purpose === "binance_qr") {
        if (role !== "admin") {
          return NextResponse.json(
            { error: "Solo administradores pueden subir el QR de Binance." },
            { status: 403 }
          );
        }
        destinationPath = `config/binance-qr-${Date.now()}-${safeName}`;
      } else {
        if (role !== "comprador" && role !== "admin") {
          return NextResponse.json(
            { error: "Solo compradores o administradores pueden subir documentos." },
            { status: 403 }
          );
        }
        destinationPath = `${user.id}/docs/${Date.now()}-${safeName}`;
      }
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const { error: uploadErr } = await admin.storage
      .from(bucket)
      .upload(destinationPath, buffer, {
        contentType: file.type || "application/octet-stream",
        upsert: true,
      });

    if (uploadErr) {
      return NextResponse.json(
        { error: `Error guardando archivo: ${uploadErr.message}` },
        { status: 500 }
      );
    }

    const { data: signed } = await admin.storage
      .from(bucket)
      .createSignedUrl(destinationPath, 3600);

    return NextResponse.json({
      ok: true,
      path: destinationPath,
      signedUrl: signed?.signedUrl ?? null,
    });
  } catch (error) {
    console.error("[API /storage/upload]", error);
    return NextResponse.json(
      { error: "Error inesperado subiendo archivo." },
      { status: 500 }
    );
  }
}
