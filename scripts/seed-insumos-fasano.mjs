import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) {
    throw new Error("No se encontró .env.local en la raíz del proyecto.");
  }
  const raw = fs.readFileSync(envPath, "utf8");
  const env = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let val = trimmed.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    env[key] = val;
  }
  return env;
}

const CATALOG_PRODUCTS = [
  // 01. Envases y contenedores (25)
  { sku: "IF-ENV-001", name: "Bandeja de anime CT-1", category: "Envases y contenedores", presentation: "200 unidades", sale_price_usd: 16.0, sort_order: 10, description: null },
  { sku: "IF-ENV-002", name: "Bandeja de anime CT-2", category: "Envases y contenedores", presentation: "200 unidades", sale_price_usd: 30.0, sort_order: 20, description: null },
  { sku: "IF-ENV-003", name: "Contenedor de anime CT-3", category: "Envases y contenedores", presentation: "200 unidades", sale_price_usd: 38.0, sort_order: 30, description: null },
  { sku: "IF-ENV-004", name: "Contenedor de anime J1", category: "Envases y contenedores", presentation: "200 unidades", sale_price_usd: 18.0, sort_order: 40, description: null },
  { sku: "IF-ENV-005", name: "Contenedor HC-11 transparente", category: "Envases y contenedores", presentation: "200 unidades", sale_price_usd: 28.0, sort_order: 50, description: null },
  { sku: "IF-ENV-006", name: "Contenedor PET-23 negro", category: "Envases y contenedores", presentation: "100 unidades", sale_price_usd: 38.0, sort_order: 60, description: null },
  { sku: "IF-ENV-007", name: "Envase Cierreplus 8 oz", category: "Envases y contenedores", presentation: "200 unidades", sale_price_usd: 18.0, sort_order: 70, description: null },
  { sku: "IF-ENV-008", name: "Envase Cierreplus 16 oz", category: "Envases y contenedores", presentation: "200 unidades", sale_price_usd: 21.0, sort_order: 80, description: null },
  { sku: "IF-ENV-009", name: "Envase Cierreplus 24 oz", category: "Envases y contenedores", presentation: "200 unidades", sale_price_usd: 32.0, sort_order: 90, description: null },
  { sku: "IF-ENV-010", name: "Envase Cierreplus 32 oz", category: "Envases y contenedores", presentation: "200 unidades", sale_price_usd: 37.0, sort_order: 100, description: null },
  { sku: "IF-ENV-011", name: "Envase Cierreplus 500 Alto", category: "Envases y contenedores", presentation: "200 unidades", sale_price_usd: 32.0, sort_order: 110, description: null },
  { sku: "IF-ENV-012", name: "Delipack grande / alto", category: "Envases y contenedores", presentation: "100 unidades", sale_price_usd: 61.0, sort_order: 120, description: null },
  { sku: "IF-ENV-013", name: "Delipack grande / bajo", category: "Envases y contenedores", presentation: "100 unidades", sale_price_usd: 51.0, sort_order: 130, description: null },
  { sku: "IF-ENV-014", name: "Delipack pequeño / alto", category: "Envases y contenedores", presentation: "100 unidades", sale_price_usd: 49.0, sort_order: 140, description: null },
  { sku: "IF-ENV-015", name: "Delipack pequeño / bajo", category: "Envases y contenedores", presentation: "100 unidades", sale_price_usd: 43.0, sort_order: 150, description: null },
  { sku: "IF-ENV-016", name: "Envase bowl salad 16 oz", category: "Envases y contenedores", presentation: "200 unidades", sale_price_usd: 24.0, sort_order: 160, description: null },
  { sku: "IF-ENV-017", name: "Contenedor BIO-KRAFT 500 redondo", category: "Envases y contenedores", presentation: "300 unidades", sale_price_usd: 134.0, sort_order: 170, description: "Ensaladera KRAFT 500 redonda" },
  { sku: "IF-ENV-018", name: "Contenedor BIO-KRAFT 750 redondo", category: "Envases y contenedores", presentation: "300 unidades", sale_price_usd: 138.0, sort_order: 180, description: "Ensaladera KRAFT 750 redonda" },
  { sku: "IF-ENV-019", name: "Envase de aluminio 420", category: "Envases y contenedores", presentation: "500 unidades", sale_price_usd: 59.0, sort_order: 190, description: null },
  { sku: "IF-ENV-020", name: "Envase de aluminio 747", category: "Envases y contenedores", presentation: "500 unidades", sale_price_usd: 87.0, sort_order: 200, description: null },
  { sku: "IF-ENV-021", name: "Envase de aluminio 788", category: "Envases y contenedores", presentation: "500 unidades", sale_price_usd: 94.0, sort_order: 210, description: null },
  { sku: "IF-ENV-022", name: "Envase de aluminio 747 tapa plástica", category: "Envases y contenedores", presentation: "150 unidades", sale_price_usd: 132.0, sort_order: 220, description: null },
  { sku: "IF-ENV-023", name: "Envase de aluminio 788 tapa plástica", category: "Envases y contenedores", presentation: "300 unidades", sale_price_usd: 191.0, sort_order: 230, description: null },
  { sku: "IF-ENV-024", name: "Base sushi 28 cm", category: "Envases y contenedores", presentation: "25 unidades", sale_price_usd: 36.0, sort_order: 240, description: null },
  { sku: "IF-ENV-025", name: "Plato de degustación 4 estaciones Darnel", category: "Envases y contenedores", presentation: "50 unidades", sale_price_usd: 125.0, sort_order: 250, description: null },

  // 02. Tinas, vasos y copas (13)
  { sku: "IF-TIN-001", name: "Tina 1 oz tapa incorporada", category: "Tinas, vasos y copas", presentation: "1000 unidades", sale_price_usd: 31.0, sort_order: 310, description: null },
  { sku: "IF-TIN-002", name: "Tina 2 oz Occidente", category: "Tinas, vasos y copas", presentation: "1000 unidades", sale_price_usd: 39.0, sort_order: 320, description: null },
  { sku: "IF-TIN-003", name: "Tinas 1 oz suflé Maxiplast", category: "Tinas, vasos y copas", presentation: "5000 unidades", sale_price_usd: 125.0, sort_order: 330, description: null },
  { sku: "IF-TIN-004", name: "Tinas 2 oz suflé", category: "Tinas, vasos y copas", presentation: "2500 unidades", sale_price_usd: 85.0, sort_order: 340, description: null },
  { sku: "IF-TIN-005", name: "Tina plástica 4 oz", category: "Tinas, vasos y copas", presentation: "1000 unidades", sale_price_usd: 65.0, sort_order: 350, description: null },
  { sku: "IF-TIN-006", name: "Tina plástica tipo china 8 oz", category: "Tinas, vasos y copas", presentation: "300 unidades", sale_price_usd: 35.0, sort_order: 360, description: null },
  { sku: "IF-TIN-007", name: "Tina plástica tipo china 16 oz", category: "Tinas, vasos y copas", presentation: "300 unidades", sale_price_usd: 48.0, sort_order: 370, description: null },
  { sku: "IF-TIN-008", name: "Tina plástica tipo china 23 oz", category: "Tinas, vasos y copas", presentation: "300 unidades", sale_price_usd: 55.0, sort_order: 380, description: null },
  { sku: "IF-TIN-009", name: "Tina plástica tipo china 32 oz", category: "Tinas, vasos y copas", presentation: "300 unidades", sale_price_usd: 64.0, sort_order: 390, description: null },
  { sku: "IF-TIN-010", name: "Vasos desechables 10 oz", category: "Tinas, vasos y copas", presentation: "20x50 unidades", sale_price_usd: 25.0, sort_order: 400, description: null },
  { sku: "IF-TIN-011", name: "Vasos desechables 12 oz", category: "Tinas, vasos y copas", presentation: "20x50 unidades", sale_price_usd: 31.0, sort_order: 410, description: null },
  { sku: "IF-TIN-012", name: "Vasos desechables 14 oz", category: "Tinas, vasos y copas", presentation: "20x50 unidades", sale_price_usd: 34.0, sort_order: 420, description: null },
  { sku: "IF-TIN-013", name: "Vasos desechables 16 oz", category: "Tinas, vasos y copas", presentation: "20x50 unidades", sale_price_usd: 37.0, sort_order: 430, description: null },

  // 03. Bolsas (8)
  { sku: "IF-BOL-001", name: "Bolsa tobita 30 lts", category: "Bolsas", presentation: "1000 unidades", sale_price_usd: 29.0, sort_order: 510, description: null },
  { sku: "IF-BOL-002", name: "Bolsas para basura 40 kg calibre 14", category: "Bolsas", presentation: "100 unidades", sale_price_usd: 27.0, sort_order: 520, description: null },
  { sku: "IF-BOL-003", name: "Bolsas transparentes 40 kg", category: "Bolsas", presentation: "50 unidades", sale_price_usd: 46.0, sort_order: 530, description: null },
  { sku: "IF-BOL-004", name: "Bolsas plásticas blancas 10 kg", category: "Bolsas", presentation: "1000 unidades", sale_price_usd: 25.0, sort_order: 540, description: null },
  { sku: "IF-BOL-005", name: "Bolsas plásticas blancas 15 kg", category: "Bolsas", presentation: "1000 unidades", sale_price_usd: 29.0, sort_order: 550, description: null },
  { sku: "IF-BOL-006", name: "Bolsas plásticas blancas 20 kg", category: "Bolsas", presentation: "1000 unidades", sale_price_usd: 35.0, sort_order: 560, description: null },
  { sku: "IF-BOL-007", name: "Bolsas de papel 1 kg fuelle", category: "Bolsas", presentation: "1000 unidades", sale_price_usd: 29.0, sort_order: 570, description: "Bolsas de papel tipo panadería" },
  { sku: "IF-BOL-008", name: "Bolsas transparentes 1/4 kg", category: "Bolsas", presentation: "1000 unidades", sale_price_usd: 8.0, sort_order: 580, description: null },

  // 04. Cubiertos, pitillos y complementos (6)
  { sku: "IF-CUB-001", name: "Bulto de cucharillas para postre", category: "Cubiertos, pitillos y complementos", presentation: "1000 unidades", sale_price_usd: 12.0, sort_order: 610, description: null },
  { sku: "IF-CUB-002", name: "Cubiertos blancos a granel", category: "Cubiertos, pitillos y complementos", presentation: "1000 unidades", sale_price_usd: 14.0, sort_order: 620, description: null },
  { sku: "IF-CUB-003", name: "Cubiertos kit 2", category: "Cubiertos, pitillos y complementos", presentation: "150 unidades", sale_price_usd: 14.0, sort_order: 630, description: null },
  { sku: "IF-CUB-004", name: "Pitillo sin envoltura", category: "Cubiertos, pitillos y complementos", presentation: "24x130 unidades", sale_price_usd: 18.0, sort_order: 640, description: null },
  { sku: "IF-CUB-005", name: "Pitillos Selva forrados", category: "Cubiertos, pitillos y complementos", presentation: "500 unidades", sale_price_usd: 9.0, sort_order: 650, description: null },
  { sku: "IF-CUB-006", name: "Tenedores de bambú", category: "Cubiertos, pitillos y complementos", presentation: "5000 unidades", sale_price_usd: 122.0, sort_order: 660, description: null },

  // 05. Servilletas, toallas y papel (4)
  { sku: "IF-SER-001", name: "Servilletas Z pequeña", category: "Servilletas, toallas y papel", presentation: "Bulto de 20x160 unidades", sale_price_usd: 25.0, sort_order: 710, description: null },
  { sku: "IF-SER-002", name: "Toalla intercalada Brilux", category: "Servilletas, toallas y papel", presentation: "12 paquetes", sale_price_usd: 38.0, sort_order: 720, description: "Papel absorbente Brilux" },
  { sku: "IF-SER-003", name: "Toalla de mano Paveca", category: "Servilletas, toallas y papel", presentation: "Bulto de 6 rollos", sale_price_usd: 27.0, sort_order: 730, description: null },
  { sku: "IF-SER-004", name: "Papel higiénico industrial 9 pulgadas", category: "Servilletas, toallas y papel", presentation: "4 rollos grandes", sale_price_usd: 13.0, sort_order: 740, description: null },

  // 06. Empaque, envoltura y protección (7)
  { sku: "IF-EMP-001", name: "Bobina de envoplast", category: "Empaque, envoltura y protección", presentation: "1500 mts", sale_price_usd: 24.0, sort_order: 810, description: null },
  { sku: "IF-EMP-002", name: "Papel de aluminio industrial", category: "Empaque, envoltura y protección", presentation: "80 metros", sale_price_usd: 23.0, sort_order: 820, description: null },
  { sku: "IF-EMP-003", name: "Guantes de nitrilo", category: "Empaque, envoltura y protección", presentation: "Bulto 10x100 unidades", sale_price_usd: 78.0, sort_order: 830, description: null },
  { sku: "IF-EMP-004", name: "Gorros desechables", category: "Empaque, envoltura y protección", presentation: "100 unidades", sale_price_usd: 9.0, sort_order: 840, description: null },
  { sku: "IF-EMP-005", name: "Separador de hamburguesas", category: "Empaque, envoltura y protección", presentation: "500 unidades", sale_price_usd: 12.0, sort_order: 850, description: null },
  { sku: "IF-EMP-006", name: "Rollos térmicos para impresora", category: "Empaque, envoltura y protección", presentation: "60 unidades", sale_price_usd: 42.0, sort_order: 860, description: null },
  { sku: "IF-EMP-007", name: "Rollos térmicos para punto de venta", category: "Empaque, envoltura y protección", presentation: "100 unidades", sale_price_usd: 29.0, sort_order: 870, description: null },

  // 07. Cajas y presentación (3)
  { sku: "IF-CAJ-001", name: "Caja de pizza corrugada 25x25", category: "Cajas y presentación", presentation: "50 unidades", sale_price_usd: 25.0, sort_order: 910, description: null },
  { sku: "IF-CAJ-002", name: "Caja de pizza corrugada 33x33", category: "Cajas y presentación", presentation: "50 unidades", sale_price_usd: 35.0, sort_order: 920, description: null },
  { sku: "IF-CAJ-003", name: "Caja de pizza corrugada 40x40", category: "Cajas y presentación", presentation: "50 unidades", sale_price_usd: 44.0, sort_order: 930, description: null },

  // 08. Limpieza (11)
  { sku: "IF-LIM-001", name: "Esponja de brillo (alambre)", category: "Limpieza", presentation: "Docena", sale_price_usd: 7.0, sort_order: 1010, description: null },
  { sku: "IF-LIM-002", name: "Esponja doble uso", category: "Limpieza", presentation: "Docena", sale_price_usd: 10.0, sort_order: 1020, description: null },
  { sku: "IF-LIM-003", name: "Pañitos amarillos", category: "Limpieza", presentation: "Docena", sale_price_usd: 15.0, sort_order: 1030, description: null },
  { sku: "IF-LIM-004", name: "Paños de microfibra 40x40", category: "Limpieza", presentation: "Docena", sale_price_usd: 12.0, sort_order: 1040, description: null },
  { sku: "IF-LIM-005", name: "Coletos 3 rayas", category: "Limpieza", presentation: "Docena", sale_price_usd: 24.0, sort_order: 1050, description: null },
  { sku: "IF-LIM-006", name: "Galón de cloro industrial", category: "Limpieza", presentation: "3,765 litros", sale_price_usd: 13.0, sort_order: 1060, description: null },
  { sku: "IF-LIM-007", name: "Galón de desengrasante", category: "Limpieza", presentation: "3,765 litros", sale_price_usd: 18.0, sort_order: 1070, description: null },
  { sku: "IF-LIM-008", name: "Galón de desinfectante industrial", category: "Limpieza", presentation: "3,765 litros", sale_price_usd: 12.0, sort_order: 1080, description: null },
  { sku: "IF-LIM-009", name: "Galón de jabón líquido", category: "Limpieza", presentation: "3,765 litros", sale_price_usd: 16.0, sort_order: 1090, description: null },
  { sku: "IF-LIM-010", name: "Detergente industrial Super Líder (20 kg)", category: "Limpieza", presentation: "Saco 20 kg", sale_price_usd: 51.0, sort_order: 1100, description: null },
  { sku: "IF-LIM-011", name: "Saco de jabón Super Líder (20 kg)", category: "Limpieza", presentation: "Saco 20 kg", sale_price_usd: 64.0, sort_order: 1110, description: "Revisar posible duplicado con Detergente industrial Super Líder ($51)" },
];

async function main() {
  const env = loadEnvLocal();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env.local.");
  }

  const supabase = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Crear bucket público para fotos de productos B2B
  const { error: bucketErr } = await supabase.storage.createBucket("b2b_product_images", {
    public: true,
    fileSizeLimit: 5 * 1024 * 1024,
    allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"],
  });

  let bucketStatus = "creado";
  if (bucketErr) {
    const msg = String(bucketErr.message || "").toLowerCase();
    if (msg.includes("already exists") || String(bucketErr.statusCode || "") === "409") {
      bucketStatus = "ya existente";
    } else {
      throw new Error(`Error creando bucket b2b_product_images: ${bucketErr.message}`);
    }
  }

  // 2. Buscar proveedor Insumos Fasano
  const { data: supplier, error: supplierErr } = await supabase
    .from("b2b_suppliers")
    .select("id, name")
    .eq("slug", "insumos-fasano")
    .single();

  if (supplierErr || !supplier) {
    throw new Error("No se encontró el proveedor 'insumos-fasano' en b2b_suppliers.");
  }

  // 3. Consultar productos existentes del proveedor para idempotencia
  const { data: existingProducts, error: existingErr } = await supabase
    .from("b2b_products")
    .select("id, sku")
    .eq("supplier_id", supplier.id);

  if (existingErr) {
    throw new Error(`Error consultando b2b_products: ${existingErr.message}`);
  }

  const existingBySku = new Map();
  for (const row of existingProducts ?? []) {
    if (row.sku) existingBySku.set(row.sku, row.id);
  }

  const toInsert = [];
  const toUpdate = [];

  for (const item of CATALOG_PRODUCTS) {
    const existingId = existingBySku.get(item.sku);
    if (existingId) {
      toUpdate.push({ id: existingId, ...item });
    } else {
      toInsert.push({
        supplier_id: supplier.id,
        sku: item.sku,
        name: item.name,
        category: item.category,
        presentation: item.presentation,
        sale_price_usd: item.sale_price_usd,
        sort_order: item.sort_order,
        description: item.description,
        in_stock: true,
        active: true,
      });
    }
  }

  const allProductIds = [];

  if (toInsert.length > 0) {
    const { data: insertedRows, error: insertErr } = await supabase
      .from("b2b_products")
      .insert(toInsert)
      .select("id");

    if (insertErr) {
      throw new Error(`Error insertando b2b_products: ${insertErr.message}`);
    }
    for (const r of insertedRows ?? []) allProductIds.push(r.id);
  }

  const nowIso = new Date().toISOString();
  for (const item of toUpdate) {
    const { error: updErr } = await supabase
      .from("b2b_products")
      .update({
        name: item.name,
        category: item.category,
        presentation: item.presentation,
        sale_price_usd: item.sale_price_usd,
        sort_order: item.sort_order,
        description: item.description,
        updated_at: nowIso,
      })
      .eq("id", item.id);

    if (updErr) {
      throw new Error(`Error actualizando ${item.sku}: ${updErr.message}`);
    }
    allProductIds.push(item.id);
  }

  // 4. Inicializar filas faltantes en b2b_product_costs
  const { data: existingCosts, error: costsErr } = await supabase
    .from("b2b_product_costs")
    .select("product_id")
    .eq("supplier_id", supplier.id);

  if (costsErr) {
    throw new Error(`Error consultando b2b_product_costs: ${costsErr.message}`);
  }

  const existingCostIds = new Set((existingCosts ?? []).map((c) => c.product_id));
  const missingCosts = allProductIds
    .filter((id) => !existingCostIds.has(id))
    .map((id) => ({
      product_id: id,
      supplier_id: supplier.id,
      cost_price_usd: 0.0,
      notes: "Pendiente cargar costo real de mayorista",
    }));

  if (missingCosts.length > 0) {
    const { error: insertCostsErr } = await supabase
      .from("b2b_product_costs")
      .insert(missingCosts);

    if (insertCostsErr) {
      throw new Error(`Error insertando b2b_product_costs: ${insertCostsErr.message}`);
    }
  }

  // 5. Resumen limpio sin imprimir credenciales
  const byCategory = new Map();
  for (const item of CATALOG_PRODUCTS) {
    byCategory.set(item.category, (byCategory.get(item.category) ?? 0) + 1);
  }

  console.log(`Proveedor: ${supplier.name}`);
  console.log(`Bucket b2b_product_images: ${bucketStatus}`);
  console.log(`Productos procesados: ${CATALOG_PRODUCTS.length} (insertados: ${toInsert.length}, actualizados: ${toUpdate.length})`);
  console.log(`Costos inicializados ahora: ${missingCosts.length} (total esperado: ${allProductIds.length})`);
  console.log("Desglose por categoría:");
  for (const [cat, count] of byCategory.entries()) {
    console.log(`- ${cat}: ${count}`);
  }
}

main().catch((err) => {
  console.error("[seed-insumos-fasano] Error:", err.message);
  process.exit(1);
});
