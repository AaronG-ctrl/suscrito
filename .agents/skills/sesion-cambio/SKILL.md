---
name: sesion-cambio
description: >-
  Runbook operativo para trabajar en Suscrito bajo la regla "1 sesión = 1 cambio".
  Úsalo al iniciar o cerrar cualquier tarea de nueva funcionalidad, corrección de
  bug o mantenimiento en este repositorio.
---

# Sesion-Cambio (Suscrito)

Aplica este flujo exacto en cada sesión sobre Suscrito para evitar regresiones, mantener `main` estable y documentar cada avance para la siguiente conversación.

## Paso 1: Contexto y rama limpia

1. Lee `docs/STATE.md` antes de editar código.
2. Verifica que no existan cambios pendientes ni archivos con secretos sin ignorar:
   ```powershell
   git status -sb
   ```
3. Crea una rama desde `main` acorde al tipo de cambio único:
   - `feat/<slug>`
   - `fix/<slug>`
   - `chore/<slug>`

## Paso 2: Alcance estricto

- Modifica únicamente los archivos necesarios para el **único objetivo** de esta sesión.
- Respeta siempre las invariantes técnicas definidas en `AGENTS.md`:
  - GPS 100% interno (nunca enlaces a `waze.com` o `google.com/maps`).
  - No mezclar `.bg-ocean` con `dark:bg-mint` en elementos con estado dinámico.
  - Usar `npm.cmd`, `npx.cmd` y `curl.exe` en Windows PowerShell.

## Paso 3: Verificación local

1. Ejecuta el chequeo obligatorio:
   ```powershell
   npm.cmd run check
   ```
2. Si se modificaron componentes GPS o de mapas, confirma cero enlaces externos:
   ```powershell
   Select-String -Path src\**\*.tsx -Pattern 'waze\.com|google\.com/maps'
   ```

## Paso 4: Cierre documentado y commit

1. Actualiza `docs/STATE.md` (estado actual, notas y backlog) y `CHANGELOG.md` (sección `[Unreleased]` o versión).
2. Revisa los archivos en staging para garantizar que `.env.local` o `*.env.local.txt` no estén incluidos:
   ```powershell
   git add -A
   git diff --cached --name-only
   ```
3. Registra un commit atómico y claro:
   ```powershell
   git commit -m "<tipo>: <resumen del cambio>"
   ```
4. Una vez que el usuario haya confirmado que está conforme con el plan o los cambios solicitados (y tras pasar `npm.cmd run check`), integra automáticamente en `main` (`git checkout main && git merge --no-ff <rama>`) y despliega a producción en Vercel (`npx.cmd vercel --prod --yes`).
