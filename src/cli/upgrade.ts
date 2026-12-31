#!/usr/bin/env node
// cap-electron upgrade — re-sources main.ts/preload.ts (unmodified from the
// installed @devioarts/electron package, with Capacitor's marker-based
// injections re-applied — see main-preload-inject.ts) and refreshes system
// files in electron/, leaving all user/plugins/capacitor-plugins files and
// generated/ directories untouched.
// Pass --all to also create missing electron.config.ts/electron-builder.config.ts,
// refresh tsconfig.electron.json (all sourced from the installed
// @devioarts/electron package, project root), and merge dependencies and
// scripts into electron/package.json.
// A 0.3 project is converted first (see legacy-project.ts), always with --all.

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { execFileSync, execSync } from 'child_process';
import { readAppMeta } from './metadata.js';
import { findPackageRoot } from './dae-resolve.js';
import { sourceAndInjectMainPreload } from './main-preload-inject.js';
import { readCapacitorConfig } from './capacitor-config.js';
import { ensureMainField, writeElectronTsconfig, writeProjectConfigs } from './project-config.js';
import {
  BACKUP_DIR,
  assertBackupIsFree,
  backupPackageJson,
  convertLegacyConfig,
  dropLegacyScripts,
  isLegacyProject,
  listUserFiles,
  moveLegacyFiles,
  renderConfig,
  renderElectronConfig,
} from './legacy-project.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const marker = `${path.sep}node_modules${path.sep}`;
const markerIdx = __dirname.indexOf(marker);
const capacitorRoot = process.env['CAPACITOR_ROOT_DIR']
  ?? (markerIdx >= 0 ? __dirname.slice(0, markerIdx) : process.cwd());

const electronDir = path.join(capacitorRoot, 'electron');
const legacy = isLegacyProject(electronDir);
// A conversion stopped after the old files moved away no longer looks like 0.3, but still needs the rest.
const unfinished = fs.existsSync(path.join(capacitorRoot, BACKUP_DIR))
  && !fs.existsSync(path.join(capacitorRoot, 'tsconfig.electron.json'));
const includeAll = legacy || unfinished || process.argv.includes('--all');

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
    const notes = legacy ? await convertLegacyProject(path.join(templateDir, 'package.json')) : null;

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
        for (const name of writeProjectConfigs(pkgTemplates, capacitorRoot, readAppMeta(capacitorRoot))) {
          console.log(`  added    ${name} (new file)`);
          updated++;
        }
        ensureMainField(capacitorRoot);
        writeElectronTsconfig(pkgTemplates, capacitorRoot);
        console.log('  updated  tsconfig.electron.json');
        updated++;
      }

      const pkgUpdated = mergePackageJson(
        path.join(templateDir, 'package.json'),
        path.join(electronDir, 'package.json'),
      );
      if (pkgUpdated) {
        console.log('  merged   package.json (scripts, devDependencies, dependencies)');
        updated++;
      }
    }

    console.log(`\n[cap-electron] Done — ${updated} item(s) updated.`);
    if (!includeAll) {
      console.log('  Tip: run with --all to also refresh tsconfig.electron.json and the dependencies and scripts in electron/package.json');
    }

    console.log('\nRunning sync...');
    execFileSync(process.execPath, [path.join(__dirname, 'update.js')], { stdio: 'inherit' });

    if (notes) printLegacyNotes(notes);
  } catch (e) {
    console.error(`[cap-electron] Upgrade failed: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
}

// Repeating this after an interruption is safe: existing configs and backups are kept, and the
// project counts as 0.3 until moveLegacyFiles() finishes.
async function convertLegacyProject(templatePkgPath: string): Promise<string[]> {
  console.log('[cap-electron] Converting the 0.3 project...\n');
  assertBackupIsFree(capacitorRoot);

  const capacitorConfig = await readCapacitorConfig(capacitorRoot);
  if (!capacitorConfig) throw new Error('The Capacitor config could not be read, nothing was changed.');
  process.env['CAPACITOR_CONFIG'] = JSON.stringify(capacitorConfig);

  const { electronConfig, builderConfig, notes } = convertLegacyConfig(capacitorRoot, capacitorConfig, readAppMeta(capacitorRoot));
  for (const [name, content] of [
    ['electron.config.ts', renderElectronConfig(electronConfig)],
    ['electron-builder.config.ts', renderConfig('Configuration', 'electron-builder', builderConfig)],
  ] as const) {
    const dest = path.join(capacitorRoot, name);
    if (fs.existsSync(dest)) {
      console.log(`  kept     ${name}`);
      continue;
    }
    fs.writeFileSync(dest, content);
    console.log(`  created  ${name}`);
  }
  if (['ts', 'js'].some((ext) => {
    const file = path.join(capacitorRoot, `capacitor.config.${ext}`);
    return fs.existsSync(file) && fs.readFileSync(file, 'utf-8').includes('process.env');
  })) {
    notes.push('The Capacitor config uses process.env. electron.config.ts and electron-builder.config.ts contain the current values, so remove any secrets from them before you commit.');
  }

  // electron-builder packages the root's own electron when there is one.
  const readDeps = (file: string): Record<string, string> => {
    const pkg = JSON.parse(fs.readFileSync(file, 'utf-8')) as Record<string, Record<string, string> | undefined>;
    return { ...pkg['dependencies'], ...pkg['devDependencies'] };
  };
  const rootElectron = readDeps(path.join(capacitorRoot, 'package.json'))['electron'];
  const templateElectron = readDeps(templatePkgPath)['electron'];
  if (rootElectron && rootElectron !== templateElectron) {
    notes.push(`The root package.json has electron ${rootElectron}, but 1.0 needs ${templateElectron}: npm install --save-dev electron@${templateElectron}`);
  }

  const pkgPath = path.join(electronDir, 'package.json');
  backupPackageJson(capacitorRoot);
  mergePackageJson(templatePkgPath, pkgPath);
  dropLegacyScripts(pkgPath);
  console.log('  merged   package.json\n');

  // Before the old files move away, so a failed install leaves a project that can be upgraded again.
  try {
    execSync('npm install', { cwd: electronDir, stdio: 'inherit' });
  } catch {
    throw new Error('npm install failed in electron/. Fix the problem above and run the command again.');
  }
  if (!findPackageRoot(electronDir, '@devioarts/electron')) throw new Error('@devioarts/electron was not installed in electron/.');

  moveLegacyFiles(capacitorRoot);
  console.log(`\n  moved    old files to ${BACKUP_DIR}/\n`);
  return notes;
}

function printLegacyNotes(notes: string[]): void {
  const files = listUserFiles(capacitorRoot);
  console.log('\n[cap-electron] Converted from 0.3. Finish these steps by hand:');
  for (const note of [
    ...(files.length > 0 ? [`If you changed any of these files in ${BACKUP_DIR}/src, move your changes to electron/user/ or electron/capacitor-plugins/user/: ${files.join(', ')}.`] : []),
    'Remove plugins.Electron and the import from ./electron/src from the Capacitor config; they are no longer used.',
    'Install electron-builder in the project root to package the app: npm install --save-dev electron-builder@^26.18.1',
    ...notes,
  ]) console.log(`  - ${note}`);
  console.log('  Guide: https://github.com/devioarts/capacitor-electron/blob/main/docs/upgrade-from-0.3.md');
}

// Copies files from templateDir into electronDir that don't already exist there.
// Returns the number of files added.
function addMissingFiles(templateDir: string, electronDir: string, label: string): number {
  if (!fs.existsSync(templateDir)) return 0;

  let added = 0;
  for (const entry of fs.readdirSync(templateDir, { withFileTypes: true })) {
    const src = path.join(templateDir, entry.name);
    const dest = path.join(electronDir, entry.name);
    if (entry.isDirectory()) {
      added += addMissingFiles(src, dest, `${label}/${entry.name}`);
    } else if (!fs.existsSync(dest)) {
      fs.mkdirSync(electronDir, { recursive: true });
      fs.copyFileSync(src, dest);
      console.log(`  added    ${label}/${entry.name} (new file)`);
      added++;
    }
  }
  return added;
}

function mergePackageJson(templatePkgPath: string, existingPkgPath: string): boolean {
  if (!fs.existsSync(templatePkgPath) || !fs.existsSync(existingPkgPath)) return false;

  type Pkg = Record<string, unknown>;
  const tpl = JSON.parse(fs.readFileSync(templatePkgPath, 'utf-8')) as Pkg;
  const existing = JSON.parse(fs.readFileSync(existingPkgPath, 'utf-8')) as Pkg;

  const merged: Pkg = {
    // Name, version, author and any other field belong to the project.
    ...existing,
    type: tpl['type'],
    main: tpl['main'],
    // Existing first so user additions are kept, template versions win for shared keys
    dependencies:    { ...(existing['dependencies'] ?? {}), ...(tpl['dependencies'] ?? {}) },
    devDependencies: { ...(existing['devDependencies'] ?? {}), ...(tpl['devDependencies'] ?? {}) },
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
