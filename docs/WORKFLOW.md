# Workflow de desarrollo: "1 sesión = 1 cambio"

Guía operativa estándar para mantener Suscrito limpio, estable y fácil de retomar en cualquier conversación futura.

---

## 1. Inicio de sesión (Checklist de arranque)

1. Leer [docs/STATE.md](./STATE.md) completo.
2. Confirmar árbol Git limpio y ubicarse en `main`:
   ```powershell
   git status -sb
   git checkout main
   ```
3. Crear una rama específica para el **único cambio** de la sesión:
   ```powershell
   git checkout -b feat/nombre-corto   # o fix/nombre-corto | chore/nombre-corto
   ```

## 2. Regla de alcance ("1 sesión = 1 cambio")

- Define un único objetivo verificable al empezar (ej.: *"Corregir validación del PIN en rutas reales"* o *"Agregar filtro de zona en el panel admin"*).
- No mezcles mejoras cosméticas, reescrituras de módulos ajenos ni nuevas features dentro de la misma sesión. Si detectas una mejora colateral necesaria, anótala en el backlog de [docs/STATE.md](./docs/STATE.md) para su propia sesión.

## 3. Verificación obligatoria antes de cerrar

1. Compilación y tipos:
   ```powershell
   npm.cmd run check
   ```
   *(Equivale a `tsc --noEmit` + `next build` y debe terminar con código `0`.)*
2. Si el cambio tocó mapas, rutas o navegación:
   ```powershell
   Select-String -Path src\**\*.tsx -Pattern 'waze\.com|google\.com/maps'
   ```
   *(Debe devolver vacío.)*
3. Validar el flujo tocado en desarrollo local (`npm.cmd run dev`) o en preview de Vercel cuando aplique.

## 4. Cierre de sesión (Documentación + Commit)

1. Actualiza [docs/STATE.md](./docs/STATE.md): mueve lo completado a la lista de estado actual, ajusta próximos pasos y fecha.
2. Agrega una entrada breve bajo `[Unreleased]` (o nueva versión si se libera release) en [CHANGELOG.md](../CHANGELOG.md).
3. Verifica que no haya secretos ni archivos temporales en staging:
   ```powershell
   git status -sb
   git add -A
   git diff --cached --name-only
   ```
   *(Jamás debe aparecer `.env.local` ni `*.env.local.txt`.)*
4. Commit con formato convencional (`feat:`, `fix:`, `chore:`, `docs:`):
   ```powershell
   git commit -m "feat: descripcion corta y precisa del cambio"
   ```
5. Si el cambio fue probado y aprobado, intégralo a `main`:
   ```powershell
   git checkout main
   git merge --no-ff feat/nombre-corto
   ```

## 5. Despliegue seguro a Vercel y rollback

- **Cambios riesgosos o de UI compleja:** despliega primero un Preview con `npx.cmd vercel` y pruébalo en móvil antes de promover.
- **Producción (solo tras aprobar verificación):**
  ```powershell
  npx.cmd vercel --prod --yes
  ```
- **Comprobación post-deploy:** verificar HTTP `200` en `/` y códigos esperados en rutas protegidas (`/admin/gps-demo` -> `307`, `/api/geo/route` -> `401` sin sesión).
- **Rollback si algo falla en producción:** usa `git revert` en una nueva rama o revierte el despliegue anterior en Vercel.

## 6. Plantilla para abrir una sesión nueva

Copia y pega este bloque al iniciar cada nueva conversación:

```text
Lee AGENTS.md y docs/STATE.md.
Objetivo único de esta sesión: <describe aquí el único cambio>.
Trabaja en una rama dedicada, verifica con npm.cmd run check y actualiza docs/STATE.md y CHANGELOG.md al terminar.
```
