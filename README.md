# Suscrito

PWA hiperlocal para gestión recurrente de suscripciones de agua potable en Caracas (clientes, compradores/conductores y administración).

- **Producción:** https://suscrito-omega.vercel.app
- **Versión estable:** `1.0.0` (etiqueta Git `v1.0.0`)

## Stack técnico

- **Frontend / Backend:** Next.js 15 (`^15.3.0`, App Router), React 19, TypeScript (`strict: true`), Tailwind CSS 3
- **Base de datos, Auth y Storage:** Supabase (`@supabase/supabase-js`, `@supabase/ssr`) con RLS en todas las tablas `public`
- **IA / OCR:** Google Gemini (`@google/generative-ai`) para onboarding inteligente, precheck de pagos y validación OCR de recibos
- **Mapas y GPS interno:** Leaflet (`leaflet`) + tiles de Esri World Street Map + enrutamiento calle a calle OSRM (`/api/geo/route`) con navegación de pantalla completa Heading-Up
- **Mensajería:** WhatsApp Cloud API con modo simulación / enlace `wa.me` cuando `WHATSAPP_ACCESS_TOKEN` está vacío

## Inicio rápido en local (Windows PowerShell)

```powershell
npm.cmd install
Copy-Item .env.example .env.local
# Completa .env.local con tus credenciales reales de Supabase, Gemini y CRON_SECRET
npm.cmd run dev
```

Verificación completa antes de cerrar cualquier cambio:

```powershell
npm.cmd run check
```

## Estructura del proyecto

```text
Suscrito/
├── .agents/skills/sesion-cambio/  # Runbook oficial de "1 sesión = 1 cambio"
├── docs/
│   ├── ARCHITECTURE.md            # Rutas, APIs, componentes, lib, esquema DB y GPS
│   ├── STATE.md                   # Estado vivo del proyecto y backlog priorizado
│   ├── WORKFLOW.md                # Guía paso a paso por sesión, Git y Vercel
│   └── reference/                 # Branding y especificaciones originales de negocio
├── public/                        # Manifest PWA e íconos
├── src/
│   ├── app/                       # App Router (auth, cliente, comprador, admin, api)
│   ├── components/                # UI modular por rol, navegación GPS y mapa
│   ├── lib/                       # Clientes Supabase/Gemini/WhatsApp, geo, pricing, bcv
│   ├── types/                     # Tipos de base de datos y dominio
│   └── middleware.ts              # Guardas de sesión y rol (/cliente, /comprador, /admin)
├── AGENTS.md                      # Reglas siempre activas para sesiones con agente IA
├── CHANGELOG.md                   # Historial de versiones y cambios por sesión
├── .env.example                   # Plantilla segura de variables de entorno
├── package.json
└── vercel.json                    # Cron diario suscrito-t24h (08:00 America/Caracas)
```

## Cómo trabajar en nuevas sesiones

Este repositorio sigue la regla **"1 sesión = 1 cambio"** descrita en [AGENTS.md](./AGENTS.md) y [docs/WORKFLOW.md](./docs/WORKFLOW.md). Al abrir una nueva conversación, apunta al agente a [docs/STATE.md](./docs/STATE.md) con un único objetivo claro.
