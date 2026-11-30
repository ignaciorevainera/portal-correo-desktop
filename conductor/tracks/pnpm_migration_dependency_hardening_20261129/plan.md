# Plan de Implementación: Migración a pnpm, Hardening de Dependencias y Saneamiento de Seguridad

## Phase 1: Actualización de Tech Stack y Migración Base a pnpm [checkpoint: 5b5efab]

- [x] Task: Actualizar `conductor/tech-stack.md` previo a la implementación (workflow Principio #2) 3c53596
  - [x] Documentar el cambio de gestor de paquetes de `npm` a `pnpm` v12.x (`packageManager`, lockfile estricto, `onlyBuiltDependencies`)
  - [x] Documentar las políticas de auditoría de dependencias (`audit:deps` en `release:check`) y la actualización planificada de Electron y Vitest

- [x] Task: Escribir y actualizar tests de contrato de toolchain y release (TDD - Red Phase) 5b5efab
  - [x] Actualizar `src/test/releaseGate.test.ts` y `src/test/internalReleasePackaging.test.ts` para validar comandos `pnpm run` y la presencia de `audit:deps` en `release:check`
  - [x] Crear `src/test/packageManagerConfig.test.ts` verificando `packageManager`, `engines`, `.nvmrc`, configuración de `pnpm` (`.npmrc` / `allowBuilds`), `pnpm-lock.yaml`, ausencia de `package-lock.json` y resolución segura en `scripts/patch-esbuild.cjs`
  - [x] Crear `src/test/devElectronScript.test.ts` definiendo el comportamiento esperado del lanzador concurrente nativo para `electron:dev` (arranque de Vite + Electron y apagado limpio sin `concurrently` implícito)
  - [x] Ejecutar los tests nuevos/actualizados y confirmar que fallan antes de implementar

- [x] Task: Migrar el repositorio de `npm` a `pnpm` y hacer pasar los tests (TDD - Green Phase) 5b5efab
  - [x] Agregar `.nvmrc`, `packageManager` y `engines` en `package.json`, y configurar `.npmrc` / `pnpm-workspace.yaml` (layout compatible con `electron-builder` en Windows y lista explícita de `allowBuilds`)
  - [x] Actualizar `scripts/patch-esbuild.cjs` para resolver `esbuild` mediante `require.resolve` (sin asumir ruta plana en `node_modules`) y verificar si el parche sigue siendo necesario
  - [x] Implementar `scripts/dev-electron.cjs` para reemplazar `concurrently` en `electron:dev`
  - [x] Actualizar los scripts de `package.json` (`release:check`, `release:build`, `audit:deps`, `electron:dev`) a `pnpm`
  - [x] Generar `pnpm-lock.yaml`, eliminar `package-lock.json` y validar `pnpm install --frozen-lockfile`
  - [x] Ejecutar `pnpm test` y confirmar todos los tests de contrato y unitarios en verde

- [x] Task: Phase Verification & Checkpoint (Refer to workflow.md) 5b5efab

## Phase 2: Saneamiento de Vitest 5, Dependencias de Producción y Transitivas [checkpoint: 07e4a26]

- [x] Task: Definir tests de contrato para overrides y auditoría de producción (TDD - Red Phase) 07e4a26
  - [x] Ampliar `src/test/packageManagerConfig.test.ts` para verificar que los overrides necesarios contra vulnerabilidades transitivas (`@azure/msal-node`, `glob`, `minimatch`) estén declarados o resueltos a versiones seguras
  - [x] Capturar estado previo con `pnpm audit` y confirmar falla del test de contrato antes del saneamiento

- [x] Task: Actualizar Vitest (3 → 5) y dependencias de testing compatibles (TDD - Green Phase) 07e4a26
  - [x] Actualizar `vitest` a `^5.x` (y revisar compatibilidad con `vite`, `jsdom` y `@testing-library/react`) eliminando `tinypool` (critical) y `@vitest/mocker` (moderate)
  - [x] Ajustar `vite.config.ts` o `src/test/setup.ts` ante cualquier cambio de API de Vitest 5 sin reducir cobertura
  - [x] Ejecutar `pnpm test` y verificar 100% de la suite unitaria en verde

- [x] Task: Corregir vulnerabilidades de producción (`@azure/msal-node`) y transitivas (`glob`, `minimatch`) 07e4a26
  - [x] Actualizar dependencias o configurar `pnpm.overrides` para corregir `@azure/msal-node` (high, vía `mssql` / `@azure/identity`) y transitivas `moderate` sin degradar `mssql` ni `electron-builder`
  - [x] Regenerar `pnpm-lock.yaml` y validar `pnpm audit --prod` en **0 vulnerabilidades**
  - [x] Ejecutar tests de `dbService`, `securityAudit` y `packageManagerConfig` confirmando todo en verde

- [x] Task: Phase Verification & Checkpoint (Refer to workflow.md) 07e4a26

## Phase 3: Actualización de Electron, Validación E2E (Playwright) y Empaquetado Windows [checkpoint: d28fd82]

- [x] Task: Validar línea base de compatibilidad de Electron y tests de proceso principal (TDD - Red/Baseline) d28fd82
  - [x] Revisar matriz de compatibilidad entre última versión estable de `electron`, `@playwright/test` (`_electron.launch`) y `electron-builder ^26.18.0`
  - [x] Ejecutar tests del proceso principal (`compatMode.test.ts`, `mainProcessOptimizations.test.ts`, `monitorSecurity.test.ts`, `windowControls.test.ts`, `monitorMainWiring.test.ts`) como línea base

- [x] Task: Actualizar Electron y eliminar vulnerabilidades restantes de runtime d28fd82
  - [x] Actualizar `electron` (desde `^34.2.0`) y `@electron/asar` si aplica, regenerando `pnpm-lock.yaml`
  - [x] Ajustar cualquier API deprecada o cambio de comportamiento en `electron/*.cjs` manteniendo las mitigaciones de EDR/GPU/sandbox y las ventanas flotantes de monitoreo
  - [x] Validar `pnpm run audit:deps` (`pnpm audit --audit-level=high`) en **0 vulnerabilidades** y documentar cualquier `moderate` residual inevitable en tooling

- [x] Task: Verificar gates de diseño, build, suite E2E completa y empaquetado dual Windows d28fd82
  - [x] Ejecutar `pnpm run audit:contrast` y `pnpm exec vitest run src/test/designContract.test.ts` (confirmando ratchet `0/0/0/1` intacto)
  - [x] Ejecutar `pnpm run build` (`tsc` + `vite build`) sin errores
  - [x] Ejecutar las 12 suites E2E (`pnpm run test:e2e`) contra el nuevo Electron y resolver cualquier regresión de lanzamiento o timing
  - [x] Ejecutar `pnpm run release:check` de punta a punta y validar el empaquetado dual `electron-builder --win` (`nsis` + `portable`), `scripts/checksums.cjs` y `src/test/artifactSecrets.test.ts`

- [x] Task: Phase Verification & Checkpoint (Refer to workflow.md) d28fd82

## Phase 4: Documentación, Verificación de Onboarding Limpio y Cierre [checkpoint: 46ab837]

- [x] Task: Actualizar documentación y scripts auxiliares con el flujo `pnpm` 46ab837
  - [x] Actualizar `README.md`, `DESIGN.md`, `scripts/measure-toast.mjs` y `conductor/tech-stack.md` con las versiones finales exactas y comandos `pnpm` (`corepack enable`, `pnpm install --frozen-lockfile`, `pnpm test`, `pnpm run release:check`)

- [x] Task: Validar instalación reproducible desde cero (simulación de terminal nueva) 46ab837
  - [x] Eliminar `node_modules` local y ejecutar `pnpm install --frozen-lockfile` validando instalación determinista sin prompts
  - [x] Ejecutar la verificación integral final: `pnpm test`, `pnpm run release:check` y `pnpm audit --audit-level=high`

- [x] Task: Phase Verification & Checkpoint (Refer to workflow.md) 46ab837
