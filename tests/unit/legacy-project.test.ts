import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { tmpdir } from 'os';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { convertLegacyConfig, legacyUserDataName } from '../../src/cli/legacy-project.js';
import { missingDebMetadata } from '../../src/cli/metadata.js';

let root: string;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'cap-electron-legacy-')); });
afterEach(() => { rmSync(root, { recursive: true, force: true }); });

const write = (file: string, content = '') => {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), content);
};

/** Every project that gets AppImage by default is told about it. */
const withoutAppImage = (notes: string[]): string[] => notes.filter((note) => !note.includes('AppImage'));

function convert(electron: Record<string, unknown> = {}, extra: Record<string, unknown> = {}, rootPkg: Record<string, unknown> = {}) {
  write('package.json', JSON.stringify({ version: '1.0.0', homepage: 'https://example.com', ...rootPkg }));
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
  it('keeps AppImage besides deb, so installed 0.3 apps can update', () => {
    const { builderConfig, notes } = convert();
    const arch = ['x64', 'arm64'];
    expect(builderConfig['linux']).toMatchObject({ target: [{ target: 'deb', arch }, { target: 'AppImage', arch }] });
    expect(builderConfig['appImage']).toEqual({ executableArgs: [] });
    expect(notes.join()).toContain('can only update to another AppImage');
    expect(notes.join()).toContain('without the Chromium sandbox');
  });

  it('preserves explicit Linux targets and mentions only what concerns them', () => {
    const notesFor = (linux: Record<string, unknown>, rootPkg = {}): string => {
      const { builderConfig, notes } = convert({ builder: { linux } }, {}, rootPkg);
      expect(builderConfig['linux']).toMatchObject(linux);
      expect(notes.join()).not.toContain('can only update');
      return notes.join();
    };
    expect(notesFor({ target: ['AppImage'] }, { homepage: undefined })).toContain('without the Chromium sandbox');
    expect(notesFor({ target: ['AppImage'] }, { homepage: undefined })).not.toContain('.deb build fails');
    expect(notesFor({ target: 'deb' }, { homepage: undefined })).toContain('Set homepage in');
    expect(notesFor({ target: 'deb' })).toBe('');
  });

  it('names the metadata a .deb build would miss', () => {
    write('package.json', '{}');
    expect(missingDebMetadata(root)).toEqual(['homepage', 'an author with an email address']);
    expect(missingDebMetadata(root, 'A <a@a.cz>')).toEqual(['homepage']);
    write('package.json', JSON.stringify({ repository: 'github:a/b', author: { name: 'A', email: 'a@a.cz' } }));
    expect(missingDebMetadata(root)).toEqual([]);
  });

  it('leaves the Debian maintainer to electron-builder when the legacy author lacks an email', () => {
    write('electron/package.json', JSON.stringify({ author: 'Shop' }));
    const { builderConfig } = convertLegacyConfig(root, {}, { appId: 'cz.example.shop', appName: 'My Shop', webDir: 'www' });
    expect(builderConfig['linux']).not.toHaveProperty('maintainer');
  });

  it('writes out the 0.3 defaults that decide where data is found', () => {
    const { electronConfig, notes } = convert();
    expect(electronConfig).toEqual({
      appId: 'cz.example.shop',
      appName: 'My Shop',
      userDataName: 'shop-pkg',
      app: { loadMode: 'file', distDir: 'www' },
    });
    expect(withoutAppImage(notes)).toEqual([]);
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

  it('builds the zip that macOS updates need, and warns when an override leaves it out', () => {
    const { builderConfig, notes } = convert();
    expect(builderConfig['mac']).toMatchObject({ target: [{ target: 'dmg' }, { target: 'zip' }] });
    expect(notes.join()).not.toContain('mac.target');
    expect(convert({ builder: { mac: { target: 'dmg' } } }).notes.join()).toContain('mac.target');
    expect(convert({ builder: { mac: { target: ['dmg', { target: 'zip' }] } } }).notes.join()).not.toContain('mac.target');
  });

  it('uses the neutral icon only for platforms without their own, and warns about an uninstaller icon', () => {
    expect(convert().builderConfig['icon']).toBe('assets/icon.png');
    write('electron/assets/icon.icns');
    expect(convert().builderConfig).toMatchObject({ icon: 'assets/icon.png', mac: { icon: 'electron/assets/icon.icns' } });
    write('electron/assets/icon.png');
    const { builderConfig, notes } = convert({ builder: { nsis: { uninstallerIcon: 'assets/un.ico' } } });
    expect(builderConfig).not.toHaveProperty('icon');
    expect(notes.join()).toContain('uninstaller');
  });

  it('mentions the stricter defaults only when the project uses what they limit', () => {
    write('www/bundle.js', 'desktopCapture; navigator.usb; appPath');
    write('node_modules/x/index.js', 'new Notification("x")');
    write('src/a.ts', 'LocalNotifications.requestPermissions(); files.rmdir({ path });');
    expect(withoutAppImage(convert().notes)).toEqual([]);

    write('src/pages/b.vue', 'window.Electron.desktopCapture.getSources(); navigator.serial; windows.create({ appPath: "#/x" }); Notification.permission');
    const { notes } = convert({ app: { externalCommands: { tool: { command: 'tool', resolve: 'path' } } } });
    expect(notes.join('\n')).toContain("security.allowedPermissions: ['display-capture', 'serial', 'notifications']");
    expect(notes.join('\n')).toMatch(/externalCommands[^]*appPath/);
    expect(withoutAppImage(notes)).toHaveLength(3);

    write('package.json', JSON.stringify({ version: '1.0.0', dependencies: { '@capacitor/filesystem': '8', '@capacitor/file-viewer': '2' } }));
    const all = convertLegacyConfig(root, {}, { appId: 'a.b', appName: 'Shop', webDir: 'www' }).notes.join('\n');
    expect(all).toContain('plugins.fileViewer.allowedDirectories');
    expect(all).toContain('Filesystem.rmdir()');
    expect(all).not.toContain('allowAnyPath');
  });

  it.each([
    ['@capacitor/filesystem', 'Filesystem.readFile({ path: getPath(x), directory: Directory.Data })', 'Filesystem.readFile({ path: getPath(x) })', 'allowAnyPath'],
    ['@capacitor/file-transfer', 'files.transfer()', 'FileTransfer.uploadFile({ url, path })', 'FileTransfer now'],
    ['@capacitor/local-notifications', 'n({ schedule: { at } }); emitter.on()', 'n({ schedule: { on: { weekday: 2 } } })', 'schedule.on'],
  ])('mentions %s only when the call needs a change', (name, fine, affected, note) => {
    const notes = (code: string) => {
      write('src/a.ts', code);
      write('package.json', JSON.stringify({ version: '1.0.0', dependencies: { [name]: '8' } }));
      return convertLegacyConfig(root, {}, { appId: 'a.b', appName: 'Shop', webDir: 'www' }).notes.join();
    };
    expect(notes(fine)).not.toContain(note);
    expect(notes(`${fine}; ${affected}`)).toContain(note);
  });

  it('warns when the packaged version would change', () => {
    write('package.json', '{}');
    write('electron/package.json', JSON.stringify({ name: 'shop', version: '2.3.1' }));
    const { notes } = convertLegacyConfig(root, {}, { appId: 'a.b', appName: 'Shop', webDir: 'dist' });
    expect(notes.join()).toContain('2.3.1');
  });
});
