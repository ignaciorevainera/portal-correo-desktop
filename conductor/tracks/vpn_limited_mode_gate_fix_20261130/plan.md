# Plan de Implementación: Corrección de Security Gate y Modo VPN Limitado

## Phase 1: Diagnóstico Rápido SMB, Extracción de Dominio y Estado `LIMITED` en Main Process [checkpoint: 4918450]

- [x] Task: Extraer host y sufijo de dominio desde `uncConfigPath` y soportar fallback en `dnsResolver` (387cf34)
  - [x] Escribir tests unitarios fallidos en `src/test/bootstrap.test.ts` y `src/services/dnsResolver.test.ts` para `parseUncTarget` (FQDN válido, IPv4 sin sufijo, rutas inválidas) y resolución de hostname corto sin `USERDNSDOMAIN` ni config SQL.
  - [x] Implementar extracción pura de `{ host, domain }` en `electron/bootstrap.cjs` sin modificar las claves permitidas de `bootstrap.json`.
  - [x] Integrar el sufijo derivado como respaldo en `electron/dnsResolver.cjs` (`getNormalizedDomainSuffix`).
  - [x] Verificar que los tests pasen (Green) y refactorizar si corresponde.

- [x] Task: Pre-chequeo rápido TCP `445` y mapeo defensivo de errores SMB Windows en `UncConfigProvider` (98bd77d)
  - [x] Escribir tests unitarios fallidos en `src/test/configProvider.test.ts` cubriendo `errno: -4094` / `code: 'UNKNOWN'` en rutas UNC -> `NO_LAN_ROUTE`, timeout rápido de pre-chequeo TCP `445` (`2000 ms`) y preservación de `NO_LAN_DNS`, `NO_PERMISSION`, `NO_CONFIG` y `BAD_CONFIG`.
  - [x] Implementar pre-chequeo DNS + TCP `445` acotado y mapeo defensivo en `mapFsError` / `UncConfigProvider` (`electron/configProvider.cjs`).
  - [x] Verificar que todos los tests unitarios pasen.

- [x] Task: Sonda de alcance corporativo real y activación automática de `LIMITED` (`VPN_LIMITED`) en `securityGate` (417e7ee)
  - [x] Escribir tests unitarios fallidos en `src/services/securityGate.test.ts` verificando: (a) SMB `445` filtrado + DNS y conectividad real al host UNC -> `status: 'LIMITED'`, `code: 'VPN_LIMITED'`; (b) sin DNS -> `BLOCKED` (`NO_LAN_DNS`); (c) DNS resuelto sin respuesta real -> `BLOCKED` (`NO_LAN_ROUTE`); (d) `NO_PERMISSION`, `NO_CONFIG`, `BAD_CONFIG` nunca degradan a `LIMITED`; (e) `USERDNSDOMAIN` jamás autoriza ni degrada a `LIMITED`.
  - [x] Implementar la sonda paralela acotada (`<= 2000 ms`, TCP `443`/`80`/`3389`/`135` o fallback ICMP) y estado `STATUS.LIMITED` (`VPN_LIMITED`) en `electron/securityGate.cjs`.
  - [x] Verificar tests en verde y cobertura >80%.

- [x] Task: Integrar Modo VPN limitado en IPC handlers de `electron/main.cjs` y `electron/testHarness.cjs` (4918450)
  - [x] Escribir tests unitarios fallidos validando que en estado `LIMITED`: `pcd:search-terminal` omite SQL y usa red viva con dominio derivado; `pcd:subnet-scan-start` omite SQL y NetBIOS; `pcd:launch-vnc`, `pcd:launch-remote-smart` (rama VNC), `pcd:monitor-connect-remote` (rama VNC) y `pcd:cmd-start` (`nbtstat`, `netuser`) responden error controlado con motivo VPN.
  - [x] Actualizar `electron/main.cjs` y `electron/testHarness.cjs` (soporte de modo mock `LIMITED` para Playwright E2E).
  - [x] Confirmar todos los tests unitarios de proceso principal en verde.

- [x] Task: Phase Verification & Checkpoint (Refer to workflow.md)

## Phase 2: Arranque `CHECKING`, Banner VPN Limitado y Degradación Explícita en UI (Renderer) [checkpoint: 36dd13f]

- [x] Task: Eliminar estado inicial optimista `READY` y tipar `CHECKING` / `LIMITED` en Renderer (da59131)
  - [x] Escribir tests unitarios fallidos en `src/services/electronClient.test.ts`, `src/lib/startupErrors.test.ts` y `src/test/VpnLimitedMode.test.tsx` para estado inicial `CHECKING` (sin mostrar UI principal antes de resolver Gate) y códigos `VPN_LIMITED` / `NO_LAN_ROUTE`.
  - [x] Extender tipos `GateStatus` / `GateStatusCode` en `src/services/electronClient.ts`, `src/lib/startupErrors.ts` y actualizar `src/App.tsx` con vista neutral de verificación (`CHECKING`, sin `backdrop-blur`) manteniendo resolución inmediata en modo web/mock.
  - [x] Verificar tests en verde.

- [x] Task: Implementar banner persistente de Modo VPN limitado con reintento a acceso completo (a196371)
  - [x] Escribir tests unitarios fallidos en `src/test/VpnLimitedMode.test.tsx` cubriendo renderizado del banner cuando `gate.status === 'LIMITED'`, ausencia en `READY`, y transición en caliente `LIMITED` -> `READY` al presionar "Reintentar acceso completo".
  - [x] Crear componente compacto `src/components/VpnModeBanner.tsx` (sin `backdrop-blur`, compatible con alto contraste y escalado de texto) e integrarlo en `src/App.tsx`.
  - [x] Verificar tests en verde.

- [x] Task: Deshabilitar limpiamente funciones bloqueadas por VPN en controles de UI (36dd13f)
  - [x] Escribir tests unitarios fallidos en `src/test/QuickActionsBar.test.tsx`, `src/components/SettingsModal.test.tsx`, `src/test/NetUserFlow.test.tsx` y `src/test/VpnLimitedMode.test.tsx` comprobando deshabilitación con motivo claro de VNC, `nbtstat -A`, `net user /domain`, uptime/alertas SQL y estado de Ajustes en Modo VPN, manteniendo activos Ping, `.250`/`.231`, `tracert -d`, Escáner `/24`, Monitores flotantes, Portal MDA y MSRA (con aviso de dominio si el sondeo responde).
  - [x] Implementar propagación de `isVpnLimited` y estados deshabilitados/tooltips en `src/components/QuickActionsBar.tsx`, `src/components/OperatorContextMenu.tsx`, `src/components/Topbar.tsx`, `src/components/SettingsModal.tsx` y `src/App.tsx`.
  - [x] Verificar todos los tests unitarios de frontend en verde.

- [x] Task: Phase Verification & Checkpoint (Refer to workflow.md)

## Phase 3: Suite E2E (Playwright), Documentación y Quality Gate de Release [checkpoint: 61abac3]

- [x] Task: Agregar cobertura E2E Playwright para flujo VPN limitado y verificación de Gate (9076c2d)
  - [x] Crear `e2e/specs/12-vpn-limited-mode.spec.ts` (y actualizar POMs en `e2e/pom/` si corresponde) validando: entrada automática en Modo VPN limitado, presencia del banner, búsqueda de terminal en red viva, deshabilitación de VNC/`nbtstat`/`net user`, funcionamiento de Ping/`tracert`/Escáner, y transición a `READY` al reintentar.
  - [x] Ejecutar `pnpm run test:e2e` y confirmar paso completo sin regresiones en las 12 specs.

- [x] Task: Actualizar documentación operativa respetando Zero-Secrets (61abac3)
  - [x] Documentar el comportamiento de `Modo VPN limitado`, tiempos de detección y tabla de funcionalidades disponibles/limitadas en `docs/runbook-configuracion-inicial.md` (solo con placeholders `<EQUIPO>` y `<DOMINIO>`).
  - [x] Verificar `src/test/securityAudit.test.ts` y `src/test/artifactSecrets.test.ts`.

- [x] Task: Ejecutar validación integral de Quality & Security Gates (61abac3)
  - [x] Ejecutar `pnpm test` y `pnpm run release:check` verificando cero fallas de lint, tipos, contraste, auditoría de secretos, build y E2E.

- [x] Task: Phase Verification & Checkpoint (Refer to workflow.md)
