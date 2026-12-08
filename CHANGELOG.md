# Changelog

Todos los cambios notables de **Suscrito** se registrarán en este archivo siguiendo una entrada por sesión/cambio.

El formato está basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).

## [Unreleased]

### Fixed & Added
- **Aislamiento de Suscrito Negocios y vista previa WhatsApp sin referencias a Hogar (`feat/negocios-only-magic-links`):**
  - Restringido el botón de cambio **Negocios → Hogar** en `BusinessShell.tsx` para mostrarse únicamente cuando `isAdmin` es verdadero.
  - Agregada `metadata` propia (título, descripción, Open Graph y Twitter) en `src/app/business/layout.tsx` para **Suscrito Negocios**, evitando que los enlaces directos (`/business`) y enlaces mágicos (`/business/acceso/[token]`) muestren mensajes sobre botellones de agua en la vista previa de WhatsApp.
- **Tasa Binance USDT en mayoristas, separación de historial de abonos y feed contable (`feat/b2b-usdt-mayoristas-y-feed-contable`):**
  - Agregada la opción `USDT` (Binance) al registrar abonos a mayoristas en `BusinessFinancesTab.tsx`.
  - Separado `Historial de abonos` de los filtros de facturas mediante un selector superior en `BusinessClientDetailView.tsx`.
  - Refinado el feed contable en `BusinessSummaryTab.tsx`: abonos generales (FIFO) agrupados en una sola entrada desplegable, eliminada la duplicación de `Factura pagada`, incluidos gastos operativos y colores consistentes (verde abonos, naranja facturas por cobrar, rojo compras/pagos/gastos).
- **Historial de abonos, feed de movimientos y enlace de compras a mayoristas (`feat/b2b-abonos-feed-mayoristas`):**
  - Agregada la pestaña `Abonos (N)` en `BusinessClientDetailView.tsx` para ver el historial de abonos dentro de cada comercio.
  - Agregado el feed **Movimientos recientes** en `BusinessSummaryTab.tsx` (filtros `Todos`, `Facturas`, `Abonos`, `Mayoristas`) con facturas agregadas, abonos recibidos, facturas pagadas, compras a mayoristas y pagos a mayoristas.
  - Agregado selector opcional **Enlazar a factura / pedido** en `BusinessFinancesTab.tsx` al registrar compras a mayoristas y actualizado el cálculo de **Ganancia mes** en `src/app/business/panel/page.tsx` para reflejar costos reales enlazados.
- **QR de Pago Móvil en `/cliente/pagar/[id]` (`feat/pago-movil-qr`):**
  - Agregado el QR recortado (`public/images/pago-movil-qr.png`) en la pestaña `Pago Móvil (Bs.)` de `PaymentCheckoutClient.tsx`.
- **Desglose desplegable en `/cliente/pagar/[id]` (`feat/pagar-breakdown-dropdown`):**
  - En `PaymentCheckoutClient.tsx`, el resumen del pedido muestra por defecto únicamente **Total a pagar** (USD y Bs.) con un menú desplegable (`Ver desglose` / `Ocultar desglose`) que agrupa los costos en 2 líneas consistentes con la tarifa transparente: `Botellones 20 L` y `Llevarlos hasta tu puerta`.
- **Corrección de recursión infinita RLS entre `orders` y `routes` (`fix/orders-rls-recursion`):**
  - Migración `20261207_fix_orders_routes_rls_recursion.sql` en Supabase: creadas las funciones `SECURITY DEFINER` `private.is_route_shopper(uuid)` y `private.client_has_active_order_on_route(uuid)` en el esquema no expuesto `private`, y actualizadas las políticas RLS `"Comprador gestiona pedidos de su ruta"`, `"Comprador actualiza entrega de su ruta"` (`public.orders`) y `"Cliente ve ubicacion de su ruta activa"` (`public.routes`) para eliminar el error `infinite recursion detected in policy for relation "orders"` al confirmar en `/cliente/onboarding`.
- **Pago Móvil directo para Negocios Clientes y aprobación por propietarias (`feat/b2b-client-pago-movil`):**
  - Migración `20261207_add_b2b_pago_movil_and_payment_review.sql` en Supabase: datos de Pago Móvil (Banco Provincial, `0412-3036279`, C.I. `14518040`, y campo `pago_movil_qr_url` listo para QR futuro) en `b2b_suppliers`, más `ai_precheck`, `reviewed_by_user_id`, `reviewed_at` y `rejection_reason` en `b2b_client_payments`.
  - Nuevo endpoint `/api/business/payment-proof` para subir comprobantes (sesión normal o enlace mágico) con pre-verificación IA gratuita opcional (degrada a revisión manual sin bloquear) y generación de URLs firmadas para revisión.
  - En `/business/cuenta` (`BusinessClientPaySheet.tsx` + `submitB2BClientPaymentAction`): opción de **Abono general** (con vista previa FIFO por antigüedad) o **Abono a una factura**, datos de Pago Móvil copiables en 1 toque, equivalente en Bs. y estado **Pagos por aplicar** (`EN_REVISION`).
  - En `/business/panel` (`BusinessPendingPaymentsSection.tsx` + `approveB2BClientPaymentAction` / `rejectB2BClientPaymentAction`): las propietarias (`owner` / `admin`) pueden ver el comprobante, consultar la pre-revisión IA o verificación manual y aprobar/aplicar el abono (a la factura o por antigüedad FIFO) o rechazarlo.
- **Pulido del flujo de cotizaciones B2B (`BusinessQuoteEditorSheet.tsx`, `BusinessCatalogView.tsx`, `BusinessQuoteDecisionActions.tsx`, `BusinessClientDetailView.tsx`, `BusinessOrdersTab.tsx`):**
  - El editor de cotizaciones del proveedor muestra las condiciones elegidas por el cliente en modo lectura (con botón `Editar` opcional) y mantiene fija la pantalla de resumen tras enviar el presupuesto sin reabrir el formulario por `router.refresh()`.
  - El cliente ahora puede editar productos y parámetros de entrega de una cotización (`POR_COTIZAR` o `COTIZADO`) desde `/business/cuenta` vía `/business?editQuote=[id]`, descartando automáticamente la cotización anterior al enviar la nueva.
  - Corregido el vaciado del carrito tras enviar una cotización (`hydratedSourceRef` + limpieza de `localStorage`).
  - Ocultado el botón `Abonar` en cotizaciones/pedidos cancelados o pagados en su totalidad.
- **Sincronización bidireccional en vivo B2B (`/api/business/sync-version`, `BusinessLiveSync.tsx`):**
  - Actualización automática sin recargar la página en `/business`, `/business/cuenta` y `/business/panel` cuando se solicitan cotizaciones, se envían precios (`COTIZADO`), se aprueban/rechazan presupuestos, cambian estados de despacho o se registran abonos (compatible con sesiones normales y enlaces mágicos).
- **Prellenado inteligente y protección de ficha en enlace mágico (`src/app/business/page.tsx`, `BusinessCatalogView.tsx`, `src/app/business/actions.ts`):**
  - Corregido `initialClientData` para clientes autenticados vía enlace mágico (`/business/acceso/[token]`).
  - El checkout ahora reutiliza los datos ya guardados del comercio y solicita únicamente los campos obligatorios faltantes (como teléfono o dirección), protegiendo `business_name` para evitar sobrescrituras accidentales en `b2b_clients`.

### Changed
- **Eslóganes e ícono de gota de agua (`WelcomeFlow.tsx`, `layout.tsx`, `manifest.webmanifest`, `prompts.ts`, `templates.ts`, `BusinessShell.tsx`, `ModeSwitcher.tsx`):**
  - Actualizado el eslogan de Suscrito normal de `"Tu hogar en piloto automático"` a `"Tus botellones de agua en piloto automático"`.
  - Corregido el eslogan de Suscrito Negocios a `"Tu negocio en piloto automático."`.
  - Cambiado el ícono de casita (`Home`) por una gota de agua (`Droplet`) para identificar Suscrito normal en `ModeSwitcher` y `BusinessShell`.
- **Iconos diferenciadores en etiquetas de `Seguimientos` (`BusinessOrdersTab.tsx`):**
  - Agregado un ícono específico en cada etiqueta violeta dentro de `Actividad -> Seguimientos` para diferenciarlos visualmente: `FileCheck2` (`Presupuesto listo`), `Receipt` (`Seguimiento de factura por cobrar`), `Sparkles` (`Sugerencia de pedido`), `Repeat` (`Seguimiento para nuevo pedido`) y `Bell` (`Recordatorio único`).
- **Enlaces mágicos automáticos en mensajes WhatsApp B2B (`b2bWhatsapp.ts`, `b2bFollowups.ts`, `BusinessOrdersTab.tsx`, `BusinessClientDetailView.tsx`, `BusinessQuoteEditorSheet.tsx`, `BusinessRemindersSheet.tsx`):**
  - Centralizada la resolución de enlaces con `resolveClientBusinessUrl`: cuando el comercio no está registrado (`!user_id`) y tiene `access_token`, los mensajes de **seguimiento de factura por cobrar** y **presupuesto listo** envían `/business/acceso/[token]?to=cuenta`, y las **sugerencias/seguimientos de pedido** envían `/business/acceso/[token]` para acceder directo sin pantalla de login.
  - Incluidos `user_id` y `access_token` en `PanelOrderRow.client` (`panelShared.ts`, `src/app/business/panel/page.tsx`).
- **Código de color por tipo de actividad en `Actividad` (`BusinessOrdersTab.tsx`):**
  - Agregada guía visual por color para **Cotizaciones** (ámbar), **Despachos** (celeste) y **Seguimientos** (violeta) en los filtros superiores, encabezados de sección y bordes de tarjeta.
  - Convertido el texto identificador del tipo de actividad en cada ítem (`Cotización · Por cotizar`, `Despacho · ...`, `Seguimiento · Presupuesto listo`, `Seguimiento de factura por cobrar`, `Sugerencia de pedido`, `Recordatorio único`, `Seguimiento para nuevo pedido`) en una etiqueta pill del color correspondiente.
- **Edición completa de comercio en `Ajustes` (`BusinessClientsTab.tsx`, `actions.ts`):**
  - Agregados los campos editables de **Nombre del comercio**, **Nombre del contacto**, **Teléfono** y **Dirección** (con botón **`Fijar pin GPS`** al lado) junto a rubro y tasa asignada dentro de `Configurar comercio` (`updateB2BClientProfileAction`).
  - Eliminada la sección `Acciones del comercio` y el botón `Seguimiento WA`, dejando en la parte inferior **`Copiar enlace`** junto a **`Enviar enlace`** y debajo **`Regenerar enlace (revoca el anterior)`**.
- **Seguimientos individuales aislados y periodicidad `Único` (`BusinessOrdersTab.tsx`, `BusinessFollowupFormSheet.tsx`, `b2bFollowups.ts`):**
  - Agregado el nombre del comercio en cada ítem de `Seguimientos` en `Actividad`, estandarizando los títulos a **`Seguimiento de factura por cobrar`** y **`Sugerencia de pedido`** y removiendo las etiquetas redundantes de la derecha.
  - Reemplazado el botón `Abrir` (que abría toda la bandeja): en cobranza queda únicamente **`WhatsApp`** y en seguimientos de pedido/sugerencias queda **`WhatsApp`** + **`Editar`**.
  - Eliminada la barra de búsqueda de `Actividad` y alineado el botón **`+ Seguimiento`** a la izquierda en la misma fila que los filtros (`Todo`, `Cotizaciones`, `Despachos`, `Seguimientos`).
  - Creado `BusinessFollowupFormSheet.tsx` para aislar tanto `+ Seguimiento` (con selector de comercio) como `Editar` (sin selector de comercio), incorporando la opción **`Único`** (`frequency_days = 0`) a la izquierda de `7d`, toggle `Activo/Pausado`, `Atendido` y `Eliminar`.
- **Limpieza y rotación automática en Bandeja de Seguimientos B2B (`BusinessRemindersSheet.tsx`, `src/lib/b2bFollowups.ts`):**
  - Eliminada la fila redundante de filtros `Todos / Pedidos / Facturas` y unificadas las 3 pestañas superiores (`Bandeja`, `Cobranza`, `Reposición`) sobre el mismo feed para corregir el contador de `Reposición`.
  - Simplificadas las tarjetas de seguimiento eliminando el subtítulo redundante de tipo, la caja de texto editable y el botón manual `Rotar estilo`, estandarizando las etiquetas como **`Cobranza`** y **`Reposición`**.
  - Implementada la rotación automática de estilos (1–5) en `localStorage` cada vez que se pulsa **Ir a WhatsApp**.
  - Eliminadas las sugerencias de productos complementarios no solicitados en `buildFollowupSuggestions` / `buildHumanFollowupMessage`: ahora solo se mencionan productos que el comercio sí haya pedido antes y, cuando no hay ítems en el historial, se envía un mensaje genérico con el enlace del catálogo invitando a armar una cotización sin compromiso alguno.
- **Estandarización de marca en español (`Suscrito Negocios`):**
  - Reemplazada toda referencia visible a `"Business"` por `"Negocios"` en toda la interfaz de la app (`WelcomeFlow.tsx`, `AppShell.tsx`, `ModeSwitcher.tsx`, `BusinessShell.tsx`, `src/app/business/panel/page.tsx`) y en los mensajes de WhatsApp (`panelShared.ts`, `BusinessCatalogView.tsx`, `BusinessQuoteDecisionActions.tsx`) para evitar anglicismos de cara al usuario.
- **Fase 4 modularización interna del Panel Proveedor (`src/components/business/BusinessPanelClient.tsx`, `src/components/business/panel/*`):**
  - Extraídos los módulos `panelShared.ts`, `BusinessOrdersTab.tsx`, `BusinessClientsTab.tsx`, `BusinessCatalogTab.tsx`, `BusinessSummaryTab.tsx` y `BusinessCreateOrderSheet.tsx` desde `BusinessPanelClient.tsx` para reducir el archivo orquestador de ~2,890 líneas a ~310 líneas, manteniendo intactos los exports públicos (`PanelKpis`, `PanelOrderRow`, `PanelProductRow`) y sin cambios visuales ni funcionales.
- **Fase 3 claridad financiera en `/business/cuenta` y dark mode en `/business/registro`:**
  - Reorganizados los KPIs en `src/app/business/cuenta/page.tsx` dando protagonismo al **Saldo pendiente** con su equivalente estimado en Bs. (según la tasa asignada del comercio) y moviendo `Total despachado` y `Total abonado` a una fila secundaria.
  - Anclados los presupuestos en estado `COTIZADO` bajo la sección prioritaria **`Requiere tu aprobación`** arriba del historial de pedidos.
  - Agregadas clases `dark:` al `<select>` de `Tipo de comercio` en `src/app/business/registro/page.tsx` para mantener contraste consistente en modo oscuro.
- **Fase 2 catálogo de baja fricción en `/business` (`src/components/business/BusinessCatalogView.tsx`):**
  - Compactada la cabecera del catálogo integrando **`Repetir #N`** junto al buscador, eliminando el párrafo redundante y alineando los degradados laterales de categorías con `appbg` / `#090f1a`.
  - Reemplazado el texto estático de cantidad por `QtyInput` (`inputMode="numeric"`) en tarjetas y carrito para teclear cantidades B2B directamente (1–500).
  - Resumidos los datos de entrega en el checkout para comercios con ficha completa (`Entregar a: ...` + botón `Editar`/`Listo`).
- **Fase 1 UX minimalista y agilidad en `/business/panel` (`src/components/business/BusinessPanelClient.tsx`):**
  - Agregado buscador rápido en `Pedidos` (por `#pedido`, comercio, teléfono o productos) y convertidos los pills de filtro de estado a carrusel horizontal en una sola línea para móvil.
  - Agregado buscador en `Comercios` y pill de filtro rápido **`Con saldo`** con contador de comercios con deuda pendiente.
  - Simplificadas las tarjetas de `Comercios` mostrando rubro/tasa en una línea discreta y hasta 3 acciones directas (`Invitar` o `Seguimiento`, `Ajustes`, `+ Pedido`).
  - Movidos los controles de tipo de comercio, tasa asignada (incluida tasa personalizada en Bs.), pin GPS, seguimiento WhatsApp y enlace prellenado al `BottomSheet` **"Configurar comercio"**.

### Fixed
- **Ajustes UX en `Comercios` (`fix/b2b-client-invoices-ux`):**
  - Ordenadas las facturas dentro de cada comercio de la más antigua arriba a la más nueva abajo (`order_number ASC`) en `BusinessClientDetailView.tsx`.
  - Estandarizado el orden de botones de izquierda a derecha (`Invitar → Abono → Pedido → Ajustes`) tanto en las tarjetas de `BusinessClientsTab.tsx` como en la cabecera de `BusinessClientDetailView.tsx`.
  - Reemplazado el menú desplegable manual `Entrega: ...` por etiquetas automáticas en cada factura (`Cancelado` en rojo, `Pendiente` en amarillo, o doble etiqueta `Entregado` en verde + estado de cobro).

### Added
- **Pestaña `Actividad` y fecha programada de entrega (`feat/b2b-activity-tab-and-delivery-date`):**
  - Migración SQL [`supabase/migrations/20261207_add_b2b_scheduled_delivery_date.sql`](./supabase/migrations/20261207_add_b2b_scheduled_delivery_date.sql) aplicada en Supabase: columna e índice `scheduled_delivery_date` en `b2b_orders`.
  - Nuevo [`src/components/business/BusinessDeliveryDateSelector.tsx`](./src/components/business/BusinessDeliveryDateSelector.tsx) con selección rápida `Hoy` (por defecto), `Mañana` o fecha personalizada, integrado en `/business` (`BusinessCatalogView.tsx`), `BusinessCreateOrderSheet.tsx` y `BusinessQuoteEditorSheet.tsx`.
  - Habilitada la creación de pedidos desde `/business` para comercios autenticados mediante enlace único (`src/app/business/page.tsx`).
  - Rediseñada la primera pestaña del panel como **`Actividad`** (`BusinessShell.tsx` + `BusinessOrdersTab.tsx`), sin botón `Crear pedido`, con filtros **`Todo` · `Cotizaciones` · `Despachos` · `Seguimientos`**, prioridad por antigüedad en cotizaciones, orden cronológico en despachos y seguimientos (incluyendo presupuestos `COTIZADO` esperando aprobación), botón directo **`+ Seguimiento`** para programar seguimientos manuales y eliminación de botones redundantes (`Bandeja WA` y `Configurar todos →`).
- **Abonos por antigüedad (FIFO) + vista de facturas por comercio (`feat/b2b-fifo-payments-and-client-detail`):**
  - Cargado en `b2b_client_payments` el abono histórico de **Chill Sushi (\$500,00 del 25/11/2026)** distribuido automáticamente por antigüedad en `#006` (\$71), `#007` (\$251) y `#008` (\$178).
  - Actualizada `recordB2BClientPaymentAction` (`src/app/business/panel/actions.ts`) para aplicar abonos por antigüedad (FIFO por `order_number ASC`) limitados al saldo pendiente total, manteniendo el modo de factura específica.
  - Creado [`src/components/business/panel/BusinessClientPaymentSheet.tsx`](./src/components/business/panel/BusinessClientPaymentSheet.tsx) con selector de modo (`Por antigüedad (auto)` vs `Factura específica`) y vista previa en vivo de distribución FIFO.
  - Creada [`src/components/business/panel/BusinessClientDetailView.tsx`](./src/components/business/panel/BusinessClientDetailView.tsx) dentro de `Comercios` al pulsar la tarjeta de un comercio, mostrando todas sus facturas, acciones por factura y creación de pedidos con el comercio preseleccionado/bloqueado (`lockedClient` en `BusinessCreateOrderSheet.tsx`).
- **Acceso directo por enlace único por comercio (`feat/b2b-magic-link`):**
  - Migración SQL [`supabase/migrations/20261206_add_b2b_client_magic_links.sql`](./supabase/migrations/20261206_add_b2b_client_magic_links.sql) aplicada en Supabase: columna `access_token` única con default aleatorio en `b2b_clients`.
  - Nuevo endpoint [`src/app/business/acceso/[token]/route.ts`](./src/app/business/acceso/%5Btoken%5D/route.ts) y helper [`src/lib/b2bMagicSession.ts`](./src/lib/b2bMagicSession.ts) para autenticar comercios vía cookie `HttpOnly` firmada (HMAC-SHA256, 90 días, invalidable al regenerar token).
  - Integrado en `getUserB2BContext`, `/business`, `/business/cuenta` y acciones de cliente (`createB2BOrderAction`, `respondToB2BQuoteAction`, `updateOwnB2BClientProfileAction`).
  - Botón **Invitar** y modal **Configurar comercio** en `BusinessClientsTab.tsx` actualizados para compartir/copiar/regenerar el enlace directo por WhatsApp; opción discreta en `BusinessClientProfileButton.tsx` (`upgradeMagicClientToAccountAction`) para crear acceso con correo y contraseña cuando el comercio lo desee.
- **Selector de días de crédito y carga inicial de comercios Insumos Fasano (`feat/b2b-credit-days-and-fasano-clients`):**
  - Migración SQL [`supabase/migrations/20261206_add_b2b_order_credit_days.sql`](./supabase/migrations/20261206_add_b2b_order_credit_days.sql) aplicada en Supabase: columna `credit_days` en `b2b_orders` y default de `14` días en `b2b_clients.payment_terms_days`.
  - Nuevo componente [`src/components/business/BusinessCreditDaysSelector.tsx`](./src/components/business/BusinessCreditDaysSelector.tsx) integrado en `BusinessCreateOrderSheet.tsx` y `BusinessQuoteEditorSheet.tsx` para seleccionar días de crédito (`7`, `14`, `21`, `30` o personalizado) al confirmar/crear pedidos a crédito, recalculando la fecha de vencimiento al aprobar presupuesto en `respondToB2BQuoteAction`.
  - Visibilidad mejorada en `BusinessOrdersTab.tsx` para facturas sin ítems detallados (notas, fecha de vencimiento y desglose de IVA) y formato de numeración con ceros a la izquierda (`formatB2BOrderNumber`, ej. `#001`, `#006`, `#071`) alineado con la secuencia real de Insumos Fasano (próximo pedido `#072`).
  - Cargados en Supabase los 5 comercios de Insumos Fasano (`Kava Fish`, `Chill Sushi`, `Poke Pok`, `Koko Sushi`, `Grupo Gastronómico Koll`) con sus facturas pendientes e históricas.
- **Suscrito Business (Tasas por cliente y Opciones avanzadas de tasa):**
  - Migración SQL [`supabase/migrations/20261206_add_b2b_client_rates.sql`](./supabase/migrations/20261206_add_b2b_client_rates.sql) aplicada en Supabase: `preferred_rate_type` y `custom_rate_bs` en `b2b_clients`, más `exchange_rate_type` y `exchange_rate_label` en `b2b_orders` y `b2b_client_payments`.
  - Creados [`src/lib/b2bRates.ts`](./src/lib/b2bRates.ts), [`src/components/business/BusinessRateSelector.tsx`](./src/components/business/BusinessRateSelector.tsx) y [`src/components/business/BusinessAdvancedRatesSheet.tsx`](./src/components/business/BusinessAdvancedRatesSheet.tsx) con soporte para BCV $, BCV €, USDT (Binance vía API pública con override manual), combinaciones promedio automáticas de 2 tasas (`BCV $ + USDT`, `BCV € + USDT`, `BCV $ + BCV €`), tasa personalizada fija y toggle opcional para mostrar precios en `/business`.
- **Suscrito Business (Flujo de Presupuesto B2B: Precios Ocultos → Cotización → Aprobación del Cliente):**
  - Migración SQL [`supabase/migrations/20261206_add_b2b_quote_workflow.sql`](./supabase/migrations/20261206_add_b2b_quote_workflow.sql) aplicada en Supabase: estados `POR_COTIZAR` y `COTIZADO` en `b2b_orders_delivery_status_check` más columnas `quoted_at`, `client_approved_at`, `client_rejected_at` y `quote_notes`.
  - Creado [`src/components/business/BusinessQuoteEditorSheet.tsx`](./src/components/business/BusinessQuoteEditorSheet.tsx) y `confirmB2BOrderQuoteAction` (`src/app/business/panel/actions.ts`) para que Insumos Fasano cotice solicitudes en `/business/panel` con precios prellenados del catálogo, ajuste por ítem, costo/margen privado, actualización opcional del catálogo y aviso directo por WhatsApp.
  - Creado [`src/components/business/BusinessQuoteDecisionActions.tsx`](./src/components/business/BusinessQuoteDecisionActions.tsx) y `respondToB2BQuoteAction` (`src/app/business/actions.ts`) para que el comercio revise el presupuesto en `/business/cuenta` y decida **Aprobar presupuesto** (pasa a `RECIBIDO` con PIN de entrega) o **Rechazar** (pasa a `CANCELADO`), con aviso 1-toque por WhatsApp.
  - Agregados `B2BPublicProduct`, `isB2BOrderBillable` (`src/types/business.ts`), `getSupplierWhatsappChannels` (`src/lib/business.ts`) y `buildB2BQuoteWhatsappText` (`src/lib/b2bWhatsapp.ts`).

### Changed
- **Panel B2B limpio de tasas en cabecera (`src/components/business/BusinessPanelClient.tsx`, `src/components/business/BusinessQuoteEditorSheet.tsx`, `src/app/business/cuenta/page.tsx`):**
  - Eliminado el selector de tasa BCV de la cabecera principal de `/business/panel`; la tasa se selecciona únicamente al cotizar, facturar, crear un pedido manual o registrar un abono, preseleccionando la tasa asignada al cliente.
  - Mostrada la tasa exacta aplicada (`formatB2BAppliedRate`) en pedidos, cotizaciones y facturas tanto para Insumos Fasano (`/business/panel`) como para el cliente (`/business/cuenta`).
- **Pantalla de bienvenida para cuentas Business (`src/app/page.tsx`, `src/components/landing/WelcomeFlow.tsx`, `src/lib/authRedirect.ts`):**
  - Extraído `resolveUserHomePath` en `src/lib/authRedirect.ts` para resolver la ruta de destino desde el servidor en `/` y en `GET /api/auth/home`.
  - Cuando el usuario abre Suscrito (`/`) con una cuenta o sesión Business (destino `/business*`), la pantalla de bienvenida muestra la etiqueta `Business` junto a `Suscrito` y cambia el eslogan a `"Negocio en modo piloto automático."` desde el primer render.
  - Al cambiar entre versión Hogar y Business desde `AppShell.tsx`, `BusinessShell.tsx`, `ModeSwitcher.tsx` o `WelcomeFlow.tsx` (`/?switch=business|hogar&to=...`), se muestra la pantalla de bienvenida animada dibujando el logo con la etiqueta y eslogan de la versión destino antes de abrir el panel.
  - Ajustados los tiempos de animación de trazado del logo en `src/app/globals.css` y la pausa de bienvenida/cambio (`1650ms` al abrir con sesión y `1850ms` al cambiar entre Hogar y Business) para una transición más natural.
- **Tarjetas del catálogo B2B (`src/components/business/BusinessCatalogView.tsx`):**
  - Eliminada la etiqueta `"Precio por cotizar"` en el pie de cada tarjeta de producto y alineados los botones de acción a la derecha (`justify-end`), manteniendo únicamente el aviso superior del catálogo.
- **Catálogo B2B con precios ocultos para clientes (`src/app/business/page.tsx`, `src/components/business/BusinessCatalogView.tsx`, `src/app/business/actions.ts`):**
  - Excluido `sale_price_usd` de la consulta del catálogo cliente y ocultados todos los montos en tarjetas, vista ampliada (`ProductImageLightbox`), barra flotante, checkout y mensajes WhatsApp; los pedidos enviados desde `/business` ahora nacen como solicitudes en estado `POR_COTIZAR`.
  - Actualizados saldos, KPIs, filtros y seguimientos en `/business/cuenta`, `/business/panel`, `BusinessFinancesTab.tsx` y `b2bFollowups.ts` para excluir `POR_COTIZAR` y `COTIZADO` mediante `isB2BOrderBillable`.

### Fixed
- **Desplazamiento horizontal en PC para las categorías del catálogo Business (`src/components/business/BusinessCatalogView.tsx`):**
  - Agregados botones de desplazamiento lateral (`ChevronLeft` / `ChevronRight`, visibles solo en pantallas `md:` cuando existe desbordamiento) y soporte de rueda del mouse vertical (`wheel`) para recorrer las categorías horizontalmente en la versión web de escritorio, manteniendo intacto el comportamiento táctil en móvil.
- **Barra flotante del carrito y botones con estilo fijo en modo oscuro al cambiar entre modo día y modo oscuro:**
  - Actualizada la barra flotante del total del carrito en `src/components/business/BusinessCatalogView.tsx` para responder al tema activo (`bg-white/95 text-ocean` en modo día y `dark:bg-[#0A2540]/95 dark:text-white` en modo oscuro).
  - Corregida la trampa de especificidad CSS en `src/app/globals.css` (`:where(html.dark) .bg-ocean`) para que las utilidades `dark:bg-*` no queden anuladas, y actualizados los botones/controles afectados en `src/components/ui/PwaInstallPrompt.tsx`, `src/components/cliente/LiveDeliveryMap.tsx` y `src/components/cliente/PaymentCheckoutClient.tsx`.
- **Caída en `/business` por invocación de helper en módulo `"use client"` (`src/app/business/page.tsx`):**
  - Extraídas `normalizeVenezuelanWhatsappDigits`, `buildB2BWhatsappUrl` y `B2BWhatsappChannel` desde `BusinessWhatsappChannels.tsx` (`"use client"`) hacia el módulo compartido `src/lib/b2bWhatsapp.ts` para permitir su uso seguro en Server Components.
- **Pantalla de bienvenida durante la redirección de sesión en `/`:**
  - Ajustado `src/middleware.ts` para dejar pasar `/` con el header `x-suscrito-authenticated` cuando el usuario ya tiene sesión activa (evitando la redirección HTTP bloqueante que dejaba la pantalla en negro/oscuro mientras cargaba el panel).
  - Creado `GET /api/auth/home` (`src/app/api/auth/home/route.ts`) para resolver la ruta de destino del usuario autenticado (`resolvePreferredReturnPath` + `suscrito_last_route`).
  - Actualizados `src/app/page.tsx` y `src/components/landing/WelcomeFlow.tsx` para mostrar inmediatamente la pantalla de bienvenida animada (logo `SuscritoLogo`, nombre `"Suscrito"` e indicador `"Abriendo tu panel..."`) mientras se resuelve y carga el panel destino.

### Changed
- **Suscrito Business (etiqueta `Business` en la cabecera de `BusinessShell.tsx`):**
  - Agregada la insignia `Business` junto al logo `SuscritoLogo` y el texto `Suscrito` en la cabecera de Suscrito Business (`src/components/business/BusinessShell.tsx`).
- **Suscrito Business (`/business/panel` — navegación inferior y pestaña Resumen en Insumos Fasano):**
  - Movido el menú principal del proveedor (`Pedidos`, `Comercios`, `Catálogo`, `Finanzas`) desde la parte superior de `BusinessPanelClient.tsx` a la barra de navegación inferior en `BusinessShell.tsx`, homologado con el mismo estilo de botones e íconos pill del resto de la app (`AppShell.tsx` y vista cliente Business) y sincronizado mediante `?tab=` y evento `suscrito:business-panel-tab`.
  - Movido el bloque de KPIs principales (`Por cobrar`, `Por pagar mayoristas`, `Ganancia mes`, `Caja libre`) a una nueva opción **Resumen** en dicha barra inferior para despejar la vista principal del panel.
  - Renombrada la etiqueta abreviada `"Por pagar may."` a `"Por pagar mayoristas"`.
- **Suscrito Business (botón compacto de regreso a Hogar en `BusinessShell.tsx`):**
  - Reemplazado el selector dual `ModeSwitcher` en la cabecera de Business (`src/components/business/BusinessShell.tsx`) por un botón compacto con ícono de casita (`Home`) — y etiqueta `Hogar` oculta en móvil (`hidden sm:inline`) — con el mismo estilo visual del botón para pasar de Hogar a Business en `AppShell.tsx`.
- **Suscrito Business (IVA a nivel de carrito y desglose Base + IVA + Total):**
  - Eliminado el selector `Sin IVA / +16% IVA` y las etiquetas `s/ IVA` / `c/ IVA` del explorador de catálogo, barra flotante y consultas por producto en `/business` (`BusinessCatalogView.tsx`), mostrando precios base limpios.
  - Creado el componente compartido `BusinessIvaSummaryCard.tsx` con selector dual **Nota de entrega (Sin IVA) ↔ Factura fiscal (+16% IVA)** aplicado sobre todo el carrito y desglose completo **Base imponible + IVA + Total** en USD y Bs. (recordando la preferencia del comercio y del pedido al repetir).
  - Homologado el modal **"Crear pedido para comercio"** en la vista del proveedor Insumos Fasano (`/business/panel` -> `BusinessPanelClient.tsx`) con lista editable del carrito del pedido, `BusinessIvaSummaryCard` y resumen Base + IVA en tarjetas de pedidos con factura fiscal.
  - Ampliado `createB2BOrderAction` (`src/app/business/actions.ts`) para retornar el desglose `subtotalUsd`, `ivaAmountUsd` e `includesIva` hacia la confirmación y mensaje WhatsApp post-pedido.

### Added
- **Suscrito Business (Cuentas de propietarias Insumos Fasano y canales WhatsApp duales):**
  - Cuentas `owner` creadas y asociadas en Supabase para **Rosa Fasano** (`0412-0156213`) y **Liset Fasano** (`0412-3036279`), con visualización de su número WhatsApp en `Equipo` (`BusinessTeamSheet.tsx` + `src/app/business/panel/page.tsx`).
  - Creado [`src/components/business/BusinessWhatsappChannels.tsx`](./src/components/business/BusinessWhatsappChannels.tsx) para mostrar ambos canales de WhatsApp con el mismo peso visual (sin jerarquía entre líneas) en `/business` (cabecera, consulta por producto, carrito invitado y confirmación de pedido).
- **Suscrito Business (Fotos reales de productos y vista ampliada en catálogo):**
  - Creado [`src/components/business/ProductImageLightbox.tsx`](./src/components/business/ProductImageLightbox.tsx) para previsualizar en vista ampliada y clara la foto de cada producto al hacer clic/tap en su miniatura, mostrando presentación, categoría, descripción, precio USD/Bs. y controles rápidos de carrito.
  - Integradas las miniaturas interactivas con indicador de lupa (`ZoomIn`) en `/business` (`BusinessCatalogView.tsx`) y en la pestaña `Catálogo` de `/business/panel` (`BusinessPanelClient.tsx`).
  - Cargadas `55` imágenes únicas en el bucket `b2b_product_images` de Supabase Storage y poblado `image_url` en los `77` productos de `b2b_products`.
- **Suscrito Business (Bandeja de Seguimientos WhatsApp para Insumos Fasano):**
  - Migración SQL [`supabase/migrations/20261206_add_b2b_client_followups.sql`](./supabase/migrations/20261206_add_b2b_client_followups.sql) con tabla `b2b_client_followups` y política RLS para miembros del proveedor (`is_b2b_supplier_member`).
  - Motor determinista `$0/mes` (`src/lib/b2bFollowups.ts`) con feed tipo bandeja de salida (`buildFollowupOutboxFeed`) para seguimientos de pedido y cobro/abono de facturas pendientes, más 5 variantes rotativas de mensaje humano autocompletado y editable (`buildHumanFollowupMessage`, `buildHumanInvoiceFollowupMessage`).
  - Panel integrado en `BusinessRemindersSheet.tsx` y `BusinessPanelClient.tsx` con filtros (`Todos`, `Pedidos`, `Facturas`), botón **Rotar estilo (1–5)**, envío manual vía `wa.me`, botón **Atendido**, gestión de seguimientos periódicos y acceso directo desde cada tarjeta en `Comercios`.
- **Suscrito Business (Sesión 9 — Tipo de Comercio y Catálogo Filtrado por Rubro):**
  - Migración `add_b2b_business_type_and_product_visibility` en Supabase: `b2b_clients.business_type` (8 rubros: `general`, `pizzeria`, `sushi_asiatica`, `hamburgueseria_fastfood`, `panaderia_pasteleria`, `restaurante_criollo`, `saludable_poke`, `charcuteria_abasto`) y `b2b_products.hidden_for_types` precargado en `33` productos específicos del catálogo real.
  - Selector de **Tipo de comercio** al crear o editar comercios en `/business/panel` (`BusinessPanelClient.tsx`), en `/business/registro` (con prellenado vía `?type=...` desde el link de invitación) y en `Mis datos` (`/business/cuenta` -> `BusinessClientProfileButton.tsx`).
  - Selector de visibilidad **"Ocultar para rubros específicos"** al crear o editar productos en `/business/panel` (`panel/actions.ts`).
  - Filtrado automático en `/business` (`BusinessCatalogView.tsx`) según el rubro del comercio con ocultamiento de categorías vacías y botón discreto **`Ver catálogo completo`** para ver todos los productos cuando se necesite.
- **Suscrito Business (Sesión 8 — Invitación 1-clic por WhatsApp y Registro Prellenado B2B):**
  - Prellenado por URL (`?name=...&phone=...`) con `Suspense` + `useSearchParams` en `/business/registro`, aviso de vinculación automática con Insumos Fasano y foco automático en el campo de correo cuando nombre y teléfono vienen prellenados.
  - Badges `Cuenta activa` / `Sin cuenta` por comercio en el tab `Comercios` de `/business/panel` (`BusinessPanelClient.tsx`), botón **Invitar** 1-clic por WhatsApp con link prellenado, copiado rápido del enlace prellenado y botón superior **Copiar link de registro** + compartir por WhatsApp.
  - Ajuste en `BusinessShell.tsx` (`businessHref={isAdmin || isSupplierView ? "/business/panel" : "/business"}`) y vinculación por teléfono normalizado (`findUnlinkedClientByPhone`) en `createB2BOrderAction` y `updateOwnB2BClientProfileAction` (`src/app/business/actions.ts`) para evitar comercios duplicados.
- **Suscrito Business (Sesión 7 — Acceso Proveedor Insumos Fasano, Registro Rápido y Vistas Aisladas Admin):**
  - Registro ultra-rápido de comercios en `/business/registro` (4 campos mínimos, vinculado automáticamente a Insumos Fasano y heredando historial por teléfono si existe) + edición de datos propios en `/business/cuenta` (`BusinessClientProfileButton.tsx`).
  - Gestión de equipo proveedor (`BusinessTeamSheet.tsx` + botón `Equipo` en `/business/panel`) para crear o vincular cuentas de Insumos Fasano (`upsertB2BSupplierMemberAction`, `removeB2BSupplierMemberAction`).
  - Separación estricta de vistas en `BusinessShell.tsx` (selector `Insumos Fasano` ↔ `Negocio cliente` exclusivo para `admin`, sin mezclar barras inferiores) y redirección inteligente post-login en `src/lib/authRedirect.ts`, `middleware.ts`, `/auth/callback` y `/login`.
- **Suscrito Business (Sesión 6 — Despacho GPS Interno y Recordatorios B2B):**
  - Integración de navegación GPS 100% interna en `/business/panel` (`BusinessGpsDispatch.tsx`): selector de pin con `AddressMapPicker`, navegación giro a giro con `DriverNavigationOverlay` y cierre de entrega validado por PIN (`updateB2BClientAddressAction`, `confirmB2BDeliveryByPinAction`).
  - Hoja de recordatorios inteligentes por WhatsApp (`BusinessRemindersSheet.tsx`) para **Cobranza** (saldos pendientes/vencidos con desglose USD/Bs) y **Reposición** (comercios ≥ 10 días sin pedido).
- **Suscrito Business (Sesión 5 — Mayoristas, Gastos y Rentabilidad Mensual):**
  - Módulo financiero `BusinessFinancesTab.tsx` y Server Actions en `src/app/business/panel/actions.ts` para alta de mayoristas (`b2b_wholesalers`), compras/retiros (`b2b_wholesaler_purchases`), abonos por nota puntual o saldo acumulado (`b2b_wholesaler_payments` en BCV `$`/`€`) y gastos operativos (`b2b_expenses`).
  - Tablero mensual de rentabilidad en `/business/panel` (selector por mes `YYYY-MM`, ventas vs. cobrado, costos de mayoristas, gastos operativos, utilidad neta, % de margen, caja libre real y top 5 comercios/productos).
- **Suscrito Business (Sesión 4 — Tasa BCV Dólar/Euro y Panel del Proveedor):**
  - Sincronización dual de **Tasa BCV Dólar ($)** y **Tasa BCV Euro (€)** en `src/lib/bcv.ts` y `system_config`, con selector `BCV $` ↔ `BCV €` en `/business`, checkout y `/business/panel`.
  - Panel interactivo `/business/panel` (`BusinessPanelClient.tsx` + `panel/actions.ts`): gestión de estados de entrega, registro de abonos parciales/totales, registro de comercios, creación de pedidos en nombre del cliente, editor de precios/costos privados con margen `$`/`%` y subida de fotos vía `/api/business/product-image`.
- **Suscrito Business (Sesión 3 — Carrito, Checkout Flexible y Repetir Pedido):**
  - Carrito persistente (`localStorage`) sobre el catálogo de `/business` con steppers táctiles, barra flotante de resumen y `BottomSheet` de checkout con selector fiscal (`Nota de entrega` vs. `Factura fiscal +16% IVA`) y modalidad de pago (`Contra entrega`, `A crédito / Abonos`, `Pago inmediato`).
  - Server Action `createB2BOrderAction` (`src/app/business/actions.ts`) con validación de precios en servidor, auto-registro/actualización en `b2b_clients`, PIN de entrega y snapshot privado de costos en `b2b_order_item_costs`.
  - Flujo **"Repetir último pedido"** en `/business` y **"Repetir pedido"** (`/business?repeat=<orderId>`) desde `/business/cuenta`, además de respaldo por WhatsApp para invitados.
- **Suscrito Business (Sesión 2 — Catálogo real Insumos Fasano):** script idempotente `scripts/seed-insumos-fasano.mjs` que carga los 77 productos reales en 8 categorías en `b2b_products`, inicializa `b2b_product_costs` y crea el bucket público `b2b_product_images`.
- Explorador interactivo `BusinessCatalogView` en `/business` con buscador en vivo, filtro por las 8 categorías, precios duales USD / Bs. (tasa BCV en vivo) y selector **Nota de entrega (sin IVA) ↔ Factura fiscal (+16% IVA)**.
- **Suscrito Business (Sesión 1 — Fundación):** esquema en Supabase con 13 tablas `b2b_*` con RLS habilitado (costos y mayoristas aislados para el proveedor, entregas y cobranzas desacopladas, IVA opcional por pedido y abonos parciales de comercios y mayoristas) + seed inicial de **Insumos Fasano**.
- Tipos y utilidades B2B (`src/types/business.ts`, `src/lib/business.ts`).
- Switcher dual **Suscrito Hogar ↔ Suscrito Business** (`ModeSwitcher`, integrado en portada `WelcomeFlow`, `AppShell`, `middleware.ts` y `/login`) junto a `BusinessShell` y las rutas `/business`, `/business/cuenta` (estado de cuenta transparente del comercio) y `/business/panel` (tablero financiero del proveedor).

### Fixed
- **Persistencia de sesión y acceso directo sin bienvenida:** cookies de autenticación persistentes (`400` días), preservación de cookies de refresco en redirecciones de `src/middleware.ts`, componente `SessionKeepAlive.tsx` al retomar la PWA móvil, y redirección automática desde `/` hacia la última ruta activa del usuario (`suscrito_last_route`) o su pantalla principal según rol/negocio.
- Eliminado solapamiento en el header móvil de `BusinessShell.tsx` / `ModeSwitcher.tsx` y simplificada la densidad visual superior en `/business` y `/business/panel`.

## [1.0.0] - 2026-12-06

### Added
- Versión estable inicial aprobada en producción (`https://suscrito-omega.vercel.app`).
- Flujos completos por rol (`cliente`, `comprador`, `admin`) protegidos por middleware y RLS en Supabase.
- Onboarding inteligente con Gemini, precheck de pagos (Pago Móvil / Binance) y OCR de facturas.
- Navegación GPS 100% in-app (`DriverNavigationOverlay`) con OSRM en español, tiles minimalistas Esri World Street Map en modo claro y oscuro, zoom cercano (`18.5`), control táctil libre, rotación Heading-Up y botón `Auto` / `Centrar`.
- Simulador integral de GPS en `/admin/gps-demo` (Los Símbolos -> Terrazas de las Acacias, PIN demo `4829`).
- Documentación de proyecto y flujo **"1 sesión = 1 cambio"** (`AGENTS.md`, `README.md`, `docs/ARCHITECTURE.md`, `docs/WORKFLOW.md`, `docs/STATE.md`, `.env.example`, `.agents/skills/sesion-cambio/SKILL.md`), archivos de referencia organizados en `docs/reference/` y línea base Git (`main` + tag `v1.0.0`).
