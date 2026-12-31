// Electron implementation of @capacitor/file-viewer
import { app, shell } from 'electron';
import * as fs from 'fs';
import * as fsp from 'fs/promises';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { resolveViewerPath } from '@devioarts/electron/main';
import { registerPlugin, type AnyRecord } from '../capacitor-plugin-ipc.js';
import { getCapacitorRuntimeConfig } from '../runtime-config.js';

function pathFromMaybeFileUrl(value: string): string {
  if (value.startsWith('file://')) return fileURLToPath(value);
  return value;
}

function resourcePath(rel: string): string {
  const clean = rel.replace(/^[/\\]+/, '');
  const base = app.isPackaged
    ? path.resolve(app.getAppPath(), getCapacitorRuntimeConfig()?.app?.distDir ?? 'dist')
    : path.join(__dirname, '..', 'app');
  const resolved = path.resolve(base, clean);
  if (resolved !== base && !resolved.startsWith(base + path.sep)) {
    throw new Error(`Resource path escapes the app resources directory: ${rel}`);
  }
  return resolved;
}

// For paths from the page: only files in plugins.fileViewer.allowedDirectories.
async function openAllowedPath(rawPath: string): Promise<void> {
  if (!rawPath) throw new Error('File path is required');
  await openLocalPath(resolveViewerPath(pathFromMaybeFileUrl(rawPath), getCapacitorRuntimeConfig() ?? {}));
}

async function openLocalPath(abs: string): Promise<void> {
  if (!fs.existsSync(abs)) throw new Error(`File does not exist: ${abs}`);
  const err = await shell.openPath(abs);
  if (err) throw new Error(err);
}

async function openUrl(rawUrl: string): Promise<void> {
  if (!rawUrl) throw new Error('URL is required');
  let url: URL;
  try { url = new URL(rawUrl); } catch { throw new Error(`Malformed URL: ${rawUrl}`); }
  if (url.protocol === 'file:') return openAllowedPath(url.href);
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error(`Unsupported URL scheme for FileViewer: ${url.protocol}`);
  }
  await shell.openExternal(url.href);
}

/**
 * Capacitor FileViewer is "native only" upstream. On Electron, the native OS
 * file association is exactly the right desktop analogue: documents open in the
 * user's preferred PDF/image/text/etc. application.
 */
class FileViewer {
  async openDocumentFromLocalPath(opts: AnyRecord): Promise<void> {
    await openAllowedPath(opts['path'] as string);
  }

  async openDocumentFromResources(opts: AnyRecord): Promise<void> {
    const file = resourcePath(opts['path'] as string);
    if (!app.isPackaged) return openLocalPath(file);
    // Other programs can't read inside app.asar, so they get a copy.
    const dir = await fsp.mkdtemp(path.join(app.getPath('temp'), 'cap-electron-'));
    const copy = path.join(dir, path.basename(file));
    await fsp.writeFile(copy, await fsp.readFile(file));
    await openLocalPath(copy);
  }

  async openDocumentFromUrl(opts: AnyRecord): Promise<void> {
    await openUrl(opts['url'] as string);
  }

  async previewMediaContentFromLocalPath(opts: AnyRecord): Promise<void> {
    await this.openDocumentFromLocalPath(opts);
  }

  async previewMediaContentFromResources(opts: AnyRecord): Promise<void> {
    await this.openDocumentFromResources(opts);
  }

  async previewMediaContentFromUrl(opts: AnyRecord): Promise<void> {
    await this.openDocumentFromUrl(opts);
  }
}

registerPlugin('FileViewer', new FileViewer() as unknown as AnyRecord, [
  'openDocumentFromLocalPath',
  'openDocumentFromResources',
  'openDocumentFromUrl',
  'previewMediaContentFromLocalPath',
  'previewMediaContentFromResources',
  'previewMediaContentFromUrl',
]);
