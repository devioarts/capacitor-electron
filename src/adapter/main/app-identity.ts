// Sets a stable userData folder name and the app version before app.whenReady()
// — Capacitor-electron-only concern (@devioarts/electron's own config has no
// equivalent "userData name" derivation, so this can't move upstream).
import { app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { toSafeUserDataName } from '../../shared/user-data-name.js';

type JsonRecord = Record<string, unknown>;

function readJson(file: string): JsonRecord | null {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf-8'));
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

// electron/main.ts is bundled to a different relative location depending on
// how it's built: `npm run build` inside electron/ (dev, cap-electron run)
// outputs electron/dist/main.cjs, while `dae build` (prod packaging) outputs
// <projectRoot>/dist-electron/main.cjs — one level shallower, and electron/
// itself ships alongside it (see electron-builder.config.ts's `files`).
function resolveElectronPackageJsonPath(): string {
  return app.isPackaged
    ? path.join(__dirname, '..', 'electron', 'package.json')
    : path.join(__dirname, '..', 'package.json');
}

/**
 * Sets `app.setPath('userData', ...)` from `config.userDataName` or `config.appName` and
 * `app.setVersion(...)` from `electron/package.json`'s `version`, both before
 * `app.whenReady()`. Must run before any other Electron API call that depends
 * on app identity (window creation, secure-storage key hashing, single-instance
 * lock naming). Call once, synchronously, at the very top of electron/main.ts —
 * before createElectronApp(), which also reads config.appName but doesn't
 * touch userData path or app version itself.
 */
export function bootstrapAppIdentity(config: { appName?: string; userDataName?: string }): void {
  const userDataPath = resolveUserDataPath(app.getPath('appData'), config.userDataName ?? config.appName);
  if (userDataPath && !app.commandLine.hasSwitch('user-data-dir')) {
    app.setPath('userData', userDataPath);
  }
  adoptLegacySecureStorage(app.getPath('userData'));

  const packageMeta = readJson(resolveElectronPackageJsonPath());
  const appVersion = resolveAppVersion(packageMeta);
  // app.setVersion() is a real, documented Electron API missing from @types/electron.
  if (appVersion) (app as unknown as { setVersion(v: string): void }).setVersion(appVersion);
}

/**
 * 0.3 kept secure storage in a subfolder where @devioarts/electron doesn't look. The values are
 * copied, never moved, and only until the new file exists. A failed copy must stop the start:
 * the first new write would otherwise create the new file and hide the old values for good.
 */
export function adoptLegacySecureStorage(userData: string): void {
  const target = path.join(userData, 'secure-storage.json');
  const legacy = path.join(userData, 'CapacitorStorage', 'secure-storage.json');
  if (fs.existsSync(target) || !fs.existsSync(legacy)) return;
  const tmp = `${target}.${process.pid}.tmp`;
  fs.copyFileSync(legacy, tmp);
  fs.renameSync(tmp, target);
}

export function resolveUserDataName(appName: string | undefined): string | null {
  return toSafeUserDataName(appName);
}

export function resolveUserDataPath(appDataPath: string, appName: string | undefined): string | null {
  const userDataName = resolveUserDataName(appName);
  return userDataName ? path.join(appDataPath, userDataName) : null;
}

export function resolveAppVersion(packageMeta: unknown): string | null {
  if (!isRecord(packageMeta)) return null;
  const version = stringOrUndefined(packageMeta['version']);
  if (!version || version === '__APP_VERSION__') return null;
  return version;
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringOrUndefined(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}
