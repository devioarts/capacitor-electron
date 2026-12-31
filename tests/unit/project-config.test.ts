import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { tmpdir } from 'os';
import { fileURLToPath } from 'url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ensureMainField, writeElectronTsconfig, writeProjectConfigs } from '../../src/cli/project-config.js';

// The real templates, so an upstream change that breaks the replacements fails here.
const templates = resolve(dirname(fileURLToPath(import.meta.url)), '../../node_modules/@devioarts/electron/templates');
const meta = { appId: 'cz.example.shop', appName: `Bob's $& "Shop"`, webDir: './www/' };

let root: string;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'cap-electron-project-')); });
afterEach(() => { rmSync(root, { recursive: true, force: true }); });

const read = (name: string) => readFileSync(join(root, name), 'utf-8');

describe('writeProjectConfigs', () => {
  it('carries the Capacitor identity and web dir into both configs', () => {
    expect(writeProjectConfigs(templates, root, meta)).toEqual(['electron.config.ts', 'electron-builder.config.ts', 'assets/icon.png']);
    expect(read('electron.config.ts')).toContain(`import type {} from '@devioarts/capacitor-electron';`);

    const config = read('electron.config.ts');
    expect(config).toContain(`appId: "cz.example.shop"`);
    expect(config).toContain(`appName: ${JSON.stringify(meta.appName)}`);
    expect(config).toContain(`loadMode: 'protocol',\n    protocol: { scheme: 'capacitor-electron' },`);
    expect(config).toContain(`distDir: "www"`);

    const builder = read('electron-builder.config.ts');
    expect(builder).toContain("target: ['deb']");
    expect(builder).toContain(`"www/**/*"`);
    expect(builder).not.toContain(`'dist/**/*'`);
    expect(builder).toContain(`{ from: 'electron', to: '.', filter: ['capacitor.config.json'] }`);
    // Plugins load files from their own package at runtime, e.g. SQLite's worker.
    expect(builder).not.toContain('!node_modules');
    expect(builder).toContain(`'assets/**/*',`);
  });

  it('never overwrites existing configs', () => {
    writeFileSync(join(root, 'electron.config.ts'), 'mine');
    expect(writeProjectConfigs(templates, root, meta)).toEqual(['electron-builder.config.ts', 'assets/icon.png']);
    expect(read('electron.config.ts')).toBe('mine');
    expect(writeProjectConfigs(templates, root, meta)).toEqual([]);
  });
});

describe('writeElectronTsconfig', () => {
  it('covers only the Electron files, not the web app or the 0.3 backup', () => {
    writeElectronTsconfig(templates, root);
    expect((JSON.parse(read('tsconfig.electron.json')) as { include: string[] }).include)
      .toEqual(['electron.config.ts', 'electron-builder.config.ts', 'electron/**/*.ts']);
  });
});

describe('ensureMainField', () => {
  const mainAfter = (pkg: Record<string, unknown>) => {
    writeFileSync(join(root, 'package.json'), JSON.stringify(pkg));
    ensureMainField(root);
    return (JSON.parse(read('package.json')) as { main?: string }).main;
  };

  it('sets main when it is missing or points to a file that does not exist', () => {
    expect(mainAfter({ name: 'app' })).toBe('dist-electron/main.cjs');
    expect(mainAfter({ name: 'app', main: 'index.js' })).toBe('dist-electron/main.cjs');
  });

  it('keeps a main that points to an existing file', () => {
    mkdirSync(join(root, 'lib'));
    writeFileSync(join(root, 'lib', 'index.js'), '');
    expect(mainAfter({ name: 'app', main: 'lib/index.js' })).toBe('lib/index.js');
    expect(existsSync(join(root, 'lib', 'index.js'))).toBe(true);
  });
});
