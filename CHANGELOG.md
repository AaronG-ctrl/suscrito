# Changelog

Todos los cambios notables de **Suscrito** se registrarán en este archivo siguiendo una entrada por sesión/cambio.

El formato está basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).

## [Unreleased]

## [1.0.0] - 2026-12-06

### Added
- Versión estable inicial aprobada en producción (`https://suscrito-omega.vercel.app`).
- Flujos completos por rol (`cliente`, `comprador`, `admin`) protegidos por middleware y RLS en Supabase.
- Onboarding inteligente con Gemini, precheck de pagos (Pago Móvil / Binance) y OCR de facturas.
- Navegación GPS 100% in-app (`DriverNavigationOverlay`) con OSRM en español, tiles minimalistas Esri World Street Map en modo claro y oscuro, zoom cercano (`18.5`), control táctil libre, rotación Heading-Up y botón `Auto` / `Centrar`.
- Simulador integral de GPS en `/admin/gps-demo` (Los Símbolos -> Terrazas de las Acacias, PIN demo `4829`).
- Documentación de proyecto y flujo **"1 sesión = 1 cambio"** (`AGENTS.md`, `README.md`, `docs/ARCHITECTURE.md`, `docs/WORKFLOW.md`, `docs/STATE.md`, `.env.example`, `.agents/skills/sesion-cambio/SKILL.md`), archivos de referencia organizados en `docs/reference/` y línea base Git (`main` + tag `v1.0.0`).
