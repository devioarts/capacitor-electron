// Converts a 0.3 project to the 1.0 layout: plugins.Electron from the Capacitor config
// becomes electron.config.ts + electron-builder.config.ts, and the old generated files move
// to a backup folder. Values that decide where the installed app finds its data (folder
// name, load mode, protocol) are always written out, because the 1.0 defaults differ.
import * as fs from 'fs';
import * as path from 'path';
import { toSafeUserDataName } from '../shared/user-data-name.js';
import { normalizeWebDir } from './project-config.js';
import { missingDebMetadata, parseAuthor, type AppMeta } from './metadata.js';

type Json = Record<string, unknown>;

export const BACKUP_DIR = 'electron-0.3-backup';

// src last: while it is in place, an interrupted upgrade still counts as a 0.3 project.
const LEGACY_FILES = ['main.ts', 'preload.ts', 'electron-builder.js', 'tsconfig.json', 'src'];

// Scripts of the 0.3 template that package with the removed electron-builder.js.
const LEGACY_SCRIPT = /^npm run build && electron-builder( --(dir|mac|win|linux|x64|arm64))*$/;

export function isLegacyProject(electronDir: string): boolean {
  return fs.existsSync(path.join(electronDir, 'src', 'system'));
}

export interface ConvertedProject {
  electronConfig: Json;
  builderConfig: Json;
  /** What the developer has to check or finish by hand. */
  notes: string[];
}

export function convertLegacyConfig(root: string, capacitorConfig: Json, meta: AppMeta): ConvertedProject {
  const electronDir = path.join(root, 'electron');
  const electronPkg = readJson(path.join(electronDir, 'package.json'));
  const legacy = record(record(capacitorConfig['plugins'])['Electron']);
  const notes: string[] = [];
  const webDir = normalizeWebDir(meta.webDir);
  const rootAssets: string[] = [];

  // 0.3: a leading slash meant the project root, anything else electron/assets/.
  const asset = (value: unknown): unknown => {
    if (typeof value !== 'string' || !value) return value;
    if (!value.startsWith('/')) return `electron/assets/${value}`;
    const file = value.replace(/^\/+/, '');
    rootAssets.push(file);
    return file;
  };

  // ── electron.config.ts ──
  const { serveMode, protocol, security: appSecurity, externalCommands, autoUpdater, ...app } = record(legacy['app']);
  const { icon, webPreferences, ...browserWindow } = record(legacy['browserWindow']);
  const { preload: _p, contextIsolation: _c, nodeIntegration: _n, nodeIntegrationInWorker, partition, ...otherWebPreferences } = record(webPreferences);
  const ui = record(legacy['ui']);
  const splash = record(ui['splashScreen']);
  const tray = record(ui['trayMenu']);
  const dropped = Object.keys(compact({ nodeIntegrationInWorker, partition }));
  if (dropped.length > 0) {
    notes.push(`These browserWindow.webPreferences can no longer be set in 1.0 and were not converted: ${dropped.join(', ')}.`);
  }

  const electronConfig = compact({
    appId: meta.appId,
    appName: meta.appName,
    userDataName: legacyUserDataName(electronPkg, meta.appName),
    dev: legacy['dev'],
    app: compact({
      loadMode: serveMode ?? 'file',
      protocol: serveMode === 'protocol' || protocol
        ? { scheme: 'capacitor-electron', ...record(protocol) }
        : undefined,
      distDir: webDir,
      ...app,
    }),
    processes: externalCommands ? { externalCommands } : undefined,
    autoUpdater,
    browserWindow: compact({
      ...browserWindow,
      icon: asset(icon),
      backgroundColor: capacitorConfig['backgroundColor'],
      webPreferences: otherWebPreferences,
    }),
    security: compact({ ...record(legacy['security']), ...record(appSecurity) }),
    ui: compact({
      ...ui,
      splashScreen: ui['splashScreen'] && compact({ ...splash, image: asset(splash['image']) }),
      trayMenu: ui['trayMenu'] && compact({ ...tray, icon: asset(tray['icon']) }),
    }),
    capacitorPlugins: legacy['capacitorPlugins'],
  });

  // ── electron-builder.config.ts ── the 0.3 defaults with the project's overrides on top.
  const { files, extraResources, ...overrides } = record(rebase(legacy['builder'], electronDir));
  if (files) {
    notes.push('builder.files was not converted, because paths are now relative to the project root. Add your entries to "files" in electron-builder.config.ts.');
  }
  for (const [key, value] of [['appId', meta.appId], ['productName', meta.appName]] as const) {
    if (overrides[key] !== undefined && overrides[key] !== value) {
      notes.push(`builder.${key} is ${JSON.stringify(overrides[key])}, but 1.0 packages with the value from electron.config.ts ("${value}"). A different value makes installed apps miss updates.`);
    }
  }

  // The web build is packaged through "files" now; only executables stay outside the archive.
  const resources = (Array.isArray(extraResources) ? extraResources : extraResources ? [extraResources] : [])
    .filter((entry) => record(entry)['to'] !== 'app');
  const commands = Object.values(record(externalCommands)).map(record);
  if (commands.some((command) => (command['resolve'] ?? 'app') === 'app')) {
    resources.push({ from: `${webDir}/bin`, to: 'app/bin' });
  }

  const hasAssets = fs.existsSync(path.join(electronDir, 'assets'));
  const findIcon = (...names: string[]): string | undefined => names
    .map((name) => `electron/assets/${name}`)
    .find((file) => fs.existsSync(path.join(root, file)));
  const executableName = toSafeUserDataName(meta.appName, meta.appId) ?? 'app';
  const { name: author, email } = parseAuthor(electronPkg['author']);

  const icons = {
    mac: findIcon('icon.icns', 'icon.png'),
    win: findIcon('icon.ico', 'icon.png'),
    linux: findIcon('icon.png'),
  };
  if (record(overrides['nsis'])['uninstallerIcon'] !== undefined || findIcon('uninstallerIcon.ico')) {
    notes.push('A separate uninstaller icon (nsis.uninstallerIcon or uninstallerIcon.ico) breaks the uninstaller when the Windows installer is built on macOS. Remove it, or build on Windows.');
  }

  const builderConfig = merge(compact({
    // For platforms without their own icon below; writeProjectConfigs() adds the file.
    icon: icons.mac && icons.win && icons.linux ? undefined : 'assets/icon.png',
    directories: compact({ output: 'release', buildResources: hasAssets ? 'electron/assets' : undefined }),
    files: [
      `${webDir}/**/*`,
      'dist-electron/**/*',
      ...(hasAssets ? ['electron/assets/**/*'] : []),
      ...new Set(rootAssets),
      { from: 'electron', to: '.', filter: ['capacitor.config.json'] },
    ],
    extraResources: resources.length > 0 ? resources : undefined,
    mac: compact({
      category: 'public.app-category.utilities',
      icon: icons.mac,
      // The updater downloads the zip.
      target: [{ target: 'dmg', arch: ['arm64', 'x64'] }, { target: 'zip', arch: ['arm64', 'x64'] }],
    }),
    win: compact({
      icon: icons.win,
      executableName,
      artifactName: `${executableName}-Setup-\${version}-\${arch}.\${ext}`,
      target: [{ target: 'nsis', arch: ['x64', 'arm64'] }],
      signExecutable: false,
    }),
    linux: compact({
      icon: icons.linux,
      // An installed AppImage, the 0.3 default, can only update to another AppImage.
      target: [{ target: 'deb', arch: ['x64', 'arm64'] }, { target: 'AppImage', arch: ['x64', 'arm64'] }],
      category: 'Utility',
      maintainer: email ? `${author ?? meta.appName} <${email}>` : undefined,
      vendor: author ?? meta.appName,
      syncDesktopName: true,
    }),
    // Without this its desktop entry turns the sandbox off even where it works.
    appImage: { executableArgs: [] },
    nsis: {
      oneClick: false,
      allowToChangeInstallationDirectory: true,
      createStartMenuShortcut: true,
      shortcutName: meta.appName,
    },
  }), overrides);

  const targetNames = (target: unknown): string[] => (Array.isArray(target) ? target : [target])
    .map((entry) => String(record(entry)['target'] ?? entry).toLowerCase());
  const macTargets = targetNames(record(builderConfig['mac'])['target']);
  if (macTargets.includes('dmg') && !macTargets.includes('zip')) {
    notes.push("Add 'zip' to mac.target in electron-builder.config.ts if the app updates itself on macOS. The updater downloads the .zip, not the .dmg.");
  }

  const linux = record(builderConfig['linux']);
  const targets = targetNames(linux['target']);
  if (record(overrides['linux'])['target'] === undefined) {
    notes.push('Linux builds now create a .deb besides the AppImage. Keep AppImage in linux.target and publish both: apps installed as AppImage, the 0.3 default, can only update to another AppImage.');
  }
  if (targets.includes('appimage')) {
    notes.push('On systems that restrict user namespaces, such as Ubuntu 24.04, an AppImage starts the app without the Chromium sandbox. Offer the .deb there.');
  }
  const missing = missingDebMetadata(root, linux['maintainer'] ?? record(builderConfig['deb'])['maintainer']);
  if (targets.includes('deb') && missing.length > 0) {
    notes.push(`Set ${missing.join(' and ')} in the root package.json, otherwise the .deb build fails.`);
  }

  const rootVersion = string(readJson(path.join(root, 'package.json'))['version']);
  const version = string(electronPkg['version']);
  if (version && version !== rootVersion) {
    notes.push(`The app version was ${version} (electron/package.json), but 1.0 packages the version from the root package.json (${rootVersion ?? 'not set'}). Set a higher version than the last release there, otherwise installed apps won't update.`);
  }

  notes.push(...stricterDefaultNotes(root, webDir, externalCommands !== undefined));
  return { electronConfig, builderConfig, notes };
}

/** Finds a file call whose arguments never mention `directory`. */
function callsWithoutDirectory(source: string): boolean {
  const call = /\bFilesystem\s*\.\s*(?:readFile|writeFile|appendFile|deleteFile|mkdir|rmdir|readdir|getUri|stat|rename|copy|downloadFile)\s*\(/g;
  while (call.exec(source)) {
    let end = call.lastIndex;
    for (let depth = 1; depth > 0 && end < source.length; end++) {
      if (source[end] === '(') depth++;
      else if (source[end] === ')') depth--;
    }
    if (!/directory/i.test(source.slice(call.lastIndex, end))) return true;
  }
  return false;
}

const SOURCE_FILE = /\.(?:[cm]?[jt]sx?|vue|svelte|astro|html)$/;

/** 1.0 allows less by default. Mentions only what the project's own web code uses. */
function stricterDefaultNotes(root: string, webDir: string, externalCommands: boolean): string[] {
  const skipped = new Set(['node_modules', 'electron', BACKUP_DIR, 'ios', 'android', 'dist', 'build', webDir]);
  let source = '';
  const read = (dir: string): void => {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const file = path.posix.join(dir, entry.name);
      if (entry.name.startsWith('.') || skipped.has(entry.name) || skipped.has(file)) continue;
      if (entry.isDirectory()) read(file);
      else if (entry.isFile() && SOURCE_FILE.test(entry.name)) source += fs.readFileSync(path.join(root, file), 'utf-8') + '\n';
    }
  };
  read('');

  const pkg = readJson(path.join(root, 'package.json'));
  const uses = (name: string): boolean => name in { ...record(pkg['dependencies']), ...record(pkg['devDependencies']) };
  const permissions = ([
    [/\bdesktopCapture\b/, 'display-capture'],
    [/\bnavigator\s*\??\.\s*usb\b/, 'usb'],
    [/\bnavigator\s*\??\.\s*hid\b/, 'hid'],
    [/\bnavigator\s*\??\.\s*serial\b/, 'serial'],
    [/\bnew\s+(?:window\.)?Notification\(|(?<!\w)Notification\.(?:permission|requestPermission)\b/, 'notifications'],
  ] as const).filter(([pattern]) => pattern.test(source)).map(([, name]) => `'${name}'`);

  const notes: string[] = [];
  if (permissions.length > 0) {
    notes.push(`Your code uses features that 1.0 denies by default. Add to electron.config.ts: security.allowedPermissions: [${permissions.join(', ')}].`);
  }
  if (uses('@capacitor/file-viewer')) {
    notes.push("FileViewer opens local files only from the folders in plugins.fileViewer.allowedDirectories in electron.config.ts, and none are allowed by default. Example: ['documents', 'downloads'].");
  }
  if (externalCommands) notes.push('Programs started through externalCommands now end when the app quits.');
  if (/\bappPath\b/.test(source)) notes.push('Links to other sites in windows opened with appPath now open in the browser.');
  if (uses('@capacitor/filesystem') && callsWithoutDirectory(source)) {
    notes.push('Filesystem calls without directory now reach only the mapped directories (Documents, Downloads, app data, temp). If your app uses other full paths, for example from a file dialog, set capacitorPlugins.filesystem.allowAnyPath: true in electron.config.ts.');
  }
  if (uses('@capacitor/file-transfer') && /\bFileTransfer\b/.test(source)) {
    notes.push('FileTransfer now reads and writes only in the mapped directories (Documents, Downloads, app data, temp), for example paths from Filesystem.getUri(). If your app uses other paths, for example from a file dialog, set capacitorPlugins.filesystem.allowAnyPath: true in electron.config.ts.');
  }
  if (uses('@capacitor/inappbrowser') || uses('@capacitor/browser')) {
    notes.push('Pages opened in InAppBrowser or Browser can hand over only web, mailto: and tel: links. List other schemes, such as your own app links, in app.externalWindowAllowedSchemes in electron.config.ts.');
  }
  if (uses('@capacitor/local-notifications') && /\bschedule\s*:\s*\{[^}]*\bon\s*:/.test(source)) {
    notes.push('LocalNotifications.schedule() now rejects schedule.on. Use schedule.at or schedule.every.');
  }
  if (uses('@capacitor/filesystem') && /\.\s*rmdir\s*\(/.test(source)) {
    notes.push('Filesystem.rmdir() no longer deletes a whole directory such as Directory.Data, only what is inside it.');
  }
  return notes;
}

export function renderElectronConfig(config: Json): string {
  // The second import adds the Capacitor-only keys (userDataName, ...) to ElectronConfig.
  return `import type {} from '@devioarts/capacitor-electron';\n${renderConfig('ElectronConfig', '@devioarts/electron', config)}`;
}

export function renderConfig(typeName: string, typePackage: string, config: Json): string {
  const literal = JSON.stringify(config, null, 2).replace(/^(\s*)"([A-Za-z_$][\w$]*)":/gm, '$1$2:');
  return `import type { ${typeName} } from '${typePackage}';\n\n// Converted from plugins.Electron in the Capacitor config.\nconst config: ${typeName} = ${literal};\n\nexport default config;\n`;
}

/** Throws before anything is changed when a file would replace one that is already backed up. */
export function assertBackupIsFree(root: string): void {
  for (const name of LEGACY_FILES) {
    if (fs.existsSync(path.join(root, 'electron', name)) && fs.existsSync(path.join(root, BACKUP_DIR, name))) {
      throw new Error(`${BACKUP_DIR}/${name} already exists. Move ${BACKUP_DIR} elsewhere and run the command again.`);
    }
  }
}

/** Keeps the original package.json; a repeated run must not replace it with a converted one. */
export function backupPackageJson(root: string): void {
  const backup = path.join(root, BACKUP_DIR);
  fs.mkdirSync(backup, { recursive: true });
  const dest = path.join(backup, 'package.json');
  if (!fs.existsSync(dest)) fs.copyFileSync(path.join(root, 'electron', 'package.json'), dest);
}

export function moveLegacyFiles(root: string): void {
  for (const name of LEGACY_FILES) {
    const from = path.join(root, 'electron', name);
    if (fs.existsSync(from)) fs.renameSync(from, path.join(root, BACKUP_DIR, name));
  }
}

export function dropLegacyScripts(pkgPath: string): void {
  const pkg = readJson(pkgPath);
  pkg['scripts'] = Object.fromEntries(Object.entries(record(pkg['scripts']))
    .filter(([, command]) => !LEGACY_SCRIPT.test(String(command))));
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
}

/** Files the developer may have edited or added, relative to the backed up src/. */
export function listUserFiles(root: string): string[] {
  const src = path.join(root, BACKUP_DIR, 'src');
  if (!fs.existsSync(src)) return [];
  return (fs.readdirSync(src, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(src, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    .filter((file) => file !== 'index.ts' && !file.startsWith('system/') && !path.basename(file).startsWith('.'))
    .sort();
}

/** The userData folder name 0.3 derived from electron/package.json and appName. */
export function legacyUserDataName(electronPkg: Json, appName: string): string | undefined {
  const packageName = toSafeUserDataName(string(electronPkg['desktopName']), string(electronPkg['name']));
  if (packageName && packageName !== 'app') return packageName;
  return toSafeUserDataName(appName, string(electronPkg['productName'])) ?? packageName ?? undefined;
}

// electron-builder ran in electron/ and now runs in the project root.
function rebase(value: unknown, electronDir: string, key = '', always = false): unknown {
  if (Array.isArray(value)) return value.map((item) => rebase(item, electronDir, key, always));
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([name, item]) =>
      [name, rebase(item, electronDir, name, key === 'directories' || name === 'from')]));
  }
  if (typeof value !== 'string' || !value || key === 'to' || path.isAbsolute(value)) return value;
  const isFile = /[/.]/.test(value) && fs.existsSync(path.join(electronDir, value));
  return always || isFile ? path.posix.join('electron', value.replace(/\\/g, '/')) : value;
}

function merge(base: Json, override: Json): Json {
  const out: Json = { ...base };
  for (const [key, value] of Object.entries(override)) {
    out[key] = isRecord(out[key]) && isRecord(value) ? merge(out[key], value) : value;
  }
  return out;
}

/** Drops undefined values and objects left without any setting. */
function compact(value: Json): Json {
  return Object.fromEntries(Object.entries(value)
    .filter(([, item]) => item !== undefined && !(isRecord(item) && Object.keys(item).length === 0)));
}

function readJson(file: string): Json {
  return fs.existsSync(file) ? record(JSON.parse(fs.readFileSync(file, 'utf-8'))) : {};
}

function record(value: unknown): Json {
  return isRecord(value) ? value : {};
}

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function string(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}
