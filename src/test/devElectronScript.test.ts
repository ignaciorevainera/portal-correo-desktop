import { describe, it, expect, vi } from 'vitest';
import { EventEmitter } from 'events';
import path from 'path';

class FakeChild extends EventEmitter {
  pid: number;
  killed = false;
  kill = vi.fn(() => {
    this.killed = true;
    return true;
  });
  constructor(pid: number) {
    super();
    this.pid = pid;
  }
}

describe('scripts/dev-electron.cjs supervisor', () => {
  const scriptPath = path.resolve(process.cwd(), 'scripts', 'dev-electron.cjs');

  it('genera comandos de Vite y Electron vía pnpm exec', () => {
    const { buildDevCommands } = require(scriptPath);
    const commands = buildDevCommands('win32');

    expect(commands).toHaveLength(2);
    expect(commands[0].args).toEqual(['exec', 'vite']);
    expect(commands[1].args).toEqual(['exec', 'electron', '.']);
    expect(commands[0].cmd).toMatch(/pnpm(\.cmd)?$/i);
  });

  it('lanza ambos procesos y termina el proceso hermano cuando uno finaliza', () => {
    const { runDevSupervisor } = require(scriptPath);
    const children: FakeChild[] = [];
    const spawnFn = vi.fn(() => {
      const child = new FakeChild(1000 + children.length);
      children.push(child);
      return child;
    });
    const killTreeFn = vi.fn();
    const exitFn = vi.fn();
    const signalTarget = new EventEmitter();

    runDevSupervisor({
      platform: 'linux',
      spawnFn,
      killTreeFn,
      exitFn,
      signalTarget,
    });

    expect(spawnFn).toHaveBeenCalledTimes(2);
    expect(children).toHaveLength(2);

    children[1].emit('exit', 0, null);

    expect(killTreeFn).toHaveBeenCalledWith(children[0]);
    expect(exitFn).toHaveBeenCalledWith(0);
  });

  it('termina ambos procesos ante SIGINT', () => {
    const { runDevSupervisor } = require(scriptPath);
    const children: FakeChild[] = [];
    const spawnFn = vi.fn(() => {
      const child = new FakeChild(2000 + children.length);
      children.push(child);
      return child;
    });
    const killTreeFn = vi.fn();
    const exitFn = vi.fn();
    const signalTarget = new EventEmitter();

    runDevSupervisor({
      platform: 'linux',
      spawnFn,
      killTreeFn,
      exitFn,
      signalTarget,
    });

    signalTarget.emit('SIGINT');

    expect(killTreeFn).toHaveBeenCalledWith(children[0]);
    expect(killTreeFn).toHaveBeenCalledWith(children[1]);
    expect(exitFn).toHaveBeenCalledWith(0);
  });
});
