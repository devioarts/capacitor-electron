// Capacitor's `convertFileSrc()` file-route mapping, layered on top of
// @devioarts/electron's generic app-protocol serving via the
// `resolveAppProtocolFile` extension point (see createCapacitorElectronApp()).
// This is entirely Capacitor's own concern — @devioarts/electron's own
// setupAppProtocol() knows nothing about it and never needs to.
import { app } from 'electron';
import * as path from 'path';
import { pathToFileURL } from 'url';
import type { AppProtocolFileResolver, ResolvedAppProtocolConfig } from '@devioarts/electron/main';
import type { ElectronAppProtocolConfig } from '@devioarts/electron';
import './types.js'; // declaration merging: adds capacitorFileAccess to ElectronAppProtocolConfig

export interface CapacitorFileProtocolRoot {
  name: string;
  fileSystemPath: string;
}

export interface CapacitorFileSrcRootMapping {
  name: string;
  fileUrlPrefix: string;
  urlPrefix: string;
}

export type ResolvedCapacitorFileAccess = 'passive' | 'all' | { extensions: string[] };

const CAPACITOR_FILE_PREFIX = '/_capacitor_file_/';

const PASSIVE_CAPACITOR_FILE_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.ico', '.avif', '.bmp',
  '.mp4', '.webm', '.mp3', '.wav', '.ogg',
  '.woff', '.woff2', '.ttf', '.otf', '.eot',
]);

function normalizeExtension(value: string): string {
  const ext = String(value).trim().toLowerCase();
  const normalized = ext.startsWith('.') ? ext : `.${ext}`;
  if (!/^\.[a-z0-9][a-z0-9+.-]*$/.test(normalized)) {
    throw new Error(`Invalid app protocol file extension: ${value}`);
  }
  return normalized;
}

export function resolveCapacitorFileAccess(
  access: ElectronAppProtocolConfig['capacitorFileAccess'],
): ResolvedCapacitorFileAccess {
  if (access === undefined || access === 'passive') return 'passive';
  if (access === 'all') return 'all';
  if (access && typeof access === 'object' && Array.isArray(access.extensions)) {
    return { extensions: access.extensions.map(normalizeExtension) };
  }
  throw new Error(`Invalid app protocol capacitorFileAccess: ${JSON.stringify(access)}`);
}

export function isPassiveCapacitorFilePath(filePath: string): boolean {
  return PASSIVE_CAPACITOR_FILE_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

export function isAllowedCapacitorFilePath(
  filePath: string,
  access: ResolvedCapacitorFileAccess,
): boolean {
  if (access === 'all') return true;
  if (access === 'passive') return isPassiveCapacitorFilePath(filePath);
  return access.extensions.includes(path.extname(filePath).toLowerCase());
}

export function isCapacitorFileProtocolUrl(
  rawUrl: string,
  config: ResolvedAppProtocolConfig,
): boolean {
  try {
    const url = new URL(rawUrl);
    return (
      url.protocol === `${config.scheme}:` &&
      url.hostname === config.hostname &&
      url.pathname.startsWith(CAPACITOR_FILE_PREFIX)
    );
  } catch {
    return false;
  }
}

function appProtocolUrl(config: ResolvedAppProtocolConfig, appPath = '/index.html'): string {
  const pathname = appPath.startsWith('/') ? appPath : `/${appPath}`;
  return `${config.scheme}://${config.hostname}${pathname}`;
}

function withTrailingSep(filePath: string): string {
  return filePath.endsWith(path.sep) ? filePath : `${filePath}${path.sep}`;
}

function fileUrlPrefix(filePath: string): string {
  return pathToFileURL(withTrailingSep(path.resolve(filePath))).href;
}

export function createCapacitorFileProtocolRoots(): CapacitorFileProtocolRoot[] {
  return [
    { name: 'data', fileSystemPath: app.getPath('userData') },
    { name: 'documents', fileSystemPath: app.getPath('documents') },
    { name: 'cache', fileSystemPath: app.getPath('temp') },
    { name: 'external', fileSystemPath: app.getPath('downloads') },
  ];
}

/** Sent to the renderer (via _CapElectron) so Capacitor.convertFileSrc() can map fs paths to protocol URLs. */
export function createCapacitorFileSrcMappings(
  config: ResolvedAppProtocolConfig,
  roots: CapacitorFileProtocolRoot[],
): CapacitorFileSrcRootMapping[] {
  return roots
    .map((root) => ({
      name: root.name,
      fileUrlPrefix: fileUrlPrefix(root.fileSystemPath),
      urlPrefix: appProtocolUrl(config, `${CAPACITOR_FILE_PREFIX}${root.name}/`),
    }))
    .sort((a, b) => b.fileUrlPrefix.length - a.fileUrlPrefix.length);
}

export function resolveCapacitorFileProtocolPath(
  roots: CapacitorFileProtocolRoot[],
  requestUrl: string,
  config: ResolvedAppProtocolConfig,
): string | null {
  let url: URL;
  try {
    url = new URL(requestUrl);
  } catch {
    return null;
  }
  if (url.protocol !== `${config.scheme}:` || url.hostname !== config.hostname) return null;

  let pathname: string;
  try {
    pathname = decodeURIComponent(url.pathname).replace(/\\/g, '/');
  } catch {
    return null;
  }
  if (!pathname.startsWith(CAPACITOR_FILE_PREFIX)) return null;

  const rest = pathname.slice(CAPACITOR_FILE_PREFIX.length);
  const slash = rest.indexOf('/');
  const rootName = slash >= 0 ? rest.slice(0, slash) : rest;
  const relativePath = slash >= 0 ? rest.slice(slash + 1) : '';
  const root = roots.find((entry) => entry.name === rootName);
  if (!root) return null;

  const base = path.resolve(root.fileSystemPath);
  const filePath = path.resolve(base, relativePath || '.');
  if (filePath !== base && !filePath.startsWith(base + path.sep)) return null;
  return filePath;
}

/**
 * Builds the `resolveAppProtocolFile` callback passed into createElectronApp()
 * from electron/main.ts — plugs Capacitor's file-route mapping into
 * @devioarts/electron's generic app-protocol serving. Only ever consulted
 * under `loadMode: 'protocol'`, and only once app.whenReady() has resolved —
 * createCapacitorFileProtocolRoots() is computed lazily inside the closure
 * (not eagerly by the caller) so it always runs after createElectronApp() has
 * set the app identity via app.setName(), which app.getPath('userData') depends on.
 */
export function createCapacitorProtocolFileResolver(
  access: ResolvedCapacitorFileAccess,
): AppProtocolFileResolver {
  return (requestUrl, config) => {
    if (!isCapacitorFileProtocolUrl(requestUrl, config)) return null;
    const filePath = resolveCapacitorFileProtocolPath(
      createCapacitorFileProtocolRoots(),
      requestUrl,
      config,
    );
    if (!filePath) return null;
    return isAllowedCapacitorFilePath(filePath, access) ? filePath : null;
  };
}
