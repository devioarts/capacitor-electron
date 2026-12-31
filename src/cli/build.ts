#!/usr/bin/env node
// cap-electron build [mac|win|linux] — packages the app for distribution.
// Delegates to `dae build` (@devioarts/electron): it bundles electron/main.ts +
// electron/preload.ts to <capacitorRoot>/dist-electron/*.cjs and packages with
// electron-builder using <capacitorRoot>/electron-builder.config.ts (scaffolded
// by `cap-electron add`/`upgrade --all`). electron-builder and its CLI resolve
// from the Capacitor project root now, not electron/ — see that config file's
// header comment for what needs to be installed there.

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';
import { findDaeCli } from './dae-resolve.js';
import { loadElectronConfig } from './electron-config-loader.js';
import { findInitScriptProblem } from './electron-init.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const marker = `${path.sep}node_modules${path.sep}`;
const markerIdx = __dirname.indexOf(marker);
const capacitorRoot = process.env['CAPACITOR_ROOT_DIR']
  ?? (markerIdx >= 0 ? __dirname.slice(0, markerIdx) : process.cwd());
const electronDir = path.join(capacitorRoot, 'electron');

if (!fs.existsSync(electronDir)) {
  console.error('[cap-electron] electron/ not found — run: npx cap-electron add');
  process.exit(1);
}

if (!fs.existsSync(path.join(electronDir, 'package.json'))) {
  console.error('[cap-electron] electron/package.json not found — electron/ is incomplete. Recreate it with: npx cap-electron add');
  process.exit(1);
}

if (!fs.existsSync(path.join(capacitorRoot, 'electron-builder.config.ts'))) {
  console.warn('[cap-electron] electron-builder.config.ts not found in the project root — run: npx cap-electron upgrade --all');
}

const platformArg = process.argv[2];

const daeCli = findDaeCli(electronDir);
if (!daeCli) {
  console.error('[cap-electron] @devioarts/electron not found — run npm install in electron/');
  process.exit(1);
}

console.log('[cap-electron] Building (dae build)...');
try {
  execFileSync(process.execPath, [daeCli, 'build', ...(platformArg ? [platformArg] : [])], {
    cwd: capacitorRoot,
    stdio: 'inherit',
    env: { ...process.env, DAE_PROJECT_ROOT: capacitorRoot },
  });
} catch {
  console.error('[cap-electron] dae build failed — see output above.');
  process.exit(1);
}

const app = ((await loadElectronConfig(capacitorRoot))['app'] ?? {}) as { distDir?: string; loadMode?: string };
const problem = findInitScriptProblem(path.resolve(capacitorRoot, app.distDir ?? 'dist'), app.loadMode === 'file');
if (problem) {
  console.error(`[cap-electron] Don't release this build: ${problem}, so Capacitor plugins would use their web versions.`);
  console.error('Add <script src="electron-init.js"></script> right after <body> in the page your web build starts from, and make sure the build copies public/electron-init.js.');
  process.exit(1);
}

console.log('[cap-electron] Build done.');
