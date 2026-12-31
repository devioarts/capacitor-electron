#!/usr/bin/env node
// capacitor:sync — mirrors what "cap sync" does for other platforms:
//   1. Processes capacitor.config → writes electron/capacitor.config.json
//      (appId/appName/webDir/backgroundColor + other plugins' declared config
//      sections only — Electron's OWN settings live in electron.config.ts now,
//      not here; see docs/architecture.md)
//   2. Scans for Capacitor Electron plugins, generates:
//        capacitor-plugins/generated/preload.ts  — preload plugin registry
//        capacitor-plugins/generated/main.ts     — main-process plugin registration
//   3. Runs `dae sync` to regenerate electron/plugins/generated/* — @devioarts/electron's
//      own third-party plugin system, unrelated to Capacitor plugins above.

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { execFileSync } from 'child_process';
import { ensurePublicInit, ensureRootScriptTag } from './electron-init.js';
import { findDaeCli } from './dae-resolve.js';
import { readCapacitorConfig } from './capacitor-config.js';
import {
  type PluginEntry,
  assertPackageName,
  validatePluginSettings,
  isInsideDir,
  generateElectronPluginsAuto,
  generateElectronMainAuto,
} from './update-helpers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Normal npm install: find project root via node_modules boundary in __dirname.
// file:/symlink install: __dirname is outside node_modules, fall back to cwd.
// Capacitor CLI sets CAPACITOR_ROOT_DIR when calling this as a hook.
const marker = `${path.sep}node_modules${path.sep}`;
const markerIdx = __dirname.indexOf(marker);
const capacitorRoot = process.env['CAPACITOR_ROOT_DIR']
  ?? (markerIdx >= 0 ? __dirname.slice(0, markerIdx) : process.cwd());
const electronDir = path.join(capacitorRoot, 'electron');

process.stdout.write('\n');
const start = performance.now();

if (!fs.existsSync(electronDir)) {
  console.error('\x1b[1;31m[cap-electron] electron/ not found — run: npx cap-electron add\x1b[0m');
  process.exit(1);
}

const depRequire = createRequire(import.meta.url);

function findPlugins(): PluginEntry[] {
  const pkgPath = path.join(capacitorRoot, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as Record<string, unknown>;
  const deps = {
    ...(pkg.dependencies as Record<string, string> ?? {}),
    ...(pkg.devDependencies as Record<string, string> ?? {}),
  };

  const found: PluginEntry[] = [];
  const seenPluginClasses = new Set<string>();

  for (const name of Object.keys(deps)) {
    const depPkgPath = path.join(capacitorRoot, 'node_modules', name, 'package.json');
    if (!fs.existsSync(depPkgPath)) continue;

    const depPkg = JSON.parse(fs.readFileSync(depPkgPath, 'utf-8')) as Record<string, unknown>;
    const electronSrc = (depPkg.capacitor as Record<string, unknown> | undefined)
      ?.electron as Record<string, unknown> | undefined;

    if (!electronSrc?.src) continue;

    if (typeof electronSrc.src !== 'string') continue;

    // Only plugins: old packages in the same package.json may have names npm no longer allows.
    const packageName = assertPackageName(name);

    const packageRoot = path.join(capacitorRoot, 'node_modules', name);
    const settingsPath = path.join(packageRoot, electronSrc.src, 'dist', 'plugin-settings.js');
    if (!isInsideDir(packageRoot, settingsPath)) {
      throw new Error(`${packageName}: capacitor.electron.src must stay inside the package`);
    }
    if (!fs.existsSync(settingsPath)) continue;

    let loaded: { pluginSettings?: unknown };
    try {
      loaded = depRequire(settingsPath) as { pluginSettings?: unknown };
    } catch {
      console.warn(`  ⚠  ${name}: failed to load plugin-settings.js, skipping`);
      continue;
    }

    const settings = validatePluginSettings(packageName, loaded.pluginSettings);

    if (seenPluginClasses.has(settings.pluginClass)) {
      throw new Error(`${packageName}: duplicate Electron plugin class ${settings.pluginClass}`);
    }
    seenPluginClasses.add(settings.pluginClass);

    found.push({ packageName, ...settings });
  }

  return found;
}

// window.Electron.* typings now live in @devioarts/electron itself (declaration
// merging in its own `.` export) — this package no longer duplicates them.
const GLOBALS_REFERENCE = '/// <reference types="@devioarts/electron" />';
const LEGACY_GLOBALS_REFERENCE = '/// <reference types="@devioarts/capacitor-electron/globals" />';

function injectGlobalsReference(projectRoot: string): void {
  // Candidate files where Vite/Capacitor/Nuxt/SvelteKit projects keep ambient references.
  const candidates = [
    path.join(projectRoot, 'src', 'vite-env.d.ts'),
    path.join(projectRoot, 'src', 'env.d.ts'),
    path.join(projectRoot, 'src', 'app.d.ts'),
    path.join(projectRoot, 'vite-env.d.ts'),
    path.join(projectRoot, 'env.d.ts'),
  ];

  const generated = path.join(projectRoot, 'src', 'capacitor-electron.d.ts');

  // 0.3 projects reference an export that no longer exists, possibly from their own .d.ts file.
  const declarations = [path.join(projectRoot, 'src'), projectRoot]
    .filter((dir) => fs.existsSync(dir))
    .flatMap((dir) => fs.readdirSync(dir).filter((name) => name.endsWith('.d.ts')).map((name) => path.join(dir, name)));
  for (const file of declarations) {
    const content = fs.readFileSync(file, 'utf-8');
    if (!content.includes(LEGACY_GLOBALS_REFERENCE)) continue;
    fs.writeFileSync(file, content.replace(LEGACY_GLOBALS_REFERENCE, GLOBALS_REFERENCE));
    console.log(`\nUpdated globals reference in ${path.relative(projectRoot, file)}`);
  }

  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue;
    const content = fs.readFileSync(candidate, 'utf-8');
    if (content.includes(GLOBALS_REFERENCE)) {
      console.log(`\nGlobals reference already present in ${path.relative(projectRoot, candidate)}`);
      return;
    }
    fs.writeFileSync(candidate, GLOBALS_REFERENCE + '\n' + content);
    console.log(`\nInjected globals reference into ${path.relative(projectRoot, candidate)}`);
    return;
  }

  // No existing ambient file found — create a minimal one in src/.
  if (!fs.existsSync(generated)) {
    fs.mkdirSync(path.join(projectRoot, 'src'), { recursive: true });
    fs.writeFileSync(generated, GLOBALS_REFERENCE + '\n');
    console.log(`\nCreated src/capacitor-electron.d.ts with globals reference`);
  }
}

async function main(): Promise<void> {
  ensurePublicInit(capacitorRoot);
  ensureRootScriptTag(capacitorRoot);

  const generatedDir = path.join(electronDir, 'capacitor-plugins', 'generated');
  fs.mkdirSync(generatedDir, { recursive: true });

  console.log('Scanning for Capacitor Electron plugins...\n');
  const plugins = findPlugins();

  if (plugins.length === 0) {
    console.log('  No plugins found (looking for capacitor.electron.src + plugin-settings.js).');
  } else {
    for (const { packageName, pluginClass, pluginEvents } of plugins) {
      const eventsNote = pluginEvents?.length ? `  [${pluginEvents.length} event(s)]` : '';
      console.log(`  ✓  ${packageName}  →  ${pluginClass}${eventsNote}`);
    }
  }

  fs.writeFileSync(path.join(generatedDir, 'preload.ts'), generateElectronPluginsAuto(plugins));
  console.log(`\nWritten: capacitor-plugins/generated/preload.ts`);

  fs.writeFileSync(path.join(generatedDir, 'main.ts'), generateElectronMainAuto(plugins));
  console.log(`Written: capacitor-plugins/generated/main.ts`);

  // ── 2. Inject /// <reference types="@devioarts/electron" /> ──────────────

  injectGlobalsReference(capacitorRoot);

  // ── 3. Capacitor config → electron/capacitor.config.json ─────────────────
  //
  // Only appId/appName/webDir/backgroundColor (used by cap-electron copy/run,
  // and as capacitorPlugins' own config-section contract below) — Electron's
  // OWN settings (dev, app, browserWindow, ui, security, ...) live directly in
  // electron.config.ts now, imported by electron/main.ts at build time, not
  // regenerated here.

  console.log('\nProcessing capacitor config...');
  const cfg = await readCapacitorConfig(capacitorRoot);
  if (cfg) {
    const filtered: Record<string, unknown> = {};
    if (cfg['appId'])            filtered['appId']            = cfg['appId'];
    if (cfg['appName'])          filtered['appName']          = cfg['appName'];
    if (cfg['webDir'])           filtered['webDir']           = cfg['webDir'];
    if (cfg['backgroundColor'])  filtered['backgroundColor']  = cfg['backgroundColor'];

    // Collect config section names declared by installed plugins via configSections
    // (e.g. a plugin reading its own `plugins.CapacitorSQLite` section) — unrelated
    // to Electron's own config, which no longer lives under capacitor.config.ts's plugins.
    const allPluginsCfg = cfg['plugins'] as Record<string, unknown> | undefined;
    const extraSections = new Set<string>();
    for (const p of plugins) {
      for (const s of p.configSections ?? []) extraSections.add(s);
    }

    const pluginsOut: Record<string, unknown> = {};
    for (const section of extraSections) {
      if (allPluginsCfg?.[section] !== undefined) pluginsOut[section] = allPluginsCfg[section];
    }
    if (Object.keys(pluginsOut).length > 0) filtered['plugins'] = pluginsOut;

    const dest = path.join(electronDir, 'capacitor.config.json');
    fs.writeFileSync(dest, JSON.stringify(filtered, null, 2) + '\n');
    console.log('Written: electron/capacitor.config.json');

    if (extraSections.size > 0) {
      const present = [...extraSections].filter((s) => allPluginsCfg?.[s] !== undefined);
      const missing = [...extraSections].filter((s) => allPluginsCfg?.[s] === undefined);
      if (present.length > 0) console.log(`  Plugin config sections included: ${present.join(', ')}`);
      if (missing.length > 0) console.warn(`  ⚠  Config sections declared but not found in capacitor.config: ${missing.join(', ')}`);
    }
  } else {
    console.warn('[cap-electron] Could not read capacitor config — skipping.');
  }

  // ── 4. dae sync — regenerates electron/plugins/generated/* for @devioarts/electron's
  //      own third-party plugin system ("dae": {"plugin": true} marker), unrelated
  //      to the Capacitor plugin scan above. No-op if @devioarts/electron isn't
  //      installed yet (first-ever `cap-electron add` run, before npm install).

  const daeCli = findDaeCli(electronDir);
  if (daeCli) {
    console.log('\nRunning dae sync...');
    try {
      execFileSync(process.execPath, [daeCli, 'sync'], {
        cwd: capacitorRoot,
        stdio: 'inherit',
        env: { ...process.env, DAE_PROJECT_ROOT: capacitorRoot },
      });
    } catch {
      console.warn('[cap-electron] dae sync failed — see output above.');
    }
  }
}

main()
  .then(() => {
    const elapsed = (performance.now() - start).toFixed(2);
    console.log(`\x1b[1;32m✔ update electron in ${elapsed}ms\x1b[0m`);
  })
  .catch((e) => {
    const elapsed = (performance.now() - start).toFixed(2);
    console.error(`\x1b[1;31m✖ update electron failed in ${elapsed}ms: ${e instanceof Error ? e.message : String(e)}\x1b[0m`);
    process.exit(1);
  });
