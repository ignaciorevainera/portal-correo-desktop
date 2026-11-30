const fs = require('fs');
const path = require('path');

function resolveEsbuildMain() {
  const repoRoot = path.resolve(__dirname, '..');
  const searchPaths = [repoRoot];
  try {
    searchPaths.push(path.dirname(require.resolve('vite/package.json', { paths: [repoRoot] })));
  } catch {
    // vite puede no estar resuelto todavía
  }
  const pkgPath = require.resolve('esbuild/package.json', { paths: searchPaths });
  return path.join(path.dirname(pkgPath), 'lib', 'main.js');
}

try {
  const target = resolveEsbuildMain();
  if (fs.existsSync(target)) {
    let content = fs.readFileSync(target, 'utf8');
    if (content.includes('input.length > 1024 * 1024')) {
      content = content.replace('input.length > 1024 * 1024', 'input.length > 100 * 1024 * 1024');
      fs.writeFileSync(target, content, 'utf8');
    }
  }
} catch {
  // Si falla o esbuild no está disponible aún, no bloquear el flujo
}
