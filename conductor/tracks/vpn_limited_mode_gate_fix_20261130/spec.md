# Especificación: Corrección de Security Gate y Modo VPN Limitado

## 1. Resumen y Problema
Al ejecutar Portal Correo Desktop v1.4.0 desde un equipo personal fuera de dominio conectado a la VPN corporativa:
1. El firewall VPN filtra TCP `445` (SMB), provocando un cuelgue de ~22 segundos en `fs.promises.readFile` contra el share UNC.
2. Windows devuelve `ERROR_BAD_NETPATH` (`0x80070035`), que Node/libuv traduce como `code: 'UNKNOWN'` (`errno: -4094`). `mapFsError` no lo clasifica y la pantalla de bloqueo muestra `Código de referencia: UNKNOWN`.
3. `src/App.tsx` inicializa el Gate de forma optimista en `READY`, exponiendo la interfaz ~22 segundos antes de expulsar al operador a `BlockedScreen`.
4. Relevamiento en vivo sobre VPN confirmó que **ICMP (`ping`), `tracert`, DNS corporativo, `TCP 80/443`, `TCP 135`, `TCP 3389`, Portal MDA y GitHub API funcionan**, mientras que **SMB (`445`), SQL (`1433`), VNC (`5900/5901`), NetBIOS (`137/139`) y `net user /domain` (PC en `WORKGROUP`) están bloqueados**.

Este track corrige los defectos del Gate y habilita automáticamente un **Modo VPN limitado** (sin nueva infraestructura) para operar las herramientas de diagnóstico alcanzables por VPN, manteniendo bloqueo total fuera de la red corporativa.

## 2. Requisitos Funcionales

### FR-1: Detección rápida de SMB y clasificación de errores Windows
- Antes de leer el archivo UNC en `UncConfigProvider`, ejecutar resolución DNS y pre-chequeo TCP `445` con timeout acotado (`2000 ms`), eliminando la espera de ~22 s cuando SMB está filtrado.
- Actualizar `mapFsError` en `electron/configProvider.cjs` para mapear `UNKNOWN` (`errno: -4094`) sobre rutas UNC a `NO_LAN_ROUTE` (en lugar de `UNKNOWN`).
- Mantener intactos los códigos `NO_LAN_DNS`, `NO_LAN_ROUTE`, `NO_LAN_TIMEOUT`, `NO_PERMISSION`, `NO_CONFIG` y `BAD_CONFIG`.

### FR-2: Activación automática de Modo VPN Limitado (`LIMITED` / `VPN_LIMITED`)
- Extender el modelo de estados del Security Gate con `status: 'LIMITED'` y `code: 'VPN_LIMITED'`, conservando el invariante D4 (nunca autorizar por `USERDNSDOMAIN`).
- Extraer el host FQDN y el sufijo `<DOMINIO>` desde `uncConfigPath` del bootstrap (sin agregar nuevas claves a `bootstrap.json`, preservando `artifactSecrets.test.ts`).
- Cuando la lectura UNC falle por red/timeout (`NO_LAN_ROUTE` o `NO_LAN_TIMEOUT`), verificar alcance real a la red corporativa sobre el host UNC:
  1. Resolución DNS interna del host UNC.
  2. Respuesta activa de conectividad (sonda paralela rápida TCP `443`/`80`/`3389`/`135` o ICMP ping con timeout `<= 2000 ms`).
- Si ambas verificaciones pasan, activar automáticamente `status: 'LIMITED'`, `code: 'VPN_LIMITED'`, sin mostrar `BlockedScreen`.
- Si falla DNS, devolver `BLOCKED` (`NO_LAN_DNS`). Si DNS resuelve pero no hay conectividad real, devolver `BLOCKED` (`NO_LAN_ROUTE`).
- Si el fallo fue `NO_PERMISSION`, `NO_CONFIG` o `BAD_CONFIG`, mantener bloqueo estricto (no degradar a modo VPN).

### FR-3: Arranque determinístico del Gate (`CHECKING`)
- Reemplazar el estado inicial optimista `READY` en `src/App.tsx` por `CHECKING` (vista neutral de verificación breve) hasta que `checkSecurityGateStatus()` resuelva.
- Garantizar que en entornos web/mock/E2E el comportamiento siga resolviendo de forma inmediata sin regresiones.

### FR-4: Resolución de hostnames cortos y búsqueda sin SQL en Modo VPN
- Inyectar el sufijo `<DOMINIO>` derivado de `uncConfigPath` como respaldo en `dnsResolver.getNormalizedDomainSuffix()` cuando la configuración SQL no está cargada y `USERDNSDOMAIN` está vacío, permitiendo buscar hostnames cortos por VPN (ej. `PC-DEMO-001` a `PC-DEMO-001.<DOMINIO>`).
- En `pcd:search-terminal`, cuando `gateState.status === 'LIMITED'`, omitir el intento SQL (evitando timeout contra puerto `1433` filtrado) y resolver directo por red viva (`source: 'network'`).
- En el escáner de subred `/24`, cuando el Gate está en `LIMITED`, omitir las consultas SQL (`resolvePcFromIp`) y NetBIOS (`resolveViaNetbios`) que están bloqueadas, manteniendo detección ICMP y resolución DNS/ping `-a`.

### FR-5: Banner persistente y degradación explícita en UI
- Mostrar un banner compacto en el layout principal cuando `gate.status === 'LIMITED'`: informa **"Modo VPN limitado"** (sin SQL, VNC, NetBIOS ni consultas AD) e incluye botón **"Reintentar acceso completo"** para re-evaluar el Gate y pasar a `READY` si el equipo ingresa a la LAN.
- **Habilitado en Modo VPN:** búsqueda por IP y hostname corto (red viva), Ping estándar (`-4`) y continuo (`-t`), Ping Router (`.250`) y Server (`.231`), Monitores flotantes de ping (`Ctrl+Shift+Space`), `tracert -d`, Escáner `/24` (ICMP), Portal MDA y Auto-updater.
- **Deshabilitado limpiamente con motivo visible (tooltip/estado) en Modo VPN:**
  - **VNC Viewer** (bloqueado en `QuickActionsBar`, menú contextual y monitores flotantes; motivo: puerto VNC filtrado por VPN y clave no disponible).
  - **Diagnóstico `nbtstat -A`** (NetBIOS `137/139` filtrado por VPN).
  - **Consulta de cuenta AD (`net user /domain`)** tanto desde ficha como desde la barra de búsqueda (requiere equipo en dominio corporativo).
  - **Uptime SQL y Alertas/Reseteos** (SQL `1433` filtrado por VPN).
  - En **Ajustes -> Conexión Corporativa**, reflejar el estado `Modo VPN limitado` y permitir reintentar el Gate completo.
- **MSRA (`135`/`3389`):** se mantiene accesible únicamente cuando el sondeo TCP detecta disponibilidad, con aviso de que puede requerir credenciales de dominio.

## 3. Requisitos No Funcionales
- **Zero-Secrets:** cero IPs privadas internas, hostnames reales, dominios internos ni secretos en archivos versionados ni en `app.asar` (`securityAudit.test.ts` y `artifactSecrets.test.ts` en verde).
- **Latencia de arranque:** `< 300 ms` en LAN; `<= 3.5 s` para entrar en Modo VPN limitado o mostrar `BlockedScreen` fuera de red (reducción desde `22.2 s`).
- **Renderizado por software:** sin `backdrop-blur` ni efectos pesados en el banner o pantalla `CHECKING`.
- **Cobertura de pruebas:** >80% en módulos nuevos/modificados y suite completa (`pnpm test`, `pnpm run test:e2e`, `pnpm run release:check`) en verde.

## 4. Criterios de Aceptación
1. En PC fuera de red corporativa, el Gate bloquea en `<= 3.5 s` con `NO_LAN_DNS` o `NO_LAN_ROUTE` (nunca `UNKNOWN`) y sin mostrar previamente la interfaz principal.
2. En PC con VPN (SMB `445` bloqueado pero DNS + host corporativo alcanzables), la app entra automáticamente en `Modo VPN limitado` en `<= 3.5 s` con banner visible y botón "Reintentar acceso completo".
3. En Modo VPN, buscar por IP o hostname corto devuelve ficha de red viva sin esperar timeout SQL; Ping (`-4`, `-t`, `.250`, `.231`), `tracert -d`, monitores flotantes y Escáner `/24` ICMP funcionan correctamente.
4. En Modo VPN, VNC, `nbtstat -A`, `net user /domain` y acciones SQL aparecen deshabilitadas con explicación clara; el backend también rechaza invocaciones indebidas con mensaje descriptivo.
5. En red LAN con acceso al share UNC, el comportamiento completo (`READY` + SQL + VNC + todas las herramientas) permanece intacto.
6. Al presionar "Reintentar acceso completo" estando en LAN, la app transiciona de `LIMITED` a `READY` sin reiniciar.

## 5. Fuera de Alcance
- Implementación de Broker HTTPS en LAN (Fase 2/3 del diseño) para proxyear SQL Server.
- Túnel TCP/WebSocket para VNC sobre puerto `443`.
- Consulta directa a Active Directory por LDAP `389` con formulario de credenciales.
- Integración de cliente RDP (`mstsc`) dentro de la barra de acciones.
- Cambios en reglas de firewall VPN o infraestructura corporativa.
