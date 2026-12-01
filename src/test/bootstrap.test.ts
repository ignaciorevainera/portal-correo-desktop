import { describe, it, expect } from 'vitest';

const { DEFAULTS, getBootstrapPath, normalizeBootstrap, loadBootstrap, parseUncTarget } = require('../../electron/bootstrap.cjs');

describe('bootstrap de máquina', () => {
  it('compone la ruta dentro de ProgramData con la nomenclatura del producto', () => {
    const ruta = getBootstrapPath('C:\\ProgramData');
    expect(ruta).toContain('portal-correo-desktop');
    expect(ruta.endsWith('bootstrap.json')).toBe(true);
  });

  it('normaliza valores faltantes sobre los defaults', () => {
    const cfg = normalizeBootstrap({ uncConfigPath: '\\\\host\\share\\portal-correo-desktop.config.json' });
    expect(cfg.configSource).toBe('unc');
    expect(cfg.uncConfigPath).toBe('\\\\host\\share\\portal-correo-desktop.config.json');
    expect(cfg.retryIntervalMs).toBe(DEFAULTS.retryIntervalMs);
  });

  it('prioriza ProgramData sobre el directorio del ejecutable', () => {
    const archivos: Record<string, string> = {
      'C:\\ProgramData\\portal-correo-desktop\\bootstrap.json': JSON.stringify({ uncConfigPath: '\\\\host\\desde-programdata' }),
      'C:\\App\\bootstrap.json': JSON.stringify({ uncConfigPath: '\\\\host\\desde-exe' }),
    };

    const cfg = loadBootstrap({
      programDataDir: 'C:\\ProgramData',
      exeDir: 'C:\\App',
      existsSync: (p: string) => Boolean(archivos[p]),
      readFileSync: (p: string) => archivos[p],
    });

    expect(cfg.uncConfigPath).toBe('\\\\host\\desde-programdata');
    expect(cfg._found).toBe(true);
  });

  it('cae al directorio del ejecutable si ProgramData no tiene archivo', () => {
    const archivos: Record<string, string> = {
      'C:\\App\\bootstrap.json': JSON.stringify({ uncConfigPath: '\\\\host\\desde-exe' }),
    };

    const cfg = loadBootstrap({
      programDataDir: 'C:\\ProgramData',
      exeDir: 'C:\\App',
      existsSync: (p: string) => Boolean(archivos[p]),
      readFileSync: (p: string) => archivos[p],
    });

    expect(cfg.uncConfigPath).toBe('\\\\host\\desde-exe');
  });

  it('devuelve defaults y _found=false cuando no hay archivo', () => {
    const cfg = loadBootstrap({
      programDataDir: 'C:\\ProgramData',
      exeDir: 'C:\\App',
      existsSync: () => false,
      readFileSync: () => '',
    });

    expect(cfg._found).toBe(false);
    expect(cfg.uncConfigPath).toBe('');
    expect(cfg.retryIntervalMs).toBe(DEFAULTS.retryIntervalMs);
  });

  it('ignora un archivo corrupto y sigue con el siguiente candidato', () => {
    const archivos: Record<string, string> = {
      'C:\\ProgramData\\portal-correo-desktop\\bootstrap.json': '{ esto no es json',
      'C:\\App\\bootstrap.json': JSON.stringify({ uncConfigPath: '\\\\host\\valido' }),
    };

    const cfg = loadBootstrap({
      programDataDir: 'C:\\ProgramData',
      exeDir: 'C:\\App',
      existsSync: (p: string) => Boolean(archivos[p]),
      readFileSync: (p: string) => archivos[p],
    });

    expect(cfg.uncConfigPath).toBe('\\\\host\\valido');
  });

  it('extrae host y dominio desde uncConfigPath FQDN válido', () => {
    const res = parseUncTarget('\\\\servidor-01.corp.example.local\\portal-correo-desktop-config$\\portal-correo-desktop.config.json');
    expect(res).toEqual({
      host: 'servidor-01.corp.example.local',
      domain: 'corp.example.local',
    });
  });

  it('extrae host sin dominio cuando uncConfigPath usa IPv4 o hostname corto', () => {
    expect(parseUncTarget('\\\\192.0.2.10\\share\\cfg.json')).toEqual({
      host: '192.0.2.10',
      domain: '',
    });
    expect(parseUncTarget('\\\\servidor-corto\\share\\cfg.json')).toEqual({
      host: 'servidor-corto',
      domain: '',
    });
  });

  it('devuelve vacío ante rutas UNC inválidas o no UNC', () => {
    expect(parseUncTarget('')).toEqual({ host: '', domain: '' });
    expect(parseUncTarget('C:\\local\\config.json')).toEqual({ host: '', domain: '' });
    expect(parseUncTarget(null)).toEqual({ host: '', domain: '' });
  });
});
