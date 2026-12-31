import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { tmpdir } from 'os';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { convertLegacyConfig, legacyUserDataName } from '../../src/cli/legacy-project.js';

let root: string;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'cap-electron-legacy-')); });
afterEach(() => { rmSync(root, { recursive: true, force: true }); });

const write = (file: string, content = '') => {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), content);
};

function convert(electron: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) {
  write('package.json', JSON.stringify({ version: '1.0.0' }));
  write('electron/package.json', JSON.stringify({ name: 'shop-pkg', version: '1.0.0', author: 'Bob <bob@example.com>' }));
  return convertLegacyConfig(root, { plugins: { Electron: electron }, ...extra }, { appId: 'cz.example.shop', appName: 'My Shop', webDir: './www/' });
}

describe('legacyUserDataName', () => {
  it('follows the 0.3 order: package name, then app name when the package is just "app"', () => {
    expect(legacyUserDataName({ name: 'shop-pkg', desktopName: 'desk' }, 'My Shop')).toBe('desk');
    expect(legacyUserDataName({ name: '@acme/shop' }, 'My Shop')).toBe('acme-shop');
    expect(legacyUserDataName({ name: 'app' }, 'My Shop')).toBe('my-shop');
    expect(legacyUserDataName({}, 'My Shop')).toBe('my-shop');
  });
});

describe('convertLegacyConfig', () => {
  it('writes out the 0.3 defaults that decide where data is found', () => {
    const { electronConfig, notes } = convert();
    expect(electronConfig).toEqual({
      appId: 'cz.example.shop',
      appName: 'My Shop',
      userDataName: 'shop-pkg',
      app: { loadMode: 'file', distDir: 'www' },
    });
    expect(notes).toEqual([]);
  });

  it('keeps the page origin in protocol mode, including a custom scheme', () => {
    expect(convert({ app: { serveMode: 'protocol' } }).electronConfig['app'])
      .toMatchObject({ loadMode: 'protocol', protocol: { scheme: 'capacitor-electron' } });
    expect(convert({ app: { serveMode: 'protocol', protocol: { scheme: 'shop', debug: true } } }).electronConfig['app'])
      .toMatchObject({ protocol: { scheme: 'shop', debug: true } });
  });

  it('moves settings to their 1.0 place and asset paths to the project root', () => {
    const { electronConfig, builderConfig, notes } = convert({
      app: {
        security: { secureStorageKeys: 'hashed' },
        externalCommands: { tool: { command: 'tool' } },
        autoUpdater: { enabled: true },
        persistWindowState: true,
      },
      security: { csp: false },
      browserWindow: { icon: '/public/icon.png', webPreferences: { sandbox: false, spellcheck: false, preload: 'x.js', partition: 'persist:old' } },
      ui: { trayMenu: { enabled: true, icon: 'tray.png' } },
    }, { backgroundColor: '#fff' });

    expect(electronConfig).toMatchObject({
      app: { persistWindowState: true },
      processes: { externalCommands: { tool: { command: 'tool' } } },
      autoUpdater: { enabled: true },
      browserWindow: { icon: 'public/icon.png', backgroundColor: '#fff', webPreferences: { sandbox: false } },
      security: { csp: false, secureStorageKeys: 'hashed' },
      ui: { trayMenu: { enabled: true, icon: 'electron/assets/tray.png' } },
    });
    expect(Object.keys(electronConfig['app'] as object).sort()).toEqual(['distDir', 'loadMode', 'persistWindowState']);
    expect(builderConfig['files']).toContain('public/icon.png');
    expect(builderConfig['extraResources']).toEqual([{ from: 'www/bin', to: 'app/bin' }]);
    expect((electronConfig['browserWindow'] as Record<string, unknown>)['webPreferences']).toEqual({ sandbox: false, spellcheck: false });
    expect(notes.join()).toContain('partition');
  });

  it('merges builder overrides over the 0.3 defaults and rebases their paths', () => {
    write('electron/build/ent.plist');
    const { builderConfig, notes } = convert({
      builder: {
        files: ['dist/**'],
        extraResources: [{ from: '../dist', to: 'app' }, { from: '../native', to: 'native' }, { from: 'data', to: 'data' }],
        directories: { output: 'out' },
        mac: { entitlements: 'build/ent.plist', identity: null },
        linux: { category: 'Office' },
        publish: { provider: 'generic', url: 'https://example.com/a' },
      },
    });

    expect(builderConfig).toMatchObject({
      directories: { output: 'electron/out' },
      extraResources: [{ from: 'native', to: 'native' }, { from: 'electron/data', to: 'data' }],
      mac: { category: 'public.app-category.utilities', entitlements: 'electron/build/ent.plist', identity: null },
      win: { executableName: 'my-shop' },
      linux: { category: 'Office', maintainer: 'Bob <bob@example.com>' },
      publish: { provider: 'generic', url: 'https://example.com/a' },
    });
    expect(builderConfig['files']).toContain('www/**/*');
    expect(notes.join()).toContain('builder.files');
  });

  it('warns when the packaged version would change', () => {
    write('package.json', '{}');
    write('electron/package.json', JSON.stringify({ name: 'shop', version: '2.3.1' }));
    const { notes } = convertLegacyConfig(root, {}, { appId: 'a.b', appName: 'Shop', webDir: 'dist' });
    expect(notes.join()).toContain('2.3.1');
  });
});
