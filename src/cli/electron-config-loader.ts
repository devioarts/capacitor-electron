// Loads electron.config.ts from the project root at CLI runtime — same
// technique @devioarts/electron's own src/cli/config-loader.ts uses (transpile
// with esbuild to a temp ESM file, dynamic-import it, delete the temp file).
// Needed here only for the handful of CLI-time reads that can't wait for
// electron/main.ts to bundle-import electron.config.ts itself (e.g. cap-electron
// run needs the dev server URL before Electron even starts).
import * as esbuild from 'esbuild';
import * as fs from 'fs';
import * as path from 'path';
import { pathToFileURL } from 'url';

const CONFIG_FILENAMES = ['electron.config.ts', 'electron.config.mts', 'electron.config.js', 'electron.config.mjs'];

export function findElectronConfigFile(root: string): string | null {
  for (const name of CONFIG_FILENAMES) {
    const candidate = path.join(root, name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

export async function loadElectronConfig(root: string): Promise<Record<string, unknown>> {
  const configPath = findElectronConfigFile(root);
  if (!configPath) return {};

  // Inside the project, so that packages the config imports resolve from its node_modules.
  const outfile = path.join(root, 'node_modules', '.dae', `cap-electron-config.${process.pid}.${Date.now()}.mjs`);
  await esbuild.build({
    entryPoints: [configPath],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    packages: 'external',
  });

  try {
    const mod: unknown = await import(pathToFileURL(outfile).href);
    const record = mod as Record<string, unknown>;
    return (record['default'] ?? record['config'] ?? {}) as Record<string, unknown>;
  } catch {
    return {};
  } finally {
    fs.rmSync(outfile, { force: true });
  }
}
