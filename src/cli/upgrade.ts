#!/usr/bin/env node
// cap-electron upgrade — re-sources main.ts/preload.ts (unmodified from the
// installed @devioarts/electron package, with Capacitor's marker-based
// injections re-applied — see main-preload-inject.ts) and refreshes system
// files in electron/, leaving all user/plugins/capacitor-plugins files and
// generated/ directories untouched.
// Pass --all to also refresh electron.config.ts, electron-builder.config.ts,
// tsconfig.electron.json (all sourced from the installed @devioarts/electron
// package, project root), and smart-merge electron/package.json.

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';
import { readAppMeta, syncElectronPackageMetadata } from './metadata.js';
import { findPackageRoot } from './dae-resolve.js';
import { sourceAndInjectMainPreload } from './main-preload-inject.js';
import { readCapacitorConfig } from './capacitor-config.js';
import { ensureMainField, writeProjectConfigs } from './project-config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const marker = `${path.sep}node_modules${path.sep}`;
const markerIdx = __dirname.indexOf(marker);
const capacitorRoot = process.env['CAPACITOR_ROOT_DIR']
  ?? (markerIdx >= 0 ? __dirname.slice(0, markerIdx) : process.cwd());

const electronDir = path.join(capacitorRoot, 'electron');
const includeAll = process.argv.includes('--all');

async function main(): Promise<void> {
  if (!fs.existsSync(electronDir)) {
    console.error('[cap-electron] electron/ not found — run: npx cap-electron add');
    process.exit(1);
  }

  const templateDir = path.join(__dirname, '..', '..', 'templates', 'electron');
  if (!fs.existsSync(templateDir)) {
    console.error(`[cap-electron] Template not found: ${templateDir}`);
    process.exit(1);
  }

  try {
    console.log('[cap-electron] Upgrading system files...\n');
    let updated = 0;

    const pkgRoot = findPackageRoot(electronDir, '@devioarts/electron');
    const pkgTemplates = pkgRoot ? path.join(pkgRoot, 'templates') : null;

    if (pkgTemplates) {
      try {
        sourceAndInjectMainPreload(path.join(pkgTemplates, 'electron'), electronDir);
        console.log('  updated  main.ts');
        console.log('  updated  preload.ts');
        updated += 2;
      } catch (e) {
        console.error(`  ✗  ${e instanceof Error ? e.message : String(e)}`);
        process.exit(1);
      }
    } else {
      console.warn('  ⚠  @devioarts/electron not found — skipping main.ts/preload.ts (run npm install in electron/ first)');
    }

    const generatedDir = path.join(electronDir, 'capacitor-plugins', 'generated');
    if (fs.existsSync(generatedDir)) {
      fs.rmSync(generatedDir, { recursive: true, force: true });
      console.log('  cleaned  capacitor-plugins/generated/');
    }

    // Add missing user-editable files (never overwrite existing ones): our
    // own Capacitor plugin extension point, plus @devioarts/electron's own
    // user/ and plugins/user/ from the installed package.
    updated += addMissingFiles(path.join(templateDir, 'capacitor-plugins', 'user'), path.join(electronDir, 'capacitor-plugins', 'user'), 'capacitor-plugins/user');

    if (pkgTemplates) {
      updated += addMissingFiles(path.join(pkgTemplates, 'electron', 'user'), path.join(electronDir, 'user'), 'user');
      updated += addMissingFiles(path.join(pkgTemplates, 'electron', 'plugins', 'user'), path.join(electronDir, 'plugins', 'user'), 'plugins/user');
    } else {
      console.warn('  ⚠  @devioarts/electron not found — skipping user/plugins/user (run npm install in electron/ first)');
    }

    if (includeAll) {
      if (pkgTemplates) {
        const capacitorConfig = await readCapacitorConfig(capacitorRoot);
        if (capacitorConfig) process.env['CAPACITOR_CONFIG'] = JSON.stringify(capacitorConfig);
        for (const name of writeProjectConfigs(pkgTemplates, capacitorRoot, readAppMeta(capacitorRoot), true)) {
          console.log(`  updated  ${name}`);
          updated++;
        }
        ensureMainField(capacitorRoot);
        updated += copyOverwrite(path.join(pkgTemplates, 'tsconfig.json'), path.join(capacitorRoot, 'tsconfig.electron.json'));
      }

      const pkgUpdated = mergePackageJson(
        path.join(templateDir, 'package.json'),
        path.join(electronDir, 'package.json'),
      );
      if (pkgUpdated) {
        console.log('  merged   package.json (scripts, devDependencies, dependencies)');
        updated++;
      }
      if (syncElectronPackageMetadata(
        capacitorRoot,
        path.join(electronDir, 'package.json'),
        path.join(electronDir, 'package-lock.json'),
      )) {
        console.log('  synced   package metadata');
        updated++;
      }
    }

    console.log(`\n[cap-electron] Done — ${updated} item(s) updated.`);
    if (!includeAll) {
      console.log('  Tip: run with --all to also refresh electron.config.ts, electron-builder.config.ts, tsconfig.electron.json, and package.json');
    }

    console.log('\nRunning sync...');
    execFileSync(process.execPath, [path.join(__dirname, 'update.js')], { stdio: 'inherit' });
  } catch (e) {
    console.error(`[cap-electron] Upgrade failed: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
}

// Copies top-level files (not subdirectories) from templateDir into electronDir
// that don't already exist there. Returns the number of files added.
function addMissingFiles(templateDir: string, electronDir: string, label: string): number {
  if (!fs.existsSync(templateDir)) return 0;

  let added = 0;
  for (const entry of fs.readdirSync(templateDir, { withFileTypes: true })) {
    if (entry.isDirectory()) continue;
    const dest = path.join(electronDir, entry.name);
    if (!fs.existsSync(dest)) {
      fs.mkdirSync(electronDir, { recursive: true });
      fs.copyFileSync(path.join(templateDir, entry.name), dest);
      console.log(`  added    ${label}/${entry.name} (new file)`);
      added++;
    }
  }
  return added;
}

function copyOverwrite(src: string, dest: string): number {
  if (!fs.existsSync(src)) return 0;
  fs.copyFileSync(src, dest);
  console.log(`  updated  ${path.relative(capacitorRoot, dest)}`);
  return 1;
}

function mergePackageJson(templatePkgPath: string, existingPkgPath: string): boolean {
  if (!fs.existsSync(templatePkgPath) || !fs.existsSync(existingPkgPath)) return false;

  type Pkg = Record<string, unknown>;
  const tpl = JSON.parse(fs.readFileSync(templatePkgPath, 'utf-8')) as Pkg;
  const existing = JSON.parse(fs.readFileSync(existingPkgPath, 'utf-8')) as Pkg;

  const merged: Pkg = {
    ...tpl,
    // Preserve user identity fields
    name:    existing['name']    ?? tpl['name'],
    version: existing['version'] ?? tpl['version'],
    // Merge deps: existing first so user additions are kept, template versions win for shared keys
    dependencies:    { ...(existing['dependencies'] ?? {}), ...(tpl['dependencies'] ?? {}) },
    devDependencies: { ...(existing['devDependencies'] ?? {}), ...(tpl['devDependencies'] ?? {}) },
    // Merge scripts: template wins for system scripts, user custom scripts preserved
    scripts: { ...(existing['scripts'] ?? {}), ...(tpl['scripts'] ?? {}) },
  };

  fs.writeFileSync(existingPkgPath, JSON.stringify(merged, null, 2) + '\n');
  return true;
}

try {
  await main();
} catch (e) {
  console.error(`[cap-electron] Unexpected error: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}
