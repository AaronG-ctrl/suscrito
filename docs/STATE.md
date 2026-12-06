# Estado actual del proyecto (Suscrito)

> **Última actualización:** 2026-12-06  
> **Versión estable:** `v1.0.0` (rama `main`, tag `v1.0.0`)  
> **Producción en vivo:** https://suscrito-omega.vercel.app (deploy `dpl_2gk1n29Vy4Cr8hncuSHkibL4fKbp` — incluye Suscrito Hogar `v1.0.0` + Fundación Suscrito Business)  
> **Supabase:** `tqtoukpnlgztcttrxcsh` (9 tablas en `public`, todas con RLS activo)

---

## Qué funciona y está verificado en producción (`v1.0.0`)

- **Autenticación y control de roles (`src/middleware.ts`):** acceso protegido por rol para `/cliente/*`, `/comprador/*` y `/admin/*`, más `/login`, `/registro` y `/auth/callback`.
- **Flujo de cliente (`/cliente/*`):** onboarding asistido con Gemini IA (`/api/ai/onboarding`), selector de dirección en mapa (`AddressMapPicker`), checkout con tasa BCV y subida/precheck de comprobantes de Pago Móvil o Binance (`/api/ai/precheck-payment`), control de suscripción y seguimiento en vivo (`LiveDeliveryMap`).
- **Flujo de comprador/conductor (`/comprador/*`):** dashboard de rutas, check-in, pantalla de compras con validación OCR de facturas (`/api/ai/validate-receipt`), billetera y pantalla de reparto (`RouteDeliveryClient`).
- **GPS interno 100% dentro de Suscrito (`DriverNavigationOverlay.tsx` + `/api/geo/route`):**
  - Tiles sin API key de Esri World Street Map con estilo minimalista claro/oscuro (`src/lib/mapStyle.ts` y `.leaflet-tile-pane` en `src/app/globals.css`).
  - Rutas calle a calle con OSRM + maniobras en español + factor de tráfico Caracas `1.35x`.
  - Pantalla completa de conducción (`DRIVING_ZOOM = 18.5`), paneo y zoom táctil, controles `+` / `-`, rotación **Heading-Up** (vehículo alineado hacia arriba) y botón **`Auto` / `Centrar`**, guía por voz opcional en español y cierre con PIN mediante `BottomSheet` (`z-[1000]`).
  - Cero enlaces externos a Waze o Google Maps.
- **Simulador Admin GPS (`/admin/gps-demo`):** simulación artificial completa (Metro Los Símbolos -> Terrazas de las Acacias, PIN demo `4829`) con vistas Admin, Cliente y Comprador + modo conducción en pantalla completa.
- **Cron diario T-24h (`vercel.json` -> `/api/cron/t24h`):** programado a las `08:00` (`America/Caracas`).
- **Organización y flujo de trabajo:** `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/WORKFLOW.md`, `docs/STATE.md`, `CHANGELOG.md`, `.env.example`, `.agents/skills/sesion-cambio/SKILL.md` y docs de negocio ordenados en `docs/reference/`.

---

## En desarrollo (rama `feat/b2b-insumos-fasano-catalog`)

- **Sesión 1 integrada y desplegada en `main`:** fundación Suscrito Business (13 tablas `b2b_*` con RLS, switcher dual Hogar ↔ Business, rutas `/business`, `/business/cuenta` y `/business/panel`) en vivo en `https://suscrito-omega.vercel.app`.
- **Sesión 2 (en rama `feat/b2b-insumos-fasano-catalog`):**
  - Catálogo real de **Insumos Fasano** poblado en Supabase (`77` productos en `8` categorías en `b2b_products` + `77` registros inicializados en `b2b_product_costs` vía `scripts/seed-insumos-fasano.mjs`) y bucket público `b2b_product_images`.
  - Explorador interactivo `BusinessCatalogView` en `/business` con buscador en vivo, pills por categoría, conversión automática USD + Bs. (tasa BCV) y selector **Nota de entrega (sin IVA) ↔ Factura fiscal (+16% IVA)**.

---

## Notas operativas vigentes

- **WhatsApp Cloud API:** actualmente en modo simulación / enlace `wa.me` porque `WHATSAPP_ACCESS_TOKEN` y `WHATSAPP_PHONE_NUMBER_ID` están vacíos en entorno.
- **ESLint CLI (`npm.cmd run lint`):** `next lint` actualmente solicita configuración interactiva al no existir archivo `eslint.config.*`; el chequeo automatizado de cada sesión usa `npm.cmd run check` (`typecheck` + `build`).
- **Archivo local de secretos:** en la raíz existe `variables_de_entorno_env_local_suscrito.env.local.txt` (ignorado por Git vía `*.env.local.txt`); conviene respaldarlo en un gestor seguro de contraseñas y borrarlo del disco local del repo cuando ya no se necesite.

---

## Backlog priorizado para próximas sesiones ("1 sesión = 1 cambio")

1. **Sesión 3 Business — Carrito, Checkout flexible y "Repetir pedido" (`/business`):** agregar cantidades al carrito, elegir modalidad (`Inmediato`, `Contra entrega`, `A crédito`), IVA opcional, guardar pedido y repetir el último pedido en 1 toque.
2. **Sesión 4 Business — Panel Proveedor (Pedidos, Catálogo/Costos y Cuentas por Cobrar en `/business/panel`):** crear pedidos en nombre del cliente, editar precios/costos privados, subir fotos a `b2b_product_images` y registrar abonos parciales.
3. **Sesión 5 Business — Mayoristas y Rentabilidad Mensual:** compras y abonos a mayoristas (por nota o saldo acumulado), gastos operativos y tablero mensual (*Ventas, Costos, Ganancia Neta y Caja Libre Real*).
4. **Sesión 6 Business — Despacho GPS interno y recordatorios:** enlazar pedidos B2B con `DriverNavigationOverlay` / tracking en vivo y recordatorios por WhatsApp.
5. **Mantenimiento base Suscrito (`v1.0.0`):** conectar remoto Git (GitHub), configurar `eslint.config.mjs`, pruebas unitarias (`pricing.ts`, `geo.ts`) y WhatsApp Cloud API real.
