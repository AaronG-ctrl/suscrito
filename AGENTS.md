# Suscrito — Instrucciones para Agentes y Sesiones

**Suscrito** es una PWA hiperlocal (Caracas) de suscripción recurrente de agua potable en botellones de 20L, construida sobre **Next.js 15 (App Router) + TypeScript + Tailwind CSS + Supabase + Vercel** con presupuesto operativo objetivo de `$0/mes`.

## Filosofía obligatoria: "1 sesión = 1 cambio"

Cada sesión nueva debe ejecutar **exactamente un cambio acotado y verificable** (una feature, un fix puntual o una mejora técnica). Nunca mezcles refactors grandes ni cambios fuera del pedido actual.

### Protocolo de arranque en cada sesión
1. Lee [docs/STATE.md](./docs/STATE.md) antes de tocar código para conocer el estado vivo, lo ya desplegado y los pendientes reales.
2. Verifica el estado del repositorio con `git status -sb` y crea una rama dedicada desde `main`:
   - `feat/<nombre-corto>` para nuevas funcionalidades
   - `fix/<nombre-corto>` para correcciones de bugs
   - `chore/<nombre-corto>` para mantenimiento o documentación
3. Consulta [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) cuando necesites ubicar rutas, APIs, componentes o tablas de Supabase.

### Protocolo de cierre en cada sesión
1. Ejecuta `npm.cmd run check` (`tsc --noEmit` + `next build`) y confirma salida `0`.
2. Si modificaste mapas o navegación, verifica que existan `0` enlaces externos a Waze o Google Maps.
3. Actualiza [docs/STATE.md](./docs/STATE.md) y [CHANGELOG.md](./CHANGELOG.md).
4. Haz un commit limpio en la rama de la sesión. Una vez que el usuario haya confirmado que está conforme con el plan o los cambios solicitados (y tras pasar `npm.cmd run check`), haz merge a `main` y despliega automáticamente a producción (`npx.cmd vercel --prod --yes`), dejando el árbol de trabajo limpio (`git status -sb`).

## Reglas técnicas e invariantes críticas

- **Windows PowerShell:** ejecuta herramientas Node con `npm.cmd` y `npx.cmd`, y peticiones HTTP con `curl.exe` (evita `npm`, `npx` o `curl` sin sufijo en PowerShell).
- **GPS 100% interno en Suscrito:** la navegación giro a giro para conductores vive dentro de `src/components/navigation/DriverNavigationOverlay.tsx` + `src/app/api/geo/route/route.ts` (OSRM) + tiles sin API key de Esri World Street Map (`src/lib/mapStyle.ts`) + rotación Heading-Up. **NUNCA** agregues enlaces externos hacia `waze.com` ni `google.com/maps`.
- **Trampa de especificidad CSS en Dark Mode (`src/app/globals.css`):** la regla `html.dark .bg-ocean` tiene especificidad `(0,2,1)`, mayor que `dark:bg-mint` `(0,2,0)`. Nunca combines `.bg-ocean` con `dark:bg-mint` en botones o pills con estado activo/inactivo.
- **Seguridad y secretos:** jamás modifiques para exponer ni hagas commit de `.env.local` o archivos `*.env.local.txt`. Usa `.env.example` como plantilla pública.
- **Base de datos e infraestructura:**
  - Proyecto Supabase: `tqtoukpnlgztcttrxcsh` (todas las 9 tablas de `public` tienen RLS habilitado).
  - Proyecto Vercel: `suscrito` -> `https://suscrito-omega.vercel.app`.
  - Cron diario T-24h configurado en `vercel.json` (`0 8 * * *` `America/Caracas` -> `GET /api/cron/t24h` protegido por `CRON_SECRET` o rol `admin`).

## Referencias clave

- Estado actual y backlog: [docs/STATE.md](./docs/STATE.md)
- Arquitectura técnica: [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- Flujo detallado de trabajo: [docs/WORKFLOW.md](./docs/WORKFLOW.md)
- Skill operativa de sesión: [.agents/skills/sesion-cambio/SKILL.md](./.agents/skills/sesion-cambio/SKILL.md)
