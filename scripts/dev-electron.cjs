const { spawn, execFileSync } = require('child_process');

function buildDevCommands(platform = process.platform) {
  const cmd = platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
  return [
    { name: 'vite', cmd, args: ['exec', 'vite'] },
    { name: 'electron', cmd, args: ['exec', 'electron', '.'] },
  ];
}

function defaultKillTree(child, platform = process.platform) {
  if (!child || child.killed || !child.pid) return;
  try {
    if (platform === 'win32') {
      execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      child.kill('SIGTERM');
    }
  } catch {
    try {
      child.kill();
    } catch {
      // proceso ya terminado
    }
  }
}

function runDevSupervisor(options = {}) {
  const platform = options.platform || process.platform;
  const spawnFn = options.spawnFn || spawn;
  const killTreeFn = options.killTreeFn || ((child) => defaultKillTree(child, platform));
  const exitFn = options.exitFn || ((code) => process.exit(code));
  const signalTarget = options.signalTarget || process;

  const commands = buildDevCommands(platform);
  const children = commands.map((entry) =>
    spawnFn(entry.cmd, entry.args, {
      stdio: 'inherit',
      shell: platform === 'win32',
    }),
  );

  let shuttingDown = false;
  function shutdown(code, sourceIndex = -1) {
    if (shuttingDown) return;
    shuttingDown = true;
    children.forEach((child, idx) => {
      if (idx !== sourceIndex) {
        killTreeFn(child);
      }
    });
    exitFn(typeof code === 'number' ? code : 0);
  }

  children.forEach((child, idx) => {
    child.on('exit', (code) => {
      shutdown(typeof code === 'number' ? code : 0, idx);
    });
  });

  signalTarget.on('SIGINT', () => shutdown(0));
  signalTarget.on('SIGTERM', () => shutdown(0));

  return children;
}

if (require.main === module) {
  runDevSupervisor();
}

module.exports = {
  buildDevCommands,
  defaultKillTree,
  runDevSupervisor,
};
