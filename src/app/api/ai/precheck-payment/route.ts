import { NextResponse } from "next/server";
import { precheckPaymentProofImage } from "@/lib/ai/gemini";
import { getLiveBcvRate } from "@/lib/bcv";
import { usdToBs } from "@/lib/pricing";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Order } from "@/types/database";

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }

    const body = (await request.json()) as {
      orderId?: string;
      paymentProofPath?: string;
      imageBase64?: string;
      mimeType?: string;
      paymentMethod?: "pago_movil" | "binance";
    };

    if (!body.orderId || !body.paymentProofPath || !body.imageBase64) {
      return NextResponse.json(
        { error: "Faltan datos para pre-revisar el comprobante." },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const { data: order } = await admin
      .from("orders")
      .select("*")
      .eq("id", body.orderId)
      .maybeSingle<Order>();

    if (!order) {
      return NextResponse.json({ error: "Pedido no encontrado." }, { status: 404 });
    }

    if (order.client_id !== user.id) {
      return NextResponse.json({ error: "Acceso denegado." }, { status: 403 });
    }

    const { tasaBcv } = await getLiveBcvRate();
    const rate = Number(order.exchange_rate_bs || tasaBcv);
    const expectedUsd = Number(order.total_amount_usd);
    const expectedBs = usdToBs(expectedUsd, rate);

    const precheck = await precheckPaymentProofImage({
      imageBase64: body.imageBase64,
      mimeType: body.mimeType || "image/jpeg",
      context: {
        expected_amount_usd: expectedUsd,
        expected_amount_bs: expectedBs,
        exchange_rate_bs: rate,
        payment_method:
          body.paymentMethod === "binance" ? "binance" : "pago_movil",
      },
    });

    await admin.from("receipt_validations").insert({
      order_id: order.id,
      route_id: null,
      receipt_image_url: body.paymentProofPath,
      ocr_extracted_json: precheck as unknown as Record<string, unknown>,
      expected_total_usd: expectedUsd,
      actual_total_usd: precheck.amount_detected_usd,
      variance_pct: precheck.variance_pct,
      validation_status: precheck.precheck_status,
    });

    return NextResponse.json({ ok: true, precheck });
  } catch (error) {
    console.error("[API /ai/precheck-payment]", error);
    return NextResponse.json(
      { error: "Error en la pre-revisión del comprobante." },
      { status: 500 }
    );
  }
}
