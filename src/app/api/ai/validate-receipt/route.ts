import { NextResponse } from "next/server";
import { validateReceiptImage } from "@/lib/ai/gemini";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { ReceiptValidation, Route, UserRole } from "@/types/database";
import type { ReceiptOcrContext } from "@/types/domain";

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }

    const { data: profile } = await supabase
      .from("users")
      .select("role")
      .eq("id", user.id)
      .maybeSingle<{ role: UserRole }>();

    const role: UserRole =
      profile?.role ??
      ((user.user_metadata?.role as UserRole | undefined) || "cliente");

    if (role !== "comprador" && role !== "admin") {
      return NextResponse.json({ error: "Acceso denegado" }, { status: 403 });
    }

    const body = (await request.json()) as {
      routeId?: string;
      orderId?: string | null;
      receiptImagePath?: string;
      imageBase64?: string;
      mimeType?: string;
      expectedTotalUsd?: number;
      expectedBottlesQty?: number;
      category?: "agua" | "despensa" | "limpieza";
      exchangeRateBs?: number;
    };

    if (
      !body.routeId ||
      !body.receiptImagePath ||
      !body.imageBase64 ||
      typeof body.expectedTotalUsd !== "number"
    ) {
      return NextResponse.json(
        { error: "Faltan parámetros requeridos para validar la factura." },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const { data: route } = await admin
      .from("routes")
      .select("*")
      .eq("id", body.routeId)
      .maybeSingle<Route>();

    if (!route) {
      return NextResponse.json({ error: "Ruta no encontrada." }, { status: 404 });
    }

    if (role === "comprador" && route.shopper_id !== user.id) {
      return NextResponse.json(
        { error: "Esta ruta no está asignada a tu cuenta." },
        { status: 403 }
      );
    }

    let exchangeRateBs = Number(body.exchangeRateBs);
    if (!Number.isFinite(exchangeRateBs) || exchangeRateBs <= 0) {
      const { data: tasaRow } = await admin
        .from("system_config")
        .select("value")
        .eq("key", "tasa_bcv_bs")
        .maybeSingle<{ value: string }>();
      const parsed = Number(tasaRow?.value);
      exchangeRateBs = Number.isFinite(parsed) && parsed > 0 ? parsed : 50;
    }

    const context: ReceiptOcrContext = {
      expected_total_usd: Number(body.expectedTotalUsd),
      expected_bottles_qty: Math.max(0, Math.round(Number(body.expectedBottlesQty) || 0)),
      category:
        body.category === "despensa" || body.category === "limpieza"
          ? body.category
          : "agua",
      exchange_rate_bs: exchangeRateBs,
    };

    const ocrResult = await validateReceiptImage({
      imageBase64: body.imageBase64,
      mimeType: body.mimeType || "image/jpeg",
      context,
    });

    const { data: validation, error: insertErr } = await admin
      .from("receipt_validations")
      .insert({
        route_id: body.routeId,
        order_id: body.orderId ?? null,
        receipt_image_url: body.receiptImagePath,
        ocr_extracted_json: ocrResult as unknown as Record<string, unknown>,
        expected_total_usd: context.expected_total_usd,
        actual_total_usd: ocrResult.actual_total_usd,
        variance_pct: ocrResult.variance_pct,
        validation_status: ocrResult.validation_status,
      })
      .select("*")
      .single<ReceiptValidation>();

    if (insertErr) {
      return NextResponse.json(
        { error: insertErr.message || "Error guardando validación OCR." },
        { status: 500 }
      );
    }

    if (
      ocrResult.validation_status === "aprobado" &&
      route.status === "planificada"
    ) {
      await admin
        .from("routes")
        .update({ status: "comprando" })
        .eq("id", route.id);
    }

    return NextResponse.json({
      ok: true,
      validation,
      ocrResult,
    });
  } catch (error) {
    console.error("[API /ai/validate-receipt]", error);
    return NextResponse.json(
      { error: "Error procesando auditoría OCR." },
      { status: 500 }
    );
  }
}
