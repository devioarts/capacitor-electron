#!/usr/bin/env node
// capacitor:add — called by "npx cap add electron"
// Copies the bundled template (main.ts/preload.ts excluded — see below) into
// <capacitorRoot>/electron/, then npm installs and sources the rest (main.ts,
// preload.ts, user/, plugins/, electron.config.ts, electron-builder.config.ts)
// directly from the installed @devioarts/electron package — see README/architecture
// docs for why: they're plain @devioarts/electron files, unrelated to Capacitor,
// and keeping a second copy here would only drift out of sync with upstream.

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { execFileSync, execSync } from 'child_process';
import {
  collectElectronPackageMetadata,
  mergePackageLockMetadata,
  missingDebMetadata,
  mergePackageMetadata,
} from './metadata.js';
import { findPackageRoot } from './dae-resolve.js';
import { sourceAndInjectMainPreload } from './main-preload-inject.js';
import { readCapacitorConfig } from './capacitor-config.js';
import { ensureMainField, ensureSyncHook, writeElectronTsconfig, writeProjectConfigs } from './project-config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Prefer env var set by Capacitor CLI, fall back to __dirname-based detection
const capacitorRoot = process.env['CAPACITOR_ROOT_DIR'] ?? (() => {
  const marker = `${path.sep}node_modules${path.sep}`;
  const idx = __dirname.indexOf(marker);
  return idx >= 0 ? __dirname.slice(0, idx) : process.cwd();
})();

const electronDir = path.join(capacitorRoot, 'electron');

if (fs.existsSync(electronDir)) {
  console.log('[cap-electron] Electron platform already exists, skipping.');
  ensureSyncHook(capacitorRoot);
  process.exit(0);
}

const templatesDir = path.join(__dirname, '..', '..', 'templates', 'electron');

if (!fs.existsSync(templatesDir)) {
  console.error(`[cap-electron] template not found: ${templatesDir}`);
  process.exit(1);
}

console.log('[cap-electron] Adding Electron platform...');
try {
  fs.cpSync(templatesDir, electronDir, { recursive: true });
} catch (e) {
  console.error(`[cap-electron] Failed to copy template: ${e instanceof Error ? e.message : String(e)}`);
  fs.rmSync(electronDir, { recursive: true, force: true });
  process.exit(1);
}

// Resolve the config once with Capacitor's own loader; readAppMeta() and update.js
// below pick it up from the environment.
const capacitorConfig = await readCapacitorConfig(capacitorRoot);
if (capacitorConfig) process.env['CAPACITOR_CONFIG'] = JSON.stringify(capacitorConfig);
const metadata = collectElectronPackageMetadata(capacitorRoot);

for (const pkgFile of [
  path.join(electronDir, 'package.json'),
  path.join(electronDir, 'package-lock.json'),
]) {
  if (!fs.existsSync(pkgFile)) continue;
  try {
    fs.writeFileSync(pkgFile,
      fs.readFileSync(pkgFile, 'utf-8')
        .replace(/__APP_NAME__/g, metadata.packageName)
        .replace(/__APP_ID__/g, metadata.appMeta.appId),
    );
  } catch (e) {
    console.error(`[cap-electron] Failed to patch ${path.relative(electronDir, pkgFile)}: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
}

mergePackageMetadata(path.join(electronDir, 'package.json'), metadata.packageJson);
mergePackageLockMetadata(path.join(electronDir, 'package-lock.json'), metadata.packageJson);

console.log('[cap-electron] Installing dependencies...');
try {
  execSync('npm install', { cwd: electronDir, stdio: 'inherit' });
} catch {
  // Otherwise the next run would find electron/ and skip the unfinished platform.
  fs.rmSync(electronDir, { recursive: true, force: true });
  console.error('[cap-electron] npm install failed in electron/. Fix the problem above and run the command again.');
  process.exit(1);
}

sourceFromInstalledElectronPackage();

console.log('\n[cap-electron] Running update...');
try {
  execFileSync(process.execPath, [path.join(__dirname, 'update.js')], { stdio: 'inherit' });
} catch {
  process.exit(1); // update already printed its own error
}

console.log('\n[cap-electron] Running copy...');
try {
  execFileSync(process.execPath, [path.join(__dirname, 'copy.js')], { stdio: 'inherit' });
} catch {
  console.warn('[cap-electron] Copy skipped — run: npx cap-electron copy (after building the web app).');
}

ensureSyncHook(capacitorRoot);

console.log('\n[cap-electron] Done — electron/ added.');

// electron/main.ts, electron/preload.ts, electron/user/, electron/plugins/
// (@devioarts/electron's own third-party plugin system — unrelated to the
// Capacitor plugin bridge in electron/capacitor-plugins/), electron.config.ts,
// and electron-builder.config.ts are sourced directly from the now-installed
// package instead of a second copy in this repo — main.ts/preload.ts get
// Capacitor's marker-based injections applied (see main-preload-inject.ts), the two
// configs get the project's identity (see project-config.ts), the rest is unmodified.
// Only runs once electron/node_modules exists.
function sourceFromInstalledElectronPackage(): void {
  const pkgRoot = findPackageRoot(electronDir, '@devioarts/electron');
  if (!pkgRoot) {
    console.warn('[cap-electron] @devioarts/electron not found after npm install — skipping main.ts/preload.ts/user/plugins/config scaffolding.');
    return;
  }
  const pkgTemplates = path.join(pkgRoot, 'templates');
  if (!fs.existsSync(pkgTemplates)) {
    console.warn(`[cap-electron] ${pkgTemplates} not found — skipping main.ts/preload.ts/user/plugins/config scaffolding.`);
    return;
  }

  sourceAndInjectMainPreload(path.join(pkgTemplates, 'electron'), electronDir);
  console.log('[cap-electron] Created electron/main.ts, electron/preload.ts (sourced + injected)');
  copyIfAbsent(path.join(pkgTemplates, 'electron', 'user'), path.join(electronDir, 'user'));
  copyIfAbsent(path.join(pkgTemplates, 'electron', 'plugins'), path.join(electronDir, 'plugins'));
  for (const name of writeProjectConfigs(pkgTemplates, capacitorRoot, metadata.appMeta)) {
    console.log(`[cap-electron] Created ${name}`);
  }
  if (metadata.appMeta.appId === 'com.example.app') {
    console.warn('[cap-electron] No appId found in the Capacitor config — set appId and appName in electron.config.ts yourself.');
  }
  const missing = missingDebMetadata(capacitorRoot);
  if (missing.length > 0) {
    console.warn(`[cap-electron] Before building for Linux, set ${missing.join(' and ')} in package.json. The .deb build needs it.`);
  }
  ensureMainField(capacitorRoot);
  // Renamed (not tsconfig.json) — the project root already has its own
  // tsconfig.json for the web app; this one only covers electron.config.ts/
  // electron-builder.config.ts/electron/**/*.ts for editors and the typecheck
  // script in electron/package.json, and is never referenced by any build step.
  if (!fs.existsSync(path.join(capacitorRoot, 'tsconfig.electron.json'))) {
    writeElectronTsconfig(pkgTemplates, capacitorRoot);
    console.log('[cap-electron] Created tsconfig.electron.json');
  }
}

function copyIfAbsent(src: string, dest: string): void {
  if (!fs.existsSync(src) || fs.existsSync(dest)) return;
  fs.cpSync(src, dest, { recursive: true });
  console.log(`[cap-electron] Created ${path.relative(capacitorRoot, dest)}`);
}
