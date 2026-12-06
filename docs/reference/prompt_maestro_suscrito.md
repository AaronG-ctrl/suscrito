# SUSCRITO — PROMPT MAESTRO DE DESARROLLO (ANTIGRAVITY)

> **Instrucción para el agente:** Lee este documento completo junto con `suscrito_ai_prompts.md`, `suscrito_whatsapp_templates.md` y la imagen `branding.png` antes de escribir cualquier línea de código.

---

## 1. VISIÓN DEL PRODUCTO
**Suscrito** es una aplicación web progresiva (**PWA**, *mobile-first*) para suscripciones de recarga recurrente de botellones de agua potable de 20L (y futura expansión a despensa/limpieza) en Caracas, Venezuela (piloto inicial: **Terrazas de las Acacias / Av. Victoria**).

* **Propuesta de valor:** *"Tu hogar en piloto automático"*.
* **Pilares de confianza (UX):**
  1. **Cero amarres ni cobros automáticos:** Siempre se avisa 24h antes (`T-24h`). El cliente confirma y reporta su pago manualmente (Pago Móvil a tasa BCV o Zelle) o salta/pausa la entrega en 1 clic.
  2. **Rostro conocido y seguridad:** Antes de llegar, el cliente ve nombre, foto y placa del comprador + un **PIN único de entrega de 4 dígitos**.
  3. **Control de envases:** Seguimiento transparente de botellones entregados vs. envases vacíos devueltos (`bottle_balance`).

---

## 2. STACK TECNOLÓGICO Y ESTADO ACTUAL (PRE-CONFIGURADO)
* **Framework:** Next.js (App Router, TypeScript).
* **Estilos:** Tailwind CSS.
* **Base de Datos, Auth y Storage:** Supabase (PostgreSQL).
* **Inteligencia Artificial:** Google Gemini API (`@google/generative-ai`) con salida JSON estricta (`responseMimeType: "application/json"`).
* **Mensajería:** WhatsApp Cloud API (Meta).

### ⚠️ REGLAS CRÍTICAS DE INFRAESTRUCTURA
1. **Supabase YA ESTÁ 100% CONFIGURADO:**
   * Las tablas (`system_config`, `zones_slots`, `users`, `products`, `subscriptions`, `routes`, `orders`, `receipt_validations`, `wallets_ledger`), el trigger de registro automático (`handle_new_user`) y todas las políticas **RLS** ya existen en producción.
   * Los 3 buckets privados de Storage ya existen: `payment_proofs`, `receipts` y `shopper_docs`.
   * **NO crees migraciones nuevas ni modifiques el esquema de Supabase.** Consulta y usa exactamente las tablas y columnas existentes.
2. **Variables de entorno:** El archivo `.env.local` ya está en la raíz del proyecto con `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY` y `CRON_SECRET`.
3. **WhatsApp Cloud API en Modo Simulación:** Como `WHATSAPP_ACCESS_TOKEN` y `WHATSAPP_PHONE_NUMBER_ID` están vacíos temporalmente, implementa `lib/whatsapp/client.ts` en **Modo Simulación**: registra el payload en consola y ofrece botones directos `https://wa.me/...` con el texto prellenado usando las plantillas de `suscrito_whatsapp_templates.md`. Cuando las variables existan, debe disparar automáticamente a la API real de Meta.

---

## 3. IDENTIDAD VISUAL Y BRANDING (ESTILO FINTECH)
Usa `branding.png` como referencia visual para el logo, barra de navegación, favicon e íconos PWA.

* **Paleta de Colores:**
  * Primario (Azul Confianza): `#0A2540` (encabezados, texto principal, barra superior, botones oscuros).
  * Acento (Menta Suscrito): `#00D4B2` (CTAs principales, badges activos, éxito). Hover: `#00B89A`.
  * Fondo Base (Tarjetas): `#FFFFFF`.
  * Fondo App: `#F6F9FC`.
  * Bordes: `#E2E8F0` (`border-slate-200`).
  * Texto Secundario: `#425466`.
  * Semánticos: Éxito `#10B981` (`#ECFDF5`), Pendiente `#F59E0B` (`#FFFBEB`), Error/Incidencia `#EF4444` (`#FEF2F2`).
* **Tipografía y UI:** `Plus Jakarta Sans` o `Inter` (`next/font/google`). Usar `tabular-nums` en todos los precios ($ USD, Bs. y tasa BCV). Esquinas `rounded-xl` en tarjetas, `rounded-lg` en botones/inputs y sombras sutiles (`shadow-sm`).

---

## 4. ROLES Y FLUJOS PRINCIPALES

### A. Rol `cliente` (`/cliente/*`)
1. **Onboarding IA (`/cliente/onboarding`):**
   * Formulario rápido: tipo de perfil (`hogar` | `comercio`), cantidad de personas, si tiene envases propios, si tiene ascensor y bloque horario preferido.
   * Llama a `/api/ai/onboarding` (Gemini API usando `ONBOARDING_SYSTEM_PROMPT` de `suscrito_ai_prompts.md`).
   * Muestra el plan sugerido, permite ajustarlo y activa la suscripción en `subscriptions`.
2. **Dashboard (`/cliente/dashboard`):**
   * Muestra próxima entrega, saldo de envases (`bottle_balance`), botón de **Pausar / Saltar semana en 1 clic** y estado del pedido activo.
   * Si el pedido está `EN_RUTA`, muestra foto/nombre/placa del comprador y el **PIN de 4 dígitos**.
3. **Confirmación y Pago Manual (`/cliente/pagar/[id]`):**
   * Muestra total en USD y conversión automática a Bolívares usando `system_config.tasa_bcv_bs`.
   * Muestra datos de Pago Móvil y Zelle desde `system_config` con botón de copiar rápido.
   * Permite subir el capture al bucket privado `payment_proofs`, guarda la ruta en `orders.payment_proof_url` y cambia el estado a `PAGO_EN_REVISION`.

### B. Rol `comprador` (`/comprador/*`)
1. **Mis Rutas (`/comprador/dashboard`):** Lista de rutas asignadas (`routes`) con resumen de botellones totales a cargar.
2. **Compra y Auditoría OCR (`/comprador/ruta/[id]/comprar`):**
   * Checklist consolidado de botellones a comprar en el llenadero.
   * Subida de foto de la factura al bucket `receipts`.
   * Llama a `/api/ai/validate-receipt` (Gemini API usando `RECEIPT_OCR_SYSTEM_PROMPT` de `suscrito_ai_prompts.md`) y guarda el resultado en `receipt_validations` (`aprobado` o `incidencia`).
3. **Reparto y Entrega (`/comprador/ruta/[id]/reparto`):**
   * Botón "Iniciar Ruta" (pasa pedidos a `EN_RUTA` y dispara notificación WhatsApp).
   * Para cada parada: campo para ingresar el **PIN de 4 dígitos** del cliente, registrar `bottles_delivered` y `bottles_returned`, y marcar `ENTREGADO`.
   * Botón de contingencia **"Cliente Ausente"** (sube foto de fachada y pasa a `AUSENTE`).

### C. Rol `admin` (`/admin/*`)
1. **Centro de Control (`/admin/dashboard`):**
   * **Aprobación de pagos:** Lista de pedidos en `PAGO_EN_REVISION` con visor seguro (URL firmada de Supabase Storage) del comprobante para aprobar (`CONFIRMADO_PAGADO`) o rechazar en 1 clic.
   * **Configuración rápida:** Editar `tasa_bcv_bs` y datos bancarios en `system_config`.
   * **Gestión de Rutas:** Agrupar pedidos confirmados en una ruta y asignarla a un comprador.
   * **Auditoría y Billeteras:** Revisar incidencias OCR en `receipt_validations` y movimientos de `wallets_ledger`.

### D. Automatización (Cron T-24h)
* Endpoint `/api/cron/t24h` protegido por header `Authorization: Bearer ${CRON_SECRET}` que busca suscripciones activas para el día siguiente, genera órdenes en `PENDIENTE_CONFIRMACION` y dispara la plantilla `suscrito_confirmacion_t24h`.

---

## 5. PLAN DE EJECUCIÓN POR FASES (OBLIGATORIO)
**No escribas código todavía.** Presenta primero el plan detallado y la estructura de carpetas para mi aprobación, respetando estas 4 fases:

1. **Fase 1:** Estructura Next.js (App Router + PWA manifest), conexión Supabase (Auth + SSR + middleware de roles), layout base con `branding.png` y paleta Tailwind.
2. **Fase 2:** Flujo completo del Cliente (Onboarding IA con Gemini, Dashboard, Pausar/Saltar y Pago Manual con subida a `payment_proofs`).
3. **Fase 3:** Flujo completo del Comprador (Rutas, Checklist de compra, Auditoría OCR con Gemini en `receipts` y Entrega con PIN + Ausente).
4. **Fase 4:** Panel `/admin` (Aprobación de pagos con visor de comprobantes, Tasa BCV, Rutas, Incidencias OCR, Billeteras) + Endpoint Cron T-24h y Modo Simulación WhatsApp.