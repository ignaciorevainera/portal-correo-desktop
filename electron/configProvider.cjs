const fs = require('fs');
const dns = require('dns');
const net = require('net');
const { parseUncTarget } = require('./bootstrap.cjs');

const AUTH_MODES = ['static-sql', 'session-sql', 'integrated'];
const SMB_PREFLIGHT_TIMEOUT_MS = 2000;

class ConfigError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'ConfigError';
    this.code = code;
    this.details = details;
  }
}

function mapFsError(err) {
  const code = err && err.code;
  const errno = err && err.errno;
  const errPath = String((err && err.path) || '');
  if (code === 'ENOENT' || code === 'ENOTDIR') return 'NO_CONFIG';
  if (code === 'EACCES' || code === 'EPERM') return 'NO_PERMISSION';
  if (code === 'ETIMEDOUT' || code === 'ESOCKETTIMEDOUT') return 'NO_LAN_TIMEOUT';
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'NO_LAN_DNS';
  if (code === 'ENETUNREACH' || code === 'EHOSTUNREACH' || code === 'ECONNREFUSED' || code === 'ECONNRESET') {
    return 'NO_LAN_ROUTE';
  }
  if (code === 'UNKNOWN' && (errno === -4094 || errPath.startsWith('\\\\'))) {
    return 'NO_LAN_ROUTE';
  }
  return 'UNKNOWN';
}

function defaultSmbPreflight(configPath, timeoutMs = SMB_PREFLIGHT_TIMEOUT_MS) {
  const { host } = parseUncTarget(configPath);
  if (!host) {
    return Promise.resolve({ ok: true });
  }

  return new Promise((resolve) => {
    let settled = false;
    const done = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const probeTcp445 = (targetHost) => {
      const socket = new net.Socket();
      const timer = setTimeout(() => {
        socket.destroy();
        done({ ok: false, code: 'NO_LAN_ROUTE', message: `Puerto SMB 445 inaccesible en ${host}` });
      }, timeoutMs);

      socket.once('connect', () => {
        clearTimeout(timer);
        socket.destroy();
        done({ ok: true });
      });

      socket.once('error', () => {
        clearTimeout(timer);
        socket.destroy();
        done({ ok: false, code: 'NO_LAN_ROUTE', message: `Sin ruta SMB 445 hacia ${host}` });
      });

      try {
        socket.connect(445, targetHost);
      } catch {
        clearTimeout(timer);
        socket.destroy();
        done({ ok: false, code: 'NO_LAN_ROUTE', message: `Error conectando SMB 445 en ${host}` });
      }
    };

    if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)) {
      probeTcp445(host);
      return;
    }

    const dnsTimer = setTimeout(() => {
      done({ ok: false, code: 'NO_LAN_DNS', message: `Timeout resolviendo DNS de ${host}` });
    }, timeoutMs);

    dns.lookup(host, { family: 4 }, (err, address) => {
      clearTimeout(dnsTimer);
      if (err || !address) {
        done({ ok: false, code: 'NO_LAN_DNS', message: `No se pudo resolver ${host}` });
        return;
      }
      probeTcp445(address);
    });
  });
}

function stripBom(text) {
  return String(text == null ? '' : text).replace(/^\uFEFF/, '');
}

function validateCorporateConfig(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ConfigError('BAD_CONFIG', 'El archivo de configuración no contiene un objeto JSON válido');
  }

  const port = Number(raw.dbPort);
  const authMode = String(raw.authMode || 'static-sql').trim();
  const cfg = {
    dbServer: String(raw.dbServer || '').trim(),
    dbDatabase: String(raw.dbDatabase || '').trim(),
    dbUser: String(raw.dbUser || '').trim(),
    dbPassword: String(raw.dbPassword || '').trim(),
    dbPort: Number.isFinite(port) && port > 0 ? port : 1433,
    corporateDomain: String(raw.corporateDomain || '').trim(),
    vncPassword: String(raw.vncPassword || '').trim(),
    authMode,
  };

  if (!cfg.dbServer || !cfg.dbUser) {
    throw new ConfigError('BAD_CONFIG', 'Faltan campos obligatorios: dbServer y dbUser');
  }
  if (!AUTH_MODES.includes(cfg.authMode)) {
    throw new ConfigError('BAD_CONFIG', `authMode desconocido: ${cfg.authMode}`);
  }
  if (cfg.authMode === 'static-sql' && !cfg.dbPassword) {
    throw new ConfigError('BAD_CONFIG', 'authMode static-sql requiere dbPassword');
  }

  return cfg;
}

class UncConfigProvider {
  constructor({ configPath, readFile = fs.promises.readFile, logger = null, preflightCheck } = {}) {
    this.configPath = configPath;
    this.readFile = readFile;
    this.logger = logger;
    this.preflightCheck =
      typeof preflightCheck === 'function'
        ? preflightCheck
        : readFile === fs.promises.readFile
          ? defaultSmbPreflight
          : null;
    this._cachedFull = null;
  }

  get source() {
    return 'unc';
  }

  describe() {
    return { source: this.source, target: this.configPath };
  }

  clearCache() {
    this._cachedFull = null;
  }

  async readFull(bypassCache = false) {
    if (!bypassCache && this._cachedFull) {
      return this._cachedFull;
    }

    if (this.preflightCheck) {
      const preflight = await this.preflightCheck(this.configPath);
      if (preflight && !preflight.ok) {
        this._cachedFull = null;
        throw new ConfigError(preflight.code || 'NO_LAN_ROUTE', preflight.message || 'Share UNC inaccesible', {
          path: this.configPath,
        });
      }
    }

    let content;
    try {
      content = await this.readFile(this.configPath, 'utf8');
    } catch (err) {
      this._cachedFull = null;
      const errWithContext = err && typeof err === 'object' ? { ...err, code: err.code, errno: err.errno, path: err.path || this.configPath } : err;
      throw new ConfigError(mapFsError(errWithContext), `No se pudo leer la configuración: ${err && err.message}`, {
        path: this.configPath,
      });
    }

    let parsed;
    try {
      parsed = JSON.parse(stripBom(content));
    } catch {
      this._cachedFull = null;
      throw new ConfigError('BAD_CONFIG', 'El archivo de configuración no es JSON válido', { path: this.configPath });
    }

    this._cachedFull = validateCorporateConfig(parsed);
    return this._cachedFull;
  }

  async getConfig(bypassCache = false) {
    const full = await this.readFull(bypassCache);
    const { vncPassword, ...config } = full;
    return config;
  }

  async getVncSecret(bypassCache = false) {
    const full = await this.readFull(bypassCache);
    if (!full.vncPassword) {
      throw new ConfigError('SECRET_UNAVAILABLE', 'La configuración no incluye clave VNC', { path: this.configPath });
    }
    return full.vncPassword;
  }
}

class DevEnvConfigProvider {
  constructor({ env = process.env, localConfigPath = '' } = {}) {
    this.env = env;
    this.localConfigPath = localConfigPath;
  }

  get source() {
    return 'dev';
  }

  describe() {
    return { source: this.source, target: this.localConfigPath || 'variables PCD_*' };
  }

  async readFull() {
    if (this.localConfigPath) {
      try {
        const content = await fs.promises.readFile(this.localConfigPath, 'utf8');
        return validateCorporateConfig(JSON.parse(stripBom(content)));
      } catch (err) {
        if (!(err && err.code === 'ENOENT')) throw err;
      }
    }

    return validateCorporateConfig({
      dbServer: this.env.PCD_DB_SERVER,
      dbDatabase: this.env.PCD_DB_NAME,
      dbUser: this.env.PCD_DB_USER,
      dbPassword: this.env.PCD_DB_PASSWORD,
      dbPort: this.env.PCD_DB_PORT,
      corporateDomain: this.env.PCD_CORP_DOMAIN,
      vncPassword: this.env.PCD_VNC_PASSWORD,
      authMode: this.env.PCD_AUTH_MODE,
    });
  }

  async getConfig() {
    const full = await this.readFull();
    const { vncPassword, ...config } = full;
    return config;
  }

  async getVncSecret() {
    const full = await this.readFull();
    if (!full.vncPassword) {
      throw new ConfigError('SECRET_UNAVAILABLE', 'El entorno de desarrollo no define PCD_VNC_PASSWORD');
    }
    return full.vncPassword;
  }
}

function createConfigProvider(bootstrapConfig, options = {}) {
  const { isPackaged = true, logger = null, localConfigPath = '' } = options;

  if (!isPackaged) {
    return new DevEnvConfigProvider({ env: process.env, localConfigPath });
  }

  if (!bootstrapConfig || !bootstrapConfig.uncConfigPath) {
    throw new ConfigError('NO_CONFIG', 'bootstrap.json no define la ruta de configuración');
  }

  return new UncConfigProvider({ configPath: bootstrapConfig.uncConfigPath, logger });
}

module.exports = {
  AUTH_MODES,
  ConfigError,
  mapFsError,
  validateCorporateConfig,
  UncConfigProvider,
  DevEnvConfigProvider,
  createConfigProvider,
};
