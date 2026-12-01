const dns = require('dns');
const net = require('net');
const { execFile } = require('child_process');
const configManager = require('./configManager.cjs');
const { ConfigError } = require('./configProvider.cjs');
const { parseUncTarget } = require('./bootstrap.cjs');

const STATUS = {
  READY: 'READY',
  LIMITED: 'LIMITED',
  BLOCKED: 'BLOCKED',
  NO_CONFIG: 'NO_CONFIG',
};

const MESSAGES = {
  AUTHORIZED: 'Red corporativa y configuración verificadas',
  VPN_LIMITED: 'Red corporativa alcanzada por VPN sin acceso al share SMB (modo diagnóstico limitado).',
  NO_LAN_DNS:
    'No se pudo resolver el servidor de configuración. Verificá que estés conectado a la red corporativa.',
  NO_LAN_ROUTE:
    'Esta aplicación solo funciona dentro de la red corporativa. Conectate a la red de Correo (cable o Wi-Fi corporativo) y reintentá.',
  NO_LAN_TIMEOUT: 'La red corporativa no respondió a tiempo. Reintentá en unos segundos.',
  NO_PERMISSION: 'Estás en la red, pero tu usuario no tiene acceso a la configuración. Contactá a soporte.',
  NO_CONFIG: 'No se encontró la configuración corporativa. Avisá a soporte.',
  BAD_CONFIG: 'La configuración corporativa está incompleta o dañada. Avisá a soporte.',
  UNKNOWN: 'No se pudo verificar el acceso a la configuración corporativa.',
};

const NETWORK_CODES = new Set(['NO_LAN_DNS', 'NO_LAN_ROUTE', 'NO_LAN_TIMEOUT', 'UNKNOWN']);
const CONFIG_CODES = new Set(['NO_CONFIG', 'BAD_CONFIG']);
const VPN_FALLBACK_CODES = new Set(['NO_LAN_ROUTE', 'NO_LAN_TIMEOUT']);
const REACHABILITY_PORTS = [443, 80, 3389, 135];
const REACHABILITY_TIMEOUT_MS = 2000;

function describeEnvironment(env = process.env) {
  const dnsDomain = String(env.USERDNSDOMAIN || '').trim();
  const netbiosDomain = String(env.USERDOMAIN || '').trim();
  const detectedDomain = dnsDomain || netbiosDomain || 'WORKGROUP';
  return {
    detectedDomain,
    isDomainJoined: Boolean(dnsDomain) || (Boolean(netbiosDomain) && netbiosDomain !== 'WORKGROUP'),
    note: 'Dato informativo: no autoriza ni bloquea por sí mismo.',
  };
}

function safeDescribe(provider) {
  let source = 'none';

  try {
    const described = typeof provider.describe === 'function' ? provider.describe() : null;
    if (described && typeof described === 'object') {
      return {
        source: String(described.source || (provider && provider.source) || 'none'),
        target: String(described.target || ''),
      };
    }
  } catch {
    // Un proveedor defectuoso no debe tumbar el gate.
  }

  try {
    source = String((provider && provider.source) || 'none');
  } catch {
    source = 'none';
  }

  return { source, target: '' };
}

function isUsableConfig(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) return false;

  const dbServer = String(config.dbServer || '').trim();
  const dbUser = String(config.dbUser || '').trim();
  if (!dbServer || !dbUser) return false;

  const authMode = String(config.authMode || 'static-sql').trim();
  if (authMode === 'static-sql' && !String(config.dbPassword || '').trim()) return false;

  return true;
}

function safeLog(logger, level, message, meta) {
  try {
    if (logger && typeof logger[level] === 'function') logger[level](message, meta);
  } catch {
    // El logging nunca debe cambiar el veredicto del gate.
  }
}

function probeTcpOnce(address, port, timeoutMs = REACHABILITY_TIMEOUT_MS) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    socket.once('connect', () => {
      clearTimeout(timer);
      finish(true);
    });
    socket.once('error', () => {
      clearTimeout(timer);
      finish(false);
    });
    try {
      socket.connect(port, address);
    } catch {
      clearTimeout(timer);
      finish(false);
    }
  });
}

function probeIcmpOnce(address, timeoutMs = REACHABILITY_TIMEOUT_MS) {
  return new Promise((resolve) => {
    try {
      execFile(
        'ping',
        ['-n', '1', '-w', String(timeoutMs), address],
        { timeout: timeoutMs + 400, windowsHide: true },
        (err) => resolve(!err)
      );
    } catch {
      resolve(false);
    }
  });
}

async function defaultProbeCorporateReachability(uncTarget, timeoutMs = REACHABILITY_TIMEOUT_MS) {
  const { host } = parseUncTarget(uncTarget);
  if (!host) {
    return { reachable: false, dnsResolved: false, reason: 'NO_LAN_ROUTE' };
  }

  let address = host;
  if (!/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)) {
    address = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), timeoutMs);
      dns.lookup(host, { family: 4 }, (err, addr) => {
        clearTimeout(timer);
        resolve(!err && addr ? addr : null);
      });
    });
    if (!address) {
      return { reachable: false, dnsResolved: false, reason: 'NO_LAN_DNS' };
    }
  }

  const tcpReachable = await Promise.any(
    REACHABILITY_PORTS.map((port) =>
      probeTcpOnce(address, port, timeoutMs).then((ok) => (ok ? `tcp:${port}` : Promise.reject(new Error('closed'))))
    )
  ).catch(() => null);

  if (tcpReachable) {
    return { reachable: true, dnsResolved: true, method: tcpReachable };
  }

  const icmpOk = await probeIcmpOnce(address, timeoutMs);
  if (icmpOk) {
    return { reachable: true, dnsResolved: true, method: 'icmp' };
  }

  return { reachable: false, dnsResolved: true, reason: 'NO_LAN_ROUTE' };
}

async function evaluateGate(options = {}) {
  const {
    provider,
    store = configManager,
    logger = null,
    env = process.env,
    probeCorporateReachability = defaultProbeCorporateReachability,
  } = options;

  store.resetConfig();

  if (!provider) {
    store.resetConfig();
    return {
      status: STATUS.NO_CONFIG,
      code: 'NO_CONFIG',
      message: MESSAGES.NO_CONFIG,
      source: 'none',
      configPath: '',
      environment: describeEnvironment(env),
    };
  }

  const described = safeDescribe(provider);

  try {
    const config = await provider.getConfig();
    if (!isUsableConfig(config)) {
      throw new ConfigError('BAD_CONFIG', 'El proveedor devolvió una configuración vacía o incompleta');
    }

    store.resetConfig();
    store.setConfig(config);

    safeLog(logger, 'info', 'Gate autorizado', { source: described.source });

    return {
      status: STATUS.READY,
      code: 'AUTHORIZED',
      message: MESSAGES.AUTHORIZED,
      source: described.source,
      configPath: described.target,
      environment: describeEnvironment(env),
    };
  } catch (err) {
    store.resetConfig();

    let code = err instanceof ConfigError ? err.code : 'UNKNOWN';

    if (VPN_FALLBACK_CODES.has(code) && typeof probeCorporateReachability === 'function') {
      try {
        const probe = await probeCorporateReachability(described.target);
        if (probe && probe.reachable && probe.dnsResolved) {
          safeLog(logger, 'warn', 'Gate en modo VPN limitado', {
            source: described.source,
            method: probe.method || 'unknown',
          });
          return {
            status: STATUS.LIMITED,
            code: 'VPN_LIMITED',
            message: MESSAGES.VPN_LIMITED,
            source: described.source,
            configPath: described.target,
            environment: describeEnvironment(env),
          };
        }
        if (probe && probe.dnsResolved === false) {
          code = 'NO_LAN_DNS';
        } else if (probe && probe.reason) {
          code = probe.reason;
        }
      } catch {
        // Un fallo de la sonda mantiene el código de bloqueo original.
      }
    }

    const status = CONFIG_CODES.has(code)
      ? STATUS.NO_CONFIG
      : NETWORK_CODES.has(code)
        ? STATUS.BLOCKED
        : STATUS.BLOCKED;

    safeLog(logger, 'warn', 'Gate bloqueado', { code, detail: err && err.message, source: described.source });

    return {
      status,
      code,
      message: MESSAGES[code] || MESSAGES.UNKNOWN,
      source: described.source,
      configPath: described.target,
      environment: describeEnvironment(env),
    };
  }
}

module.exports = { STATUS, MESSAGES, describeEnvironment, defaultProbeCorporateReachability, evaluateGate };
