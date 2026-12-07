import { NextResponse } from "next/server";
import { precheckPaymentProofImage } from "@/lib/ai/gemini";
import {
  isValidB2BRateType,
  resolveB2BRateValue,
} from "@/lib/b2bRates";
import { getB2BRateSnapshot } from "@/lib/bcv";
import { getDefaultB2BSupplier, getUserB2BContext } from "@/lib/business";
import { roundMoney, usdToBs } from "@/lib/pricing";
import { createAdminClient } from "@/lib/supabase/admin";
import type { PaymentProofPrecheckResult } from "@/types/domain";

const MAX_FILE_BYTES = 8 * 1024 * 1024;
const BUCKET_NAME = "payment_proofs";

export async function POST(request: Request) {
  try {
    const supplier = await getDefaultB2BSupplier();
    if (!supplier) {
      return NextResponse.json(
        { error: "Proveedor no disponible." },
        { status: 404 }
      );
    }

    const context = await getUserB2BContext(supplier.id);
    if (!context.clientProfile) {
      return NextResponse.json(
        { error: "No autorizado. Accede con tu enlace o cuenta de comercio." },
        { status: 401 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const amountUsdRaw = Number(formData.get("amountUsd") ?? 0);
    const rateTypeRaw = String(formData.get("rateType") ?? "").trim();
    const customRateRaw = Number(formData.get("customRateBs") ?? 0);

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Selecciona un comprobante válido." },
        { status: 400 }
      );
    }

    if (file.size === 0 || file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: "El comprobante debe pesar entre 1 byte y 8 MB." },
        { status: 400 }
      );
    }

    const isImage = file.type.startsWith("image/");
    const isPdf = file.type === "application/pdf";
    if (!isImage && !isPdf) {
      return NextResponse.json(
        { error: "Solo se permiten imágenes (PNG, JPG, WEBP) o PDF." },
        { status: 400 }
      );
    }

    const safeName = (file.name || "comprobante.jpg").replace(
      /[^a-zA-Z0-9._-]/g,
      "_"
    );
    const destinationPath = `b2b/${supplier.id}/${context.clientProfile.id}/${Date.now()}-${safeName}`;

    const admin = createAdminClient();
    const buffer = Buffer.from(await file.arrayBuffer());

    const { error: uploadErr } = await admin.storage
      .from(BUCKET_NAME)
      .upload(destinationPath, buffer, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadErr) {
      return NextResponse.json(
        { error: `No se pudo subir el comprobante: ${uploadErr.message}` },
        { status: 500 }
      );
    }

    // Free-tier Gemini AI pre-check (non-blocking; falls back to manual review if unconfigured or error)
    let precheck: PaymentProofPrecheckResult | null = null;
    const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY?.trim());
    const expectedUsd = roundMoney(Number.isFinite(amountUsdRaw) ? amountUsdRaw : 0);

    if (isImage && hasGeminiKey && expectedUsd > 0) {
      try {
        const snapshot = await getB2BRateSnapshot();
        const chosenRateType = isValidB2BRateType(rateTypeRaw)
          ? rateTypeRaw
          : isValidB2BRateType(context.clientProfile.preferred_rate_type)
          ? context.clientProfile.preferred_rate_type
          : "USD";
        const resolved = resolveB2BRateValue(
          chosenRateType,
          snapshot,
          Number.isFinite(customRateRaw) && customRateRaw > 0
            ? customRateRaw
            : context.clientProfile.custom_rate_bs
        );
        const expectedBs = usdToBs(expectedUsd, resolved.rateBs);

        precheck = await precheckPaymentProofImage({
          imageBase64: buffer.toString("base64"),
          mimeType: file.type || "image/jpeg",
          context: {
            expected_amount_usd: expectedUsd,
            expected_amount_bs: expectedBs,
            exchange_rate_bs: resolved.rateBs,
            payment_method: "pago_movil",
          },
        });
      } catch {
        precheck = null;
      }
    }

    return NextResponse.json({
      ok: true,
      proofPath: destinationPath,
      precheck,
    });
  } catch (error) {
    console.error("[API /business/payment-proof POST]", error);
    return NextResponse.json(
      { error: "Error procesando el comprobante de pago." },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const path = String(searchParams.get("path") ?? "").trim();

    if (!path || path.includes("..")) {
      return NextResponse.json({ error: "Ruta inválida." }, { status: 400 });
    }

    const supplier = await getDefaultB2BSupplier();
    if (!supplier) {
      return NextResponse.json(
        { error: "Proveedor no disponible." },
        { status: 404 }
      );
    }

    const context = await getUserB2BContext(supplier.id);
    const isAllowedClient =
      Boolean(context.clientProfile) &&
      path.startsWith(`b2b/${supplier.id}/${context.clientProfile!.id}/`);

    if (!context.canManageSupplier && !isAllowedClient) {
      return NextResponse.json({ error: "No autorizado." }, { status: 403 });
    }

    const admin = createAdminClient();
    const { data, error } = await admin.storage
      .from(BUCKET_NAME)
      .createSignedUrl(path, 600);

    if (error || !data?.signedUrl) {
      return NextResponse.json(
        { error: "No se pudo obtener el comprobante." },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, signedUrl: data.signedUrl });
  } catch (error) {
    console.error("[API /business/payment-proof GET]", error);
    return NextResponse.json(
      { error: "Error consultando el comprobante." },
      { status: 500 }
    );
  }
}
