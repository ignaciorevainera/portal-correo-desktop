import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const root = process.cwd();

describe('pnpm Toolchain & Hardening Contract', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

  it('fija packageManager pnpm@12.x y engines node/pnpm', () => {
    expect(pkg.packageManager).toMatch(/^pnpm@12\./);
    expect(pkg.engines).toBeDefined();
    expect(pkg.engines.node).toBeTruthy();
    expect(pkg.engines.pnpm).toBeTruthy();
  });

  it('define .nvmrc con la versión LTS de Node esperada', () => {
    const nvmrcPath = path.join(root, '.nvmrc');
    expect(fs.existsSync(nvmrcPath)).toBe(true);
    const content = fs.readFileSync(nvmrcPath, 'utf8').trim();
    expect(content).toMatch(/^\d+/);
  });

  it('configura .npmrc con node-linker=hoisted para compatibilidad de electron-builder', () => {
    const npmrcPath = path.join(root, '.npmrc');
    expect(fs.existsSync(npmrcPath)).toBe(true);
    const content = fs.readFileSync(npmrcPath, 'utf8');
    expect(content).toMatch(/^node-linker=hoisted/m);
  });

  it('restringe lifecycle scripts mediante allowBuilds en pnpm-workspace.yaml', () => {
    const wsPath = path.join(root, 'pnpm-workspace.yaml');
    expect(fs.existsSync(wsPath)).toBe(true);
    const wsContent = fs.readFileSync(wsPath, 'utf8');
    expect(wsContent).toMatch(/^allowBuilds:/m);
    expect(wsContent).toMatch(/^\s+electron:\s*true/m);
    expect(wsContent).toMatch(/^\s+esbuild:\s*true/m);
  });

  it('mantiene pnpm-lock.yaml y elimina package-lock.json', () => {
    expect(fs.existsSync(path.join(root, 'pnpm-lock.yaml'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'package-lock.json'))).toBe(false);
  });

  it('no invoca npm run ni depende de concurrently implícito en scripts', () => {
    const allScripts = Object.values(pkg.scripts || {}).join('\n');
    expect(allScripts).not.toMatch(/\bnpm\s+run\b/);
    expect(allScripts).not.toContain('concurrently');
  });

  it('resuelve esbuild en scripts/patch-esbuild.cjs mediante require.resolve sin asumir layout plano', () => {
    const patchSource = fs.readFileSync(path.join(root, 'scripts', 'patch-esbuild.cjs'), 'utf8');
    expect(patchSource).toContain('require.resolve');
    expect(patchSource).not.toMatch(/join\(__dirname,\s*'\.\.',\s*'node_modules',\s*'esbuild'/);
  });

  it('declara overrides de seguridad en pnpm-workspace.yaml y usa Vitest 5.x + mssql >= 12.8.3', () => {
    const wsContent = fs.readFileSync(path.join(root, 'pnpm-workspace.yaml'), 'utf8');
    expect(wsContent).toMatch(/^overrides:/m);
    expect(wsContent).toMatch(/@azure\/msal-node/);
    expect(wsContent).toMatch(/minimatch/);

    expect(pkg.devDependencies.vitest).toMatch(/^\^?5\./);
    expect(pkg.dependencies.mssql).toMatch(/^\^?12\.8\./);

    const lockContent = fs.readFileSync(path.join(root, 'pnpm-lock.yaml'), 'utf8');
    expect(lockContent).not.toMatch(/@azure\/msal-node@[0-6]\.|@azure\/msal-node@7\.0\.[0-2]/);
    expect(lockContent).not.toMatch(/vitest@[0-3]\./);
  });
});
