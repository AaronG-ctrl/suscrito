import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { getUserB2BContext } from "@/lib/business";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

function getExtensionFromMime(mime: string): string {
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  return "jpg";
}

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
    const productId = String(formData.get("productId") ?? "").trim();
    const supplierId = String(formData.get("supplierId") ?? "").trim();

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Imagen no recibida." },
        { status: 400 }
      );
    }

    if (!productId || !supplierId) {
      return NextResponse.json(
        { error: "Faltan productId o supplierId." },
        { status: 400 }
      );
    }

    const context = await getUserB2BContext(supplierId);
    if (!context.canManageSupplier) {
      return NextResponse.json(
        { error: "No autorizado para gestionar este catálogo." },
        { status: 403 }
      );
    }

    if (file.size === 0 || file.size > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        { error: "La imagen debe pesar entre 1 byte y 5 MB." },
        { status: 400 }
      );
    }

    if (!ALLOWED_MIME.has(file.type)) {
      return NextResponse.json(
        { error: "Formato inválido. Usa JPG, PNG o WebP." },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const { data: product } = await admin
      .from("b2b_products")
      .select("id, supplier_id")
      .eq("id", productId)
      .eq("supplier_id", supplierId)
      .maybeSingle<{ id: string; supplier_id: string }>();

    if (!product) {
      return NextResponse.json(
        { error: "Producto no encontrado para este proveedor." },
        { status: 404 }
      );
    }

    const ext = getExtensionFromMime(file.type);
    const objectPath = `${supplierId}/${productId}-${Date.now()}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const { error: uploadErr } = await admin.storage
      .from("b2b_product_images")
      .upload(objectPath, buffer, {
        contentType: file.type,
        upsert: true,
      });

    if (uploadErr) {
      return NextResponse.json(
        { error: `Error subiendo imagen: ${uploadErr.message}` },
        { status: 500 }
      );
    }

    const { data: publicData } = admin.storage
      .from("b2b_product_images")
      .getPublicUrl(objectPath);

    const imageUrl = publicData.publicUrl;

    const { error: updateErr } = await admin
      .from("b2b_products")
      .update({
        image_url: imageUrl,
        updated_at: new Date().toISOString(),
      })
      .eq("id", productId)
      .eq("supplier_id", supplierId);

    if (updateErr) {
      return NextResponse.json(
        { error: `Imagen subida pero falló al guardar URL: ${updateErr.message}` },
        { status: 500 }
      );
    }

    revalidatePath("/business");
    revalidatePath("/business/panel");

    return NextResponse.json({
      ok: true,
      imageUrl,
    });
  } catch (err) {
    console.error("[API /api/business/product-image]", err);
    return NextResponse.json(
      { error: "Error inesperado subiendo imagen." },
      { status: 500 }
    );
  }
}
