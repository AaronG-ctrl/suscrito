# Arquitectura de Suscrito

Documento de mapa técnico para ubicar rápidamente módulos, endpoints, guardas de seguridad, tablas de Supabase y flujo GPS sin explorar todo el código en cada sesión.

---

## 1. Enrutamiento y control de acceso (`src/middleware.ts`)

| Prefijo / Ruta | Rol permitido | Comportamiento |
|---|---|---|
| `/`, `/login`, `/registro`, `/auth/callback` | Público | Landing, login/registro y callback OAuth/email. Usuarios autenticados en `/login` o `/registro` se redirigen a su home según `role`. |
| `/cliente/*` | `cliente` (o `admin`) | Dashboard de suscripción, onboarding IA (`onboarding`), pago y comprobante (`pagar/[id]`). |
| `/comprador/*` | `comprador` (o `admin`) | Dashboard del comprador, billetera (`billetera`), compra en ruta (`ruta/[id]/comprar`) y reparto con GPS (`ruta/[id]/reparto`). |
| `/admin/*` | `admin` | Panel operativo (`dashboard`) y simulador GPS de extremo a extremo (`gps-demo`). |
| `/business`, `/business/cuenta`, `/business/registro` | Público / Comercio | Modalidad **Suscrito Business** (piloto Insumos Fasano): catálogo B2B con carrito/checkout (`src/app/business/actions.ts`), registro rápido en 4 campos (`/business/registro`), repetir pedido y estado de cuenta transparente con edición de datos propios. |
| `/business/panel` | Miembro B2B o `admin` | Panel privado del proveedor (`src/app/business/panel/actions.ts` + `BusinessPanelClient.tsx`): pedidos, abonos parciales, comercios, catálogo/costos, subida de fotos, equipo proveedor y selector BCV `$`/`€`. Para `admin`, `BusinessShell` muestra un switcher estricto `Insumos Fasano` ↔ `Negocio cliente` sin mezclar vistas. |

> El `matcher` de `src/middleware.ts` excluye `_next/static`, `_next/image`, `favicon.ico`, `manifest.webmanifest`, `icons/`, `api/` e imágenes estáticas; cada API route valida su propia autenticación o `CRON_SECRET`.

---

## 2. Endpoints API (`src/app/api/`)

- **IA (`@google/generative-ai` vía `src/lib/ai/gemini.ts` y `prompts.ts`):**
  - `POST /api/ai/onboarding` — Recomienda cantidad de botellones, frecuencia (`7 | 14 | 30`) y extras iniciales.
  - `POST /api/ai/precheck-payment` — Pre-valida capturas de Pago Móvil o Binance contra monto en USD/Bs y tasa BCV.
  - `POST /api/ai/validate-receipt` — Valida facturas/recibos de compra por OCR con porcentaje de variación.
- **Geolocalización y Rutas (`src/lib/geo.ts`):**
  - `GET /api/geo/route` — Enrutamiento calle a calle usando espejos OSRM (`routing.openstreetmap.de` y fallback `router.project-osrm.org`), traduce maniobras al español y aplica factor de tráfico urbano Caracas `1.35x` al ETA (requiere sesión autenticada).
  - `GET /api/geo/search` — Búsqueda de direcciones.
  - `GET /api/geo/reverse` — Geocodificación inversa de coordenadas a dirección legible.
  - `POST /api/routes/[id]/location` — Actualiza ubicación en vivo del comprador en la ruta (`current_lat`, `current_lng`, `location_updated_at`).
- **Storage y Cron:**
  - `POST /api/business/product-image` — Subida de fotos de productos B2B al bucket público `b2b_product_images` (protegida por sesión de miembro/admin).
  - `POST /api/storage/upload` — Subida de comprobantes/documentos a Supabase Storage.
  - `POST /api/storage/signed-url` — Generación de URLs firmadas para lectura segura.
  - `GET /api/cron/t24h` — Programado diariamente en `vercel.json` (`0 8 * * *`, zona horaria `America/Caracas`). Acepta `Authorization: Bearer <CRON_SECRET>` o sesión `admin`.

---

## 3. Componentes y librerías (`src/components/`, `src/lib/`, `src/types/`)

- `src/components/navigation/DriverNavigationOverlay.tsx`: Overlay de navegación GPS a pantalla completa (`z-[900]`, `100dvh`), exclusivo dentro de Suscrito.
- `src/components/admin/`: `AdminDashboardClient.tsx`, `AdminGpsDemoClient.tsx`, `AdminGpsDemoMap.tsx`.
- `src/components/cliente/`: `AddressMapPicker.tsx`, `LiveDeliveryMap.tsx`, `LiveDeliveryMapWrapper.tsx`, `OnboardingWizard.tsx`, `OrderRatingCard.tsx`, `PaymentCheckoutClient.tsx`, `SubscriptionControls.tsx`.
- `src/components/comprador/`: `DriverLiveMap.tsx`, `RouteBuyClient.tsx`, `RouteCheckInButton.tsx`, `RouteDeliveryClient.tsx`, `ShopperProfileDocsClient.tsx`.
- `src/components/ui/`: `Badge.tsx`, `BottomSheet.tsx` (`z-[1000]`), `Button.tsx`, `Card.tsx`, `Input.tsx`, `PwaInstallPrompt.tsx`, `ThemeToggle.tsx`.
- `src/components/layout/`: `AppShell.tsx`, `LogoutButton.tsx`, `ModeSwitcher.tsx` (switcher dual Hogar ↔ Business).
- `src/components/business/`: `BusinessShell.tsx`, `BusinessCatalogView.tsx` (explorador interactivo con buscador, 8 categorías, USD/Bs BCV `$`/`€`, carrito persistente, checkout flexible con IVA opcional y repetir pedido), `BusinessPanelClient.tsx` (orquestador del panel proveedor dividido en `panel/panelShared.ts`, `panel/BusinessOrdersTab.tsx`, `panel/BusinessClientsTab.tsx`, `panel/BusinessCatalogTab.tsx`, `panel/BusinessSummaryTab.tsx` y `panel/BusinessCreateOrderSheet.tsx`), `BusinessFinancesTab.tsx` (mayoristas, cuentas por pagar, gastos operativos y rentabilidad mensual), `BusinessGpsDispatch.tsx` (pin GPS interno + `DriverNavigationOverlay` + cierre por PIN), `BusinessRemindersSheet.tsx` (alertas WhatsApp de cobranza y reposición), `BusinessClientProfileButton.tsx` (edición de datos del comercio) y `BusinessTeamSheet.tsx` (alta/gestión de usuarios del proveedor).
- `src/app/business/actions.ts`: `createB2BOrderAction` (validación server-side de precios, auto-ficha `b2b_clients`, orden + ítems y snapshot privado en `b2b_order_item_costs`), `registerB2BClientAction` y `updateOwnB2BClientProfileAction`.
- `src/app/business/panel/actions.ts`: acciones privadas del proveedor (tasa BCV `$`/`€`, estados de entrega, abonos de clientes, alta de comercios, creación de pedidos para clientes, edición de catálogo/costos, mayoristas, gastos, GPS/PIN y gestión de equipo `b2b_supplier_members`).
- `src/lib/authRedirect.ts`: `getRoleHomePath` y `resolveAuthenticatedHomePath` (redirección automática a `/business/panel`, `/business` o Suscrito Hogar).
- `src/lib/bcv.ts`: sincronización dual oficial Dólar (`tasa_bcv_bs`) y Euro (`tasa_bcv_eur_bs`) + preferencia `b2b_rate_mode`.
- `src/lib/`:
  - `supabase/{client,server,admin}.ts`: clientes browser, server SSR y service-role admin.
  - `business.ts`: cálculo de totales B2B con IVA opcional (`calculateB2BOrderTotals`), saldo pendiente (`calculateB2BOrderBalanceUsd`), proveedor activo (`getDefaultB2BSupplier`) y contexto de permisos (`getUserB2BContext`).
  - `pricing.ts`: cálculo de totales (`calculateOrderTotals`), tasa Bs (`usdToBs`), formato USD/Bs y meta-estados `ORDER_STATUS_META`.
  - `geo.ts`: `computeBearingDeg`, `distanceToPolylineKm`, `haversineKm`, `estimateEtaMinutes`, formatos de distancia/reloj y parsing de coordenadas en direcciones.
  - `mapStyle.ts`: tiles Esri World Street Map (`maxNativeZoom: 18`, `maxZoom: 20`), hook `useDocumentDark()`, pines HTML (`driverArrowHtml`, `destinationPinHtml`, `stopPinHtml`).
  - `bcv.ts`, `auth.ts`, `appUrl.ts`, `storageUpload.ts`, `wallets.ts`, `whatsapp/{client,templates}.ts`.
- `src/types/`: `database.ts` (roles, estados, modelos de tablas Hogar), `business.ts` (modelos B2B y meta-estados) y `domain.ts` (contratos de IA, OCR y WhatsApp).

---

## 4. Arquitectura del GPS interno

1. **Mapas minimalistas sin API key:** todos los mapas usan `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}` estilizados con filtros CSS en `.leaflet-tile-pane` (`src/app/globals.css`) para modo claro y oscuro (`html.dark`).
2. **Navegación del conductor (`DriverNavigationOverlay.tsx`):**
   - Abre con zoom cercano (`DRIVING_ZOOM = 18.5`), paneo táctil y zoom con dos dedos (`dragging`, `touchZoom`, `zoomSnap: 0.25`) más controles `+` / `-`.
   - **Modo Heading-Up (`Auto`):** cuando `followCamera === true`, el contenedor de mapa (`150vmax × 150vmax` centrado) rota suavemente por el camino angular más corto (`-activeHeading`) para que la flecha del vehículo apunte siempre hacia arriba.
   - **Modo libre (`Centrar`):** al arrastrar el mapa (`dragstart`), se libera el seguimiento y el mapa vuelve a Norte arriba (`0°`) para que el arrastre coincida 1:1 con el dedo; el pill inferior pasa de `Auto` a `Centrar`.
   - **Validación de entrega sin salir:** botón `Llegué · Ingresar PIN` conectado a `BottomSheet` (`z-[1000]`).
3. **Regla estricta:** 0 enlaces externos a Waze o Google Maps en todo `src/`.

---

## 5. Base de datos Supabase (`tqtoukpnlgztcttrxcsh`)

Todas las tablas en `public` tienen **RLS habilitado**:
- `system_config`
- `zones_slots`
- `users`
- `products`
- `subscriptions`
- `routes` (incluye seguimiento en vivo `current_lat`, `current_lng`, `location_updated_at`)
- `orders` (ciclo `PROGRAMADO` → `PENDIENTE_CONFIRMACION` → `PAGO_EN_REVISION` → `CONFIRMADO_PAGADO` → `EN_RUTA` → `ENTREGADO` / `AUSENTE` / `SALTADO`)
- `receipt_validations`
- `wallets_ledger`

Migraciones registradas en Supabase:
1. `20261206035818_harden_security_definer_and_storage_limits`
2. `20261206052943_add_live_gps_tracking_to_routes`
3. `20261206164846_create_suscrito_business_foundation` — 13 tablas `b2b_*` con RLS (`b2b_suppliers`, `b2b_supplier_members`, `b2b_wholesalers`, `b2b_products`, `b2b_product_costs`, `b2b_clients`, `b2b_orders`, `b2b_order_items`, `b2b_order_item_costs`, `b2b_client_payments`, `b2b_wholesaler_purchases`, `b2b_wholesaler_payments`, `b2b_expenses`) y seed inicial de `Insumos Fasano`.

Catálogo inicial (`scripts/seed-insumos-fasano.mjs`): pobla `77` productos reales de `Insumos Fasano` en `8` categorías, inicializa `b2b_product_costs` y configura el bucket público de Storage `b2b_product_images`.
