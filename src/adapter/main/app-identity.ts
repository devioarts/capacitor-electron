// Sets a stable userData folder name and the app version before app.whenReady()
// — Capacitor-electron-only concern (@devioarts/electron's own config has no
// equivalent "userData name" derivation, so this can't move upstream).
import { app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';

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
 * Sets `app.setPath('userData', ...)` from `config.appName` and
 * `app.setVersion(...)` from `electron/package.json`'s `version`, both before
 * `app.whenReady()`. Must run before any other Electron API call that depends
 * on app identity (window creation, secure-storage key hashing, single-instance
 * lock naming). Call once, synchronously, at the very top of electron/main.ts —
 * before createElectronApp(), which also reads config.appName but doesn't
 * touch userData path or app version itself.
 */
export function bootstrapAppIdentity(config: { appName?: string }): void {
  const userDataPath = resolveUserDataPath(app.getPath('appData'), config.appName);
  if (userDataPath && !app.commandLine.hasSwitch('user-data-dir')) {
    app.setPath('userData', userDataPath);
  }

  const packageMeta = readJson(resolveElectronPackageJsonPath());
  const appVersion = resolveAppVersion(packageMeta);
  // app.setVersion() is a real, documented Electron API missing from @types/electron.
  if (appVersion) (app as unknown as { setVersion(v: string): void }).setVersion(appVersion);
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

function toSafeUserDataName(...candidates: Array<string | undefined>): string | null {
  for (const candidate of candidates) {
    if (!candidate || candidate === '__APP_NAME__') continue;
    const safe = candidate
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/[-._]{2,}/g, '-')
      .replace(/^[._-]+|[._-]+$/g, '')
      .slice(0, 214);

    if (safe) return safe;
  }

  return null;
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringOrUndefined(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}
