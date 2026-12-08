# Estado actual del proyecto (Suscrito)

> **Última actualización:** 2026-12-07  
> **Versión estable:** `v1.0.0` (rama `main`, tag `v1.0.0`)  
> **Producción en vivo:** https://suscrito-omega.vercel.app (Suscrito Hogar `v1.0.0` + Suscrito Business completo: Sesiones 1–9 + persistencia de sesión)  
> **Supabase:** `tqtoukpnlgztcttrxcsh` (22 tablas en `public`: 9 Hogar + 13 `b2b_*`, todas con RLS activo)

---

## Qué funciona y está verificado en producción (`v1.0.0`)

- **Autenticación, persistencia de sesión y control de roles (`src/middleware.ts`, `src/lib/authRedirect.ts`, `SessionKeepAlive.tsx`, `WelcomeFlow.tsx`):** acceso protegido por rol para `/cliente/*`, `/comprador/*` y `/admin/*`, más `/login`, `/registro` y `/auth/callback`; cookies persistentes de 400 días, refresco automático al volver a la PWA móvil y redirección desde `/` mostrando la pantalla de bienvenida animada (`SuscritoLogo` + `Suscrito`, con eslogan `"Tus botellones de agua en piloto automático."`, o insignia `Negocios` y eslogan `"Tu negocio en piloto automático."` cuando el destino es `/business*`) mientras carga el panel correspondiente.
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

## Suscrito Business (piloto Insumos Fasano — integrado y en vivo en `main`)

- **Sesiones 1–6 desplegadas en producción (`https://suscrito-omega.vercel.app/business`):**
  - **Fundación B2B y navegación dual:** 13 tablas `b2b_*` con RLS (`Insumos Fasano` activo), botón compacto **Hogar ↔ Business** (ícono de casita en Business homologado con el botón Business en Hogar) y header minimalista con logo `Suscrito` + insignia `Business` sin solapamientos.
  - **Catálogo real:** `76` productos en `8` categorías (`b2b_products` + `b2b_product_costs`) + bucket público `b2b_product_images` con las fotos cargadas (`Separador de hamburguesas` sin imagen) y vista previa ampliada al hacer clic (`ProductImageLightbox.tsx`).
  - **Carrito, checkout flexible y desglose de IVA:** modalidades `Contra entrega`, `A crédito / Abonos`, `Pago inmediato`, tasa dual **BCV Dólar ($) / BCV Euro (€)** y repetición en 1 toque desde `/business` o `/business/cuenta`. El catálogo y la barra flotante muestran precios base limpios, y la opción de IVA (`Nota de entrega` sin IVA vs. `Factura fiscal` `+16% IVA`) junto al desglose **Base imponible + IVA + Total** en USD y Bs. (`BusinessIvaSummaryCard.tsx`) viven dentro del carrito antes de confirmar tanto en `/business` como al tomar pedidos desde `/business/panel`.
  - **Estado de cuenta del comercio (`/business/cuenta`):** saldo pendiente transparente desglosado por pedido y productos + historial de abonos.
  - **Panel del proveedor (`/business/panel`):** gestión de entregas, abonos parciales de comercios, alta de clientes y creación de pedidos, editor de precios/costos privados (`margen $/%`), subida de fotos, **mayoristas / cuentas por pagar**, **gastos operativos**, **rentabilidad mensual**, **despacho GPS interno con cierre por PIN**, **recordatorios WhatsApp (cobranza y reposición)** y barra inferior homologada (`Pedidos`, `Comercios`, `Catálogo`, `Finanzas`, `Resumen` con KPIs de `Por cobrar`, `Por pagar mayoristas`, `Ganancia mes` y `Caja libre`).

- **Sesión 7 (integrada y en vivo en `main`):**
  - **Registro rápido de comercios (`/business/registro`):** alta en 4 campos (`registerB2BClientAction`) vinculada automáticamente a Insumos Fasano (heredando historial previo por teléfono si existe) + edición de datos propios en `/business/cuenta` (`BusinessClientProfileButton.tsx` -> `updateOwnB2BClientProfileAction`).
  - **Acceso de equipo proveedor (`BusinessTeamSheet.tsx`):** creación/vinculación de cuentas de **Insumos Fasano** (`upsertB2BSupplierMemberAction`, `removeB2BSupplierMemberAction`) desde el botón **Equipo** en `/business/panel`.
  - **Vistas estrictamente aisladas para Admin y redirección inteligente:** selector **`Insumos Fasano` ↔ `Negocio cliente`** solo para `admin` en `BusinessShell.tsx` (sin mezclar barras inferiores), redirección automática de miembros proveedores a `/business/panel` y de comercios a `/business` (`src/lib/authRedirect.ts`).

- **Sesión 8 (integrada y en vivo en `main`):**
  - **Registro prellenado (`/business/registro`):** soporte de parámetros `?name=...&phone=...` (`Suspense` + `useSearchParams`), aviso breve de vinculación automática con Insumos Fasano y foco directo en el correo para completar en 2 campos.
  - **Invitación 1-clic y estado de cuenta (`/business/panel` -> `Comercios`):** badges `Cuenta activa` / `Sin cuenta` según `client.user_id`, botón **Invitar** por WhatsApp (`wa.me`) con enlace prellenado (`window.location.origin`), botón rápido para copiar el enlace prellenado y acción superior **Copiar link de registro** + compartir por WhatsApp.
  - **Micro-mejoras B2B:** `BusinessShell.tsx` enlaza directo a `/business/panel` en `ModeSwitcher` cuando `isAdmin || isSupplierView`; `createB2BOrderAction` y `updateOwnB2BClientProfileAction` (`src/app/business/actions.ts`) vinculan filas existentes sin `user_id` por teléfono normalizado para evitar duplicados.

- **Sesión 9 (integrada y en vivo en `main`):**
  - **Migración en Supabase (`add_b2b_business_type_and_product_visibility`):** `b2b_clients.business_type` (8 rubros recomendados con default `general`) y `b2b_products.hidden_for_types` (`text[]`) precargado en `33` productos específicos de los `77` del catálogo de Insumos Fasano.
  - **Alta, edición e invitación por rubro:** selector de **Tipo de comercio** al crear/editar comercios en `/business/panel`, parámetro `&type=...` en el enlace de invitación (`/business/registro?name=...&phone=...&type=...`) y edición en `Mis datos` (`/business/cuenta`).
  - **Visibilidad por producto y catálogo filtrado (`/business`):** exclusión configurable por rubro al crear/editar productos en `/business/panel`, filtrado automático en `BusinessCatalogView` según el rubro del comercio (ocultando categorías vacías), botón discreto **`Ver catálogo completo`** para pedidos puntuales fuera de rubro y controles laterales + rueda del mouse para desplazar categorías horizontalmente en PC (`md:`).

- **Bandeja de Seguimientos WhatsApp (`BusinessRemindersSheet.tsx` + `src/lib/b2bFollowups.ts`):**
  - Feed unificado conectado directamente a las 3 pestañas superiores (`Bandeja`, `Cobranza`, `Reposición` con contadores sincronizados; eliminada la fila redundante `Todos / Pedidos / Facturas`).
  - Tarjetas limpias con etiquetas **`Cobranza`** / **`Reposición`** y urgencia (sin subtítulo redundante, sin caja de texto editable ni botón manual de rotación).
  - Rotación automática de los 5 estilos de mensaje humano al pulsar **Ir a WhatsApp** (persistida en `localStorage`).
  - Mensajes de reposición basados únicamente en productos previamente pedidos por el comercio; para comercios sin historial de ítems cargados, envía mensaje genérico amable invitando a cotizar sin compromiso desde el catálogo (`PUBLIC_BUSINESS_URL`).
- **Flujo de Presupuestos B2B (`feat/b2b-quote-approval` — migración `add_b2b_quote_workflow` aplicada en Supabase):**
  - **Precios ocultos en `/business`:** el catálogo público/cliente (`src/app/business/page.tsx` + `BusinessCatalogView.tsx`) no consulta ni muestra `sale_price_usd`; el cliente arma su lista y envía una solicitud sin precios (`delivery_status: "POR_COTIZAR"`).
  - **Cotización en `/business/panel`:** el proveedor confirma o ajusta precios y cantidades ítem por ítem en `BusinessQuoteEditorSheet.tsx` (prellenados con el precio actual del catálogo y referencia privada de costo/margen) mediante `confirmB2BOrderQuoteAction`, pasando el pedido a `"COTIZADO"` con aviso 1-toque por WhatsApp.
  - **Aprobación del comercio en `/business/cuenta`:** el cliente revisa el presupuesto desglosado en USD/Bs y decide aprobarlo (`"RECIBIDO"`) o rechazarlo (`"CANCELADO"`) mediante `BusinessQuoteDecisionActions.tsx` + `respondToB2BQuoteAction`, con aviso 1-toque por WhatsApp y exclusión de solicitudes no aprobadas en saldos y rentabilidad (`isB2BOrderBillable`).
- **Tasas por cliente y opciones avanzadas de tasa (`feat/b2b-client-rates` — migración `add_b2b_client_rates` aplicada en Supabase):**
  - **Inicio limpio:** eliminado el selector de tasa BCV de la cabecera de `/business/panel` (`BusinessPanelClient.tsx`), manteniendo el foco en USD y mostrando la tasa solo al cotizar, facturar, crear pedidos o registrar abonos.
  - **Parámetro de tasa por cliente (`b2b_clients`):** cada comercio tiene su tasa predeterminada (`USD` BCV $, `EUR` BCV €, `USDT` Binance, promedios automáticos de 2 tasas `AVG_USD_USDT`, `AVG_EUR_USDT`, `AVG_USD_EUR`, o `CUSTOM` personalizada) configurable desde `Comercios` y preseleccionada al cotizar/facturar.
  - **Menú aparte (`BusinessAdvancedRatesSheet.tsx`):** accesible desde `Catálogo -> Opciones de tasa`, con sincronización vía API pública para BCV $, BCV € y USDT (con override manual), cálculo automático de promedios de 2 tasas, tasa fija personalizada y toggle opcional para mostrar/ocultar precios en `/business`.
  - **Trazabilidad en cotizaciones y facturas:** `b2b_orders` y `b2b_client_payments` guardan `exchange_rate_type` y `exchange_rate_label`, visibles tanto en `/business/panel` como en `/business/cuenta`.
- **Propietarias Insumos Fasano y canales WhatsApp duales:**
  - Cuentas `owner` activas para **Rosa Fasano** (`0412-0156213`) y **Liset Fasano** (`0412-3036279`) vinculadas en `b2b_supplier_members` y visibles en `Equipo` (`BusinessTeamSheet.tsx`).
  - Selector igualitario de canales WhatsApp (`BusinessWhatsappChannels.tsx`) en `/business` (cabecera, consulta por producto, carrito invitado y confirmación de pedido) mostrando ambas líneas sin jerarquía visual entre propietarias.
- **Fase 1 UX minimalista en `/business/panel` (`BusinessPanelClient.tsx`):**
  - Buscador rápido en `Pedidos` (por `#pedido`, comercio, teléfono o ítems) y pills de estado en carrusel horizontal de una sola línea.
  - Buscador + filtro **`Con saldo`** en `Comercios`, tarjetas minimalistas con máximo 3 acciones directas (`Invitar` / `Seguimiento`, `Ajustes`, `+ Pedido`) y `BottomSheet` **"Configurar comercio"** para editar rubro, tasa asignada (incluida personalizada), seguimiento WhatsApp, pin GPS y enlace de invitación.
- **Fase 2 catálogo de baja fricción en `/business` (`BusinessCatalogView.tsx`):**
  - Cabecera compactada eliminando el texto redundante bajo el buscador e integrando **`Repetir #N`** junto al input de búsqueda; degradados laterales de categorías alineados con `bg-appbg` / `#090f1a`.
  - Cantidades editables directamente con teclado numérico (`QtyInput`, 1–500) en tarjetas de producto y líneas del carrito.
  - Checkout resumido en 2 líneas (`Entregar a: [Comercio] · [Dirección]` + botón `Editar` / `Listo`) cuando el comercio ya tiene ficha completa.
- **Fase 3 claridad financiera en `/business/cuenta` y pulido dark mode en `/business/registro`:**
  - Jerarquía renovada en `/business/cuenta`: tarjeta principal destacando **Saldo pendiente** (con equivalente estimado en Bs. según la tasa asignada al comercio) y métricas secundarias (`Total despachado` / `Total abonado`) debajo.
  - Sección prioritaria **`Requiere tu aprobación`** anclada arriba del historial para presupuestos en estado `COTIZADO`.
  - Variantes `dark:` aplicadas al selector `Tipo de comercio` en `/business/registro`.
- **Fase 4 modularización interna del Panel Proveedor (`src/components/business/panel/`):**
  - Dividido `BusinessPanelClient.tsx` en módulos por pestaña (`panelShared.ts`, `BusinessOrdersTab.tsx`, `BusinessClientsTab.tsx`, `BusinessCatalogTab.tsx`, `BusinessSummaryTab.tsx`, `BusinessCreateOrderSheet.tsx`), manteniendo intactos los exports públicos y el comportamiento.
- **Estandarización de marca en español (`Suscrito Negocios`):**
  - Reemplazada toda referencia visible a `"Business"` por `"Negocios"` en la interfaz de usuario (`WelcomeFlow.tsx`, `AppShell.tsx`, `ModeSwitcher.tsx`, `BusinessShell.tsx`, `src/app/business/panel/page.tsx`) y mensajes de WhatsApp (`panelShared.ts`, `BusinessCatalogView.tsx`, `BusinessQuoteDecisionActions.tsx`).
- **Selector de días de crédito y carga inicial de comercios de Insumos Fasano (`feat/b2b-credit-days-and-fasano-clients`):**
  - Migración `20261206_add_b2b_order_credit_days.sql` aplicada en Supabase (`b2b_orders.credit_days`, default `14` días en `b2b_clients.payment_terms_days`).
  - Nuevo componente [`BusinessCreditDaysSelector.tsx`](../../src/components/business/BusinessCreditDaysSelector.tsx) integrado al crear pedidos y al cotizar presupuestos a crédito (`7`, `14`, `21`, `30` días o personalizado, con vista previa de fecha de vencimiento).
  - Cargados en Supabase los 5 comercios activos de Insumos Fasano (`Kava Fish`, `Chill Sushi`, `Poke Pok`, `Koko Sushi`, `Grupo Gastronómico Koll`) con sus contactos, rubros, tasas configuradas, desglose de IVA (`Grupo Gastronómico Koll` Factura `#071`) y facturas históricas/abiertas (vencimiento `2026-12-20`), con numeración correlativa `#006`–`#071` (secuencia en `072`) y formato `001` (`formatB2BOrderNumber`).
- **Acceso directo por enlace único por comercio (`feat/b2b-magic-link`):**
  - Migración `20261206_add_b2b_client_magic_links.sql` aplicada en Supabase: `b2b_clients.access_token` único autogenerado (`16` bytes aleatorios en hex).
  - Ruta [`/business/acceso/[token]`](../../src/app/business/acceso/%5Btoken%5D/route.ts) + [`src/lib/b2bMagicSession.ts`](../../src/lib/b2bMagicSession.ts) que valida el token, emite cookie `HttpOnly` firmada (90 días, revocable al regenerar el token) y redirige directo a `/business` o `/business/cuenta` sin pantallas ni avisos de inicio de sesión.
  - El botón **Invitar** y **Configurar comercio** en `BusinessClientsTab.tsx` envían el enlace directo del comercio por WhatsApp (llamado simplemente *"enlace"*) con opción de copiarlo o regenerarlo; y **Mis datos** en `/business/cuenta` conserva de forma discreta la opción para crear acceso con correo y contraseña (`upgradeMagicClientToAccountAction`).
- **Abonos por antigüedad (FIFO) + vista de facturas por comercio (`feat/b2b-fifo-payments-and-client-detail`):**
  - Cargado en `b2b_client_payments` el abono histórico de **Chill Sushi (\$500,00 del 25/11/2026)** distribuido en `#006` (\$71), `#007` (\$251) y `#008` (\$178).
  - `recordB2BClientPaymentAction` soporta abono general por antigüedad (FIFO, limitado al saldo pendiente total) además de abono a una factura específica.
  - Nuevos [`BusinessClientPaymentSheet.tsx`](../../src/components/business/panel/BusinessClientPaymentSheet.tsx) (con vista previa FIFO en vivo) y [`BusinessClientDetailView.tsx`](../../src/components/business/panel/BusinessClientDetailView.tsx) al tocar un comercio en `Comercios` (muestra sus facturas ordenadas de la más antigua a la más nueva, botones en orden `Invitar → Abono → Pedido → Ajustes`, etiquetas automáticas `Cancelado` / `Pendiente` / `Entregado` + cobro sin selector manual redundante, y botón `Crear pedido` con el comercio preseleccionado y bloqueado en `BusinessCreateOrderSheet.tsx`).
- **Pestaña `Actividad` + fecha programada de entrega (`feat/b2b-activity-tab-and-delivery-date`):**
  - Migración `20261207_add_b2b_scheduled_delivery_date.sql` aplicada en Supabase (`b2b_orders.scheduled_delivery_date`).
  - Nuevo [`BusinessDeliveryDateSelector.tsx`](../../src/components/business/BusinessDeliveryDateSelector.tsx) (default `Hoy`, con `Mañana` y selector de fecha) integrado en `/business` (`BusinessCatalogView.tsx`, habilitando también pedidos directos para clientes con enlace único), `BusinessCreateOrderSheet.tsx` y `BusinessQuoteEditorSheet.tsx`.
  - Renombrada la pestaña `Pedidos` a `Actividad` en `BusinessShell.tsx`, eliminando el botón `Crear pedido` y la barra de búsqueda de esa vista, y organizando [`BusinessOrdersTab.tsx`](../../src/components/business/panel/BusinessOrdersTab.tsx) con `+ Seguimiento` alineado a la izquierda junto a los 4 filtros (`Todo`, `Cotizaciones`, `Despachos`, `Seguimientos`): `POR_COTIZAR` por antigüedad, despachos próximos en orden cronológico de entrega, y `COTIZADO` esperando aprobación junto a `buildFollowupOutboxFeed`.
- **Seguimientos individuales aislados y periodicidad `Único` (`feat/b2b-followup-item-edit`):**
  - Migración `20261207_allow_single_followup_frequency.sql` aplicada en Supabase (`b2b_client_followups.frequency_days >= 0`, donde `0` representa `Único` sin periodicidad).
  - En `Actividad -> Seguimientos`, cada ítem muestra el nombre del comercio junto a **`Seguimiento de factura por cobrar`** o **`Sugerencia de pedido`** (sin etiquetas redundantes a la derecha) y acciones individuales: solo `WhatsApp` en cobranza y `WhatsApp` + `Editar` en sugerencias/seguimientos de pedido.
  - Nuevo [`BusinessFollowupFormSheet.tsx`](../../src/components/business/panel/BusinessFollowupFormSheet.tsx) aislado (usado tanto por `+ Seguimiento` con selector de comercio como por `Editar` sin selector de comercio), con opción `Único` a la izquierda de `7d`, edición de fecha, insumos clave, nota personal, pausa/reanudación, `Atendido` y eliminación.
- **Edición completa de comercio en `Ajustes` (`feat/b2b-client-settings-edit`):**
  - Nueva acción `updateB2BClientProfileAction` y formulario unificado en [`BusinessClientsTab.tsx`](../../src/components/business/panel/BusinessClientsTab.tsx) para editar nombre del comercio, contacto, teléfono, dirección (junto a `Fijar pin GPS`), rubro y tasa asignada; eliminada la sección `Acciones del comercio` y `Seguimiento WA`, dejando abajo `Copiar enlace` + `Enviar enlace` y `Regenerar enlace`.
- **Código de color por tipo de actividad en `Actividad` (`feat/actividad-color-etiquetas`):**
  - Definido un código de color visual en [`BusinessOrdersTab.tsx`](../../src/components/business/panel/BusinessOrdersTab.tsx) para **Cotizaciones** (ámbar), **Despachos** (celeste/azul) y **Seguimientos** (violeta), con indicador en los filtros y encabezados de sección, borde acorde en cada tarjeta y etiquetas coloreadas para identificar el tipo de cada ítem (`Cotización · Por cotizar`, `Despacho · Recibido/Preparando/En ruta`, `Seguimiento · Presupuesto listo`, `Seguimiento de factura por cobrar`, `Sugerencia de pedido`, `Recordatorio único`, `Seguimiento para nuevo pedido`).
- **Enlaces mágicos automáticos en mensajes WhatsApp B2B:**
  - Nuevo helper [`resolveClientBusinessUrl`](../../src/lib/b2bWhatsapp.ts) integrado en [`b2bFollowups.ts`](../../src/lib/b2bFollowups.ts), [`BusinessOrdersTab.tsx`](../../src/components/business/panel/BusinessOrdersTab.tsx), [`BusinessClientDetailView.tsx`](../../src/components/business/panel/BusinessClientDetailView.tsx), [`BusinessQuoteEditorSheet.tsx`](../../src/components/business/BusinessQuoteEditorSheet.tsx) y [`BusinessRemindersSheet.tsx`](../../src/components/business/BusinessRemindersSheet.tsx): si el comercio no tiene `user_id` y cuenta con `access_token`, los seguimientos de facturas por cobrar, recordatorios de presupuesto y sugerencias de pedido envían automáticamente `/business/acceso/[token]?to=cuenta` o `/business/acceso/[token]` en lugar de rutas protegidas.
- **Iconos diferenciadores en etiquetas de `Seguimientos` (`feat/actividad-iconos-seguimiento`):**
  - Agregados iconos `lucide-react` dentro de las etiquetas violetas en [`BusinessOrdersTab.tsx`](../../src/components/business/panel/BusinessOrdersTab.tsx) para distinguir al instante los 5 tipos de seguimiento: `FileCheck2` (`Seguimiento · Presupuesto listo`), `Receipt` (`Seguimiento de factura por cobrar`), `Sparkles` (`Sugerencia de pedido`), `Repeat` (`Seguimiento para nuevo pedido`) y `Bell` (`Recordatorio único`).
- **Sincronización en vivo B2B + prellenado inteligente de enlace mágico (`fix/b2b-live-sync-and-magic-checkout`):**
  - Nuevo endpoint ligero [`/api/business/sync-version`](../../src/app/api/business/sync-version/route.ts) y componente [`BusinessLiveSync.tsx`](../../src/components/business/BusinessLiveSync.tsx) montados en `/business`, `/business/cuenta` y `/business/panel`: detectan cambios en pedidos, cotizaciones, abonos, seguimientos o catálogo cada ~3.5s (cuando la pestaña está visible y activa, o al volver al foco) y ejecutan `router.refresh()` automáticamente sin recargar la página, funcionando de forma bidireccional tanto para el proveedor como para clientes con enlace mágico.
  - Corregido `initialClientData` en [`src/app/business/page.tsx`](../../src/app/business/page.tsx) para cargar los datos de `context.clientProfile` también en sesiones de enlace mágico (`context.current === null`), y actualizado [`BusinessCatalogView.tsx`](../../src/components/business/BusinessCatalogView.tsx) para mostrar el resumen con los datos guardados y pedir únicamente los campos obligatorios faltantes (ej. dirección o teléfono), bloqueando la edición accidental del nombre del comercio en checkout.
  - Protegido `business_name` en `createB2BOrderAction` ([`src/app/business/actions.ts`](../../src/app/business/actions.ts)) para que un cliente existente no pueda sobrescribir su nombre de comercio durante una solicitud de cotización.
- **Pulido integral del flujo de cotizaciones B2B (`fix/b2b-quote-flow-and-cancelled-actions`):**
  - En [`BusinessQuoteEditorSheet.tsx`](../../src/components/business/BusinessQuoteEditorSheet.tsx), las condiciones elegidas por el cliente (IVA, modalidad, plazo de crédito, fecha de entrega y dirección/notas) se muestran en una tarjeta de solo lectura con botón `Editar` opcional; además se estabilizó `lastOrderIdRef` para que `router.refresh()` no borre la vista de resumen tras enviar un presupuesto, y `confirmB2BOrderQuoteAction` aplica actualización atómica sobre estados `POR_COTIZAR` / `COTIZADO`.
  - Agregada edición completa de cotizaciones desde el cliente (`/business/cuenta` → `Editar cotización` / `Editar productos o entrega` → `/business?editQuote=[id]`), descartando automáticamente (`CANCELADO`/`ANULADO`) la cotización anterior al enviar la nueva, y limpiando `localStorage` + carrito de forma definitiva al confirmar (`hydratedSourceRef`).
  - Ocultado el botón `Abonar` en órdenes canceladas o pagadas en su totalidad en [`BusinessClientDetailView.tsx`](../../src/components/business/panel/BusinessClientDetailView.tsx) y [`BusinessOrdersTab.tsx`](../../src/components/business/panel/BusinessOrdersTab.tsx), y endurecida la respuesta del cliente en [`BusinessQuoteDecisionActions.tsx`](../../src/components/business/BusinessQuoteDecisionActions.tsx).
- **Actualización de eslóganes e ícono de gota de agua (`chore/actualizar-esloganes`):**
  - Actualizado el eslogan de Suscrito normal a `"Tus botellones de agua en piloto automático"` en [`WelcomeFlow.tsx`](../../src/components/landing/WelcomeFlow.tsx), [`layout.tsx`](../../src/app/layout.tsx), [`manifest.webmanifest`](../../public/manifest.webmanifest), [`prompts.ts`](../../src/lib/ai/prompts.ts) y [`templates.ts`](../../src/lib/whatsapp/templates.ts).
  - Actualizado el eslogan de Suscrito Negocios a `"Tu negocio en piloto automático."` en [`WelcomeFlow.tsx`](../../src/components/landing/WelcomeFlow.tsx).
  - Reemplazado el ícono de casita (`Home`) por una gota de agua (`Droplet`) para el selector de Suscrito normal en [`BusinessShell.tsx`](../../src/components/business/BusinessShell.tsx) y [`ModeSwitcher.tsx`](../../src/components/layout/ModeSwitcher.tsx).
- **Pago Móvil directo para Negocios Clientes + aprobación por propietarias (`feat/b2b-client-pago-movil` — migración `20261207_add_b2b_pago_movil_and_payment_review.sql` aplicada en Supabase):**
  - Agregados campos de Pago Móvil y QR futuro en `b2b_suppliers` (con datos de Insumos Fasano: `Banco Provincial`, `04123036279`, `14518040`) y trazabilidad de revisión/precheck en `b2b_client_payments` (`ai_precheck`, `reviewed_by_user_id`, `reviewed_at`, `rejection_reason`).
  - Nuevo endpoint [`/api/business/payment-proof`](../../src/app/api/business/payment-proof/route.ts) para subir comprobantes al bucket `payment_proofs` (compatible con sesiones normales y enlaces mágicos) y ejecutar pre-verificación gratuita con Gemini si `GEMINI_API_KEY` está configurada, degradando sin fricción a verificación manual si no aplica.
  - Nuevo componente [`BusinessClientPaySheet.tsx`](../../src/components/business/BusinessClientPaySheet.tsx) integrado en [`/business/cuenta`](../../src/app/business/cuenta/page.tsx) con botón **Reportar Pago Móvil** (abono general FIFO por antigüedad con vista previa en vivo) y **Abonar** por factura, copia en 1 toque de los datos y monto en Bs., subida de comprobante y sección **Pagos por aplicar** (`EN_REVISION`).
  - Nuevas acciones `approveB2BClientPaymentAction` y `rejectB2BClientPaymentAction` en [`src/app/business/panel/actions.ts`](../../src/app/business/panel/actions.ts) exclusivas para `owner` / `admin`, y componente [`BusinessPendingPaymentsSection.tsx`](../../src/components/business/panel/BusinessPendingPaymentsSection.tsx) en `Actividad` para revisar el comprobante, ver la pre-revisión IA y aprobar/aplicar o rechazar en 1 toque.
- **Corrección de recursión infinita RLS entre `orders` y `routes` (`fix/orders-rls-recursion` — migración `20261207_fix_orders_routes_rls_recursion.sql` aplicada en Supabase):**
  - Creado el esquema no expuesto `private` con funciones `SECURITY DEFINER` (`private.is_route_shopper(uuid)` y `private.client_has_active_order_on_route(uuid)`) y actualizadas las políticas RLS de `public.orders` y `public.routes` (`TO authenticated`) para romper la dependencia circular al confirmar planes en `/cliente/onboarding`.
- **Desglose desplegable de tarifa transparente en `/cliente/pagar/[id]` (`feat/pagar-breakdown-dropdown`):**
  - Simplificado el resumen de [`PaymentCheckoutClient.tsx`](../../src/components/cliente/PaymentCheckoutClient.tsx) para mostrar por defecto solo el **Total a pagar** (USD y Bs.) con botón desplegable `Ver desglose` / `Ocultar desglose` de 2 ítems (`Botellones 20 L` y `Llevarlos hasta tu puerta`).
- **QR de Pago Móvil en `/cliente/pagar/[id]` (`feat/pago-movil-qr`):**
  - Agregada la imagen recortada del QR (`public/images/pago-movil-qr.png`) dentro de la pestaña `Pago Móvil (Bs.)` en [`PaymentCheckoutClient.tsx`](../../src/components/cliente/PaymentCheckoutClient.tsx).
- **Historial de abonos por comercio, feed de movimientos en Resumen y enlace de compras a mayoristas (`feat/b2b-abonos-feed-mayoristas`):**
  - Agregada la pestaña `Abonos (N)` dentro de [`BusinessClientDetailView.tsx`](../../src/components/business/panel/BusinessClientDetailView.tsx) para consultar el historial cronológico de abonos de cada comercio.
  - Agregado el feed **Movimientos recientes** en [`BusinessSummaryTab.tsx`](../../src/components/business/panel/BusinessSummaryTab.tsx) (con filtros `Todos`, `Facturas`, `Abonos`, `Mayoristas`) unificando facturas agregadas, abonos recibidos, facturas pagadas, compras a mayoristas y pagos a mayoristas.
  - Habilitado el selector opcional **Enlazar a factura / pedido** en [`BusinessFinancesTab.tsx`](../../src/components/business/BusinessFinancesTab.tsx) al registrar compras a mayoristas, y actualizado el cálculo de **Ganancia mes** en [`src/app/business/panel/page.tsx`](../../src/app/business/panel/page.tsx) para usar costos reales enlazados por factura.
- **Tasa Binance USDT en mayoristas, separación de historial de abonos y feed contable (`feat/b2b-usdt-mayoristas-y-feed-contable`):**
  - Agregada la opción de tasa `USDT` (Binance) al registrar abonos a mayoristas en [`BusinessFinancesTab.tsx`](../../src/components/business/BusinessFinancesTab.tsx).
  - Separado `Historial de abonos` en un selector superior independiente dentro de [`BusinessClientDetailView.tsx`](../../src/components/business/panel/BusinessClientDetailView.tsx).
  - Refinado el feed de [`BusinessSummaryTab.tsx`](../../src/components/business/panel/BusinessSummaryTab.tsx): eliminada la duplicación de `Factura pagada`, agrupados los abonos generales (FIFO) en una sola entrada desplegable, incluidos los gastos operativos y estandarizados los colores (verde ingresos, naranja por cobrar, rojo egresos).

---

## Notas operativas vigentes

- **WhatsApp Cloud API:** actualmente en modo simulación / enlace `wa.me` porque `WHATSAPP_ACCESS_TOKEN` y `WHATSAPP_PHONE_NUMBER_ID` están vacíos en entorno.
- **ESLint CLI (`npm.cmd run lint`):** `next lint` actualmente solicita configuración interactiva al no existir archivo `eslint.config.*`; el chequeo automatizado de cada sesión usa `npm.cmd run check` (`typecheck` + `build`).
- **Archivo local de secretos:** en la raíz existe `variables_de_entorno_env_local_suscrito.env.local.txt` (ignorado por Git vía `*.env.local.txt`); conviene respaldarlo en un gestor seguro de contraseñas y borrarlo del disco local del repo cuando ya no se necesite.

---

## Backlog priorizado para próximas sesiones ("1 sesión = 1 cambio")

1. **Mantenimiento base Suscrito (`v1.0.0`):** conectar remoto Git (GitHub), configurar `eslint.config.mjs`, pruebas unitarias (`pricing.ts`, `geo.ts`, `business.ts`) y WhatsApp Cloud API real.
