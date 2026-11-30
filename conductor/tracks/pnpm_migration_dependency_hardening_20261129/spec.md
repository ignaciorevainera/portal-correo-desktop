# Especificación: Migración a pnpm, Hardening de Dependencias y Saneamiento de Seguridad en Electron

## 1. Overview
Mantener Electron como runtime de escritorio de **Portal Correo Desktop** —preservando la arquitectura React 19 + Tailwind CSS v4 + Radix UI, el contrato visual de `DESIGN.md`, las mitigaciones corporativas de EDR/RDP/VMs y la suite E2E de Playwright— migrando el gestor de paquetes de `npm` a `pnpm` y saneando las vulnerabilidades de dependencias actuales (15 reportadas por `npm audit`: 2 críticas, 4 altas y 9 moderadas). El objetivo es garantizar instalaciones reproducibles, seguras y libres de dependencias obsoletas en cualquier terminal nueva de desarrollo y blindar el pipeline de release.

## 2. Functional Requirements

### FR-1: Actualización Previa del Tech Stack
- Actualizar `conductor/tech-stack.md` antes de iniciar la implementación (conforme a `conductor/workflow.md`), documentando la adopción de `pnpm` v12.x, políticas de lockfile estricto, control de lifecycle scripts y las nuevas líneas de versión de Electron y Vitest.

### FR-2: Migración de `npm` a `pnpm` y Entorno Reproducible
- Definir `packageManager` (`pnpm@12.x`) y `engines` (`node`, `pnpm`) en `package.json`, junto con `.nvmrc` para fijar la versión de Node en nuevas terminales.
- Configurar `pnpm` (`.npmrc` / `pnpm-workspace.yaml` según corresponda en pnpm 12) con:
  - Layout compatible con empaquetado Windows de `electron-builder` (`nsis` + `portable`).
  - Lista explícita de `onlyBuiltDependencies` para impedir la ejecución no autorizada de scripts `postinstall` de terceros.
- Generar `pnpm-lock.yaml` y eliminar `package-lock.json` del repositorio.
- Migrar todas las invocaciones `npm run` / `npm test` / `npm install` a `pnpm` en `package.json`, `scripts/measure-toast.mjs`, `README.md` y `DESIGN.md`.
- Adaptar `scripts/patch-esbuild.cjs` para localizar `esbuild` de forma independiente del layout de `node_modules` (vía resolución de módulo o verificación de si el parche sigue aplicando) sin fallar bajo `pnpm`.
- Resolver la dependencia implícita de `concurrently` en el script `electron:dev` para que funcione bajo el aislamiento estricto de `pnpm` (mediante script Node nativo sin sumar dependencias externas innecesarias).

### FR-3: Saneamiento Completo de Vulnerabilidades
- Actualizar `electron` desde `^34.2.0` a la versión estable más reciente compatible con `@playwright/test` (`_electron.launch`) y `electron-builder ^26.18.0`, eliminando los advisories `high` de `electron` y `extract-zip`.
- Actualizar `vitest` desde `^3.0.5` a `^5.x`, eliminando la vulnerabilidad `critical` de `tinypool` y las `moderate` de `@vitest/mocker`, adaptando configuración o helpers de test que requieran ajuste de API.
- Resolver las 2 vulnerabilidades `high` de producción en `@azure/msal-node` (transitiva de `mssql` vía `@azure/identity`) y las transitivas `moderate` (`glob`, `minimatch`) mediante actualización directa o `pnpm.overrides` verificando compatibilidad con `mssql` y `electron-builder`.

### FR-4: Gate de Auditoría de Dependencias en `release:check`
- Incorporar el script `audit:deps` (`pnpm audit --audit-level=high`) e integrarlo en `release:check` antes del build y E2E.
- Actualizar `src/test/releaseGate.test.ts` y `src/test/internalReleasePackaging.test.ts` (siguiendo TDD) para exigir el uso de `pnpm`, la presencia de `audit:deps` en `release:check` y la integridad del empaquetado dual.

## 3. Non-Functional Requirements
- **Cero regresión de diseño y usabilidad:** `DESIGN.md`, `audit:contrast` (exit 0) y `designContract.test.ts` (ratchet `0/0/0/1`) deben permanecer intactos.
- **Compatibilidad corporativa Windows:** Preservar el modo software por defecto (`--disable-gpu`, `--disable-gpu-sandbox`), el relanzamiento automático `--no-sandbox`, el Security Gatekeeper, las hasta 4 ventanas flotantes de monitoreo (`monitorWindows.cjs`) y `asarUnpack` de `resources/bin/vncviewer.exe`.
- **Onboarding determinista:** En una terminal Windows nueva, clonar el repo y ejecutar `pnpm install --frozen-lockfile` debe reproducir exactamente el árbol de dependencias sin prompts interactivos.

## 4. Acceptance Criteria
1. `package-lock.json` eliminado y `pnpm-lock.yaml` commiteado; `pnpm install --frozen-lockfile` completa con exit 0 desde un `node_modules` limpio.
2. `pnpm audit --audit-level=high` y `pnpm audit --prod` finalizan con **0 vulnerabilidades** (`high`/`critical`), con cualquier `moderate` residual inevitable en tooling documentada explícitamente.
3. `pnpm test` (suite unitaria completa bajo Vitest 5) pasa al 100%.
4. `pnpm run audit:contrast` y `pnpm exec vitest run src/test/designContract.test.ts` pasan en verde.
5. `pnpm run build` (`tsc` + `vite build`) y `pnpm run test:e2e` (las 12 suites Playwright sobre el nuevo Electron) pasan al 100%.
6. `pnpm run release:check` pasa de punta a punta incluyendo `audit:deps`, y el empaquetado `electron-builder --win` genera instalador NSIS y ejecutable Portable válidos con `checksums.cjs` y `artifactSecrets.test.ts` en verde.
7. `conductor/tech-stack.md`, `README.md` y `DESIGN.md` actualizados con el flujo `pnpm`.

## 5. Out of Scope
- Migración a Rust o Tauri v2.
- Incorporación de Docker / Dev Containers.
- Cambios de UI, flujos funcionales (SQL, VNC, MSRA, KACE, Monitor) o migración de `electron/*.cjs` a ESM/TS.
