// Adapts @devioarts/electron's project-root templates (electron.config.ts,
// electron-builder.config.ts) and the root package.json to a Capacitor project.
import * as fs from 'fs';
import * as path from 'path';
import type { AppMeta } from './metadata.js';

const MAIN_ENTRY = 'dist-electron/main.cjs';

function replaceAll(source: string, replacements: Array<[string, string]>, file: string): string {
  let result = source;
  for (const [from, to] of replacements) {
    if (!result.includes(from)) {
      throw new Error(`${file}: expected "${from}" not found — @devioarts/electron's template may have changed.`);
    }
    result = result.replace(from, () => to);
  }
  return result;
}

/** Web dir relative to the project root, with forward slashes, as both templates expect it. */
export function normalizeWebDir(webDir: string): string {
  return path.posix.normalize(webDir.replace(/\\/g, '/')).replace(/\/$/, '');
}

export function adaptElectronConfig(source: string, meta: AppMeta): string {
  return replaceAll(source, [
    // Adds the Capacitor-only options (capacitorPlugins, userDataName) to the type.
    [`import type { ElectronConfig }`, `import type {} from '@devioarts/capacitor-electron';\nimport type { ElectronConfig }`],
    [`appId: 'com.example.app'`, `appId: ${JSON.stringify(meta.appId)}`],
    [`appName: 'My App'`, `appName: ${JSON.stringify(meta.appName)}`],
    // The Capacitor adapter serves the app and its files from its own scheme.
    [`loadMode: 'protocol',`, `loadMode: 'protocol',\n    protocol: { scheme: 'capacitor-electron' },`],
    [`distDir: 'dist'`, `distDir: ${JSON.stringify(normalizeWebDir(meta.webDir))}`],
  ], 'electron.config.ts');
}

export function adaptBuilderConfig(source: string, meta: AppMeta): string {
  return replaceAll(source, [
    [`'dist/**/*',`, [
      `${JSON.stringify(`${normalizeWebDir(meta.webDir)}/**/*`)},`,
      `    // Plugins read their capacitor.config sections from this file at runtime.`,
      `    { from: 'electron', to: '.', filter: ['capacitor.config.json'] },`,
    ].join('\n')],
  ], 'electron-builder.config.ts');
}

/** Writes the adapted configs that don't exist yet into the project root; returns the names written. */
export function writeProjectConfigs(
  pkgTemplates: string,
  root: string,
  meta: AppMeta,
): string[] {
  const written: string[] = [];
  for (const [name, adapt] of [
    ['electron.config.ts', adaptElectronConfig],
    ['electron-builder.config.ts', adaptBuilderConfig],
  ] as const) {
    const dest = path.join(root, name);
    if (fs.existsSync(dest)) continue;
    fs.writeFileSync(dest, adapt(fs.readFileSync(path.join(pkgTemplates, name), 'utf-8'), meta));
    written.push(name);
  }
  // The builder config points to it, and an installer without an icon can't be uninstalled on Windows.
  const icon = path.join(root, 'assets', 'icon.png');
  if (!fs.existsSync(icon) && /['"]assets\/icon\.png['"]/.test(fs.readFileSync(path.join(root, 'electron-builder.config.ts'), 'utf-8'))) {
    fs.mkdirSync(path.dirname(icon), { recursive: true });
    fs.copyFileSync(path.join(pkgTemplates, 'assets', 'icon.png'), icon);
    written.push('assets/icon.png');
  }
  return written;
}

/** Writes tsconfig.electron.json, limited to the Electron files: the web app has its own tsconfig. */
export function writeElectronTsconfig(pkgTemplates: string, root: string): void {
  const source = fs.readFileSync(path.join(pkgTemplates, 'tsconfig.json'), 'utf-8');
  fs.writeFileSync(path.join(root, 'tsconfig.electron.json'), replaceAll(source, [
    [`"include": ["**/*.ts"]`, `"include": ["electron.config.ts", "electron-builder.config.ts", "electron/**/*.ts"]`],
  ], 'tsconfig.json'));
}

/**
 * electron-builder starts the packaged app from the root package.json's `main`.
 * A `main` that points to an existing file belongs to the user and is kept.
 */
export function ensureMainField(root: string): void {
  const pkgPath = path.join(root, 'package.json');
  if (!fs.existsSync(pkgPath)) return;
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as Record<string, unknown>;
  const main = pkg['main'];
  if (main === MAIN_ENTRY) return;
  if (typeof main === 'string' && main && fs.existsSync(path.join(root, main))) {
    console.warn(`[cap-electron] package.json "main" is "${main}" — set it to "${MAIN_ENTRY}" before running cap-electron build.`);
    return;
  }
  pkg['main'] = MAIN_ENTRY;
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
  console.log(`[cap-electron] Set "main": "${MAIN_ENTRY}" in package.json`);
}

const SYNC_HOOK = 'capacitor:sync:after';
const PACKAGE_DIR = 'node_modules/@devioarts/capacitor-electron';
// Capacitor runs the hook after every platform; web is part of every plain `cap sync`, exactly once.
// Does nothing when electron/ or the package is missing, so it can't break a mobile sync.
const SYNC_HOOK_COMMAND = `node -e "const fs=require('fs'),cli='${PACKAGE_DIR}/dist/cli/index.js';if(process.env.CAPACITOR_PLATFORM_NAME==='web'&&fs.existsSync('electron')&&fs.existsSync(cli))process.exitCode=require('child_process').spawnSync(process.execPath,[cli,'sync'],{stdio:'inherit'}).status"`;

/** Includes Electron in a plain `npx cap sync` if the project also has the name the Capacitor CLI looks for. */
export function ensureSyncHook(root: string): void {
  const pkgPath = path.join(root, 'package.json');
  const alias = path.join(root, 'node_modules', '@capacitor-community', 'electron', 'package.json');
  if (!fs.existsSync(pkgPath) || !fs.existsSync(alias) || !fs.existsSync(path.join(root, PACKAGE_DIR))) return;
  // The original community package has the same folder.
  if ((JSON.parse(fs.readFileSync(alias, 'utf-8')) as { name?: string }).name !== '@devioarts/capacitor-electron') return;

  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as { scripts?: Record<string, string> };
  const existing = pkg.scripts?.[SYNC_HOOK];
  if (existing === SYNC_HOOK_COMMAND) return;
  if (existing !== undefined) {
    console.warn(`[cap-electron] package.json already has a "${SYNC_HOOK}" script, so it was kept. To include Electron in "npx cap sync", also run this from it:\n${SYNC_HOOK_COMMAND}`);
    return;
  }
  pkg.scripts = { ...pkg.scripts, [SYNC_HOOK]: SYNC_HOOK_COMMAND };
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
  console.log(`[cap-electron] Added the "${SYNC_HOOK}" script to package.json, so "npx cap sync" includes Electron.`);
}
