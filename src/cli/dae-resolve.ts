// Resolves the installed @devioarts/electron package — used to source its own
// templates/ (user/, plugins/, electron.config.ts, electron-builder.config.ts)
// and to shell out to its `dae` CLI (dae build, dae sync). Not resolved via
// require.resolve(): @devioarts/electron is pure ESM with no "require"
// condition in its exports map, so a CJS-compiled require() can't locate it —
// plain npm installs always place a direct dependency at
// <consumer>/node_modules/<pkg>/, so a filesystem walk works regardless.
import * as fs from 'fs';
import * as path from 'path';

export function findPackageRoot(fromDir: string, packageName: string): string | null {
  let dir = fromDir;
  for (;;) {
    const candidate = path.join(dir, 'node_modules', packageName);
    if (fs.existsSync(path.join(candidate, 'package.json'))) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/** Path to @devioarts/electron's `dae` CLI entry point, or null if not installed. */
export function findDaeCli(fromDir: string): string | null {
  const pkgRoot = findPackageRoot(fromDir, '@devioarts/electron');
  if (!pkgRoot) return null;

  try {
    const pkgJson = JSON.parse(fs.readFileSync(path.join(pkgRoot, 'package.json'), 'utf-8')) as { bin?: Record<string, string> };
    const binRelative = pkgJson.bin?.['dae'];
    return binRelative ? path.join(pkgRoot, binRelative) : null;
  } catch {
    return null;
  }
}
