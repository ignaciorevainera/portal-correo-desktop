# Specification: Resolución de PRs Pendientes de Dependabot (#6–#9)

## Overview
Evaluar, aplicar y validar localmente las actualizaciones de dependencias de desarrollo propuestas en los 4 Pull Requests abiertos de Dependabot en `ignaciorevainera/portal-correo-desktop`:
- **PR #6:** `jsdom` (`^26.0.0` → `31.0.1`)
- **PR #7:** `@vitejs/plugin-react` (`^4.3.4` → `5.2.0`)
- **PR #8:** `typescript` (`^5.7.3` → `7.0.2`)
- **PR #9:** `@types/node` (`^22.13.1` → `26.6.11`)

Una vez validadas con la suite completa de calidad, se sincronizarán los cambios con el repositorio remoto y se cerrarán/resolverán los PRs correspondientes.

## Functional Requirements
1. **Actualización de herramientas de testing y bundler (PR #6 y #7):**
   - Actualizar `jsdom` y `@vitejs/plugin-react` en `package.json` y `pnpm-lock.yaml`.
   - Verificar compatibilidad con `vitest`, `@testing-library/react` y `vite`.
2. **Evaluación y actualización de compilador y tipos Node (PR #8 y #9):**
   - Evaluar compatibilidad de `typescript` (`7.0.2`) con `tsconfig.json`, `vite` y el código fuente actual; corregir errores de tipado si corresponden o documentar incompatibilidades bloqueantes.
   - Evaluar compatibilidad de `@types/node` (`26.6.11`) respecto al rango `engines.node >= 22.12.0` y los tipos usados en `electron/` y `scripts/`.
3. **Documentación y sincronización en GitHub:**
   - Actualizar `conductor/tech-stack.md` si se modifican versiones documentadas explícitamente.
   - Subir los commits a `origin` y confirmar el cierre automático o manual de los PRs `#6`, `#7`, `#8` y `#9` en GitHub.

## Non-Functional Requirements
- Mantener integridad del lockfile (`pnpm-lock.yaml`) y restricciones de `pnpm-workspace.yaml` (`allowBuilds`).
- Preservar compatibilidad con Electron `45.5.0` y Node.js `>= 22.12.0`.

## Acceptance Criteria
- `pnpm test` pasa al 100% con el nuevo `jsdom`.
- `pnpm run release:check` pasa completo (`securityAudit.test.ts`, `audit:deps`, `audit:contrast`, `build` y `test:e2e`).
- No quedan PRs ni issues abiertos pendientes de esta tanda en GitHub.

## Out of Scope
- Actualizar otras dependencias fuera de `#6`, `#7`, `#8` y `#9`.
- Cambios funcionales o refactors no requeridos por compatibilidad de tipos o tests.
