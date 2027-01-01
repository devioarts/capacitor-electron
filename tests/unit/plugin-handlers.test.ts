// Calls plugins through their registered IPC handlers, with real files and a real local server.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { pathToFileURL } from 'url';
import { createServer } from 'http';
import type { AddressInfo } from 'net';
import * as ElectronMock from '../__mocks__/electron.js';
import { setIpcSenderCheck } from '@devioarts/electron/main';
import { setCapacitorRuntimeConfig } from '../../src/adapter/main/runtime-config.js';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cap-electron-plugins-'));
const mockApp = ElectronMock.app as unknown as Record<string, unknown>;
const listeners = new Map<string, (event: Record<string, unknown>) => void>();

beforeAll(async () => {
  vi.spyOn(ElectronMock.app, 'getPath').mockReturnValue(root);
  vi.spyOn(ElectronMock.ipcMain, 'on').mockImplementation(((channel: string, fn: never) => { listeners.set(channel, fn); }) as never);
  mockApp['getAppPath'] = () => path.join(root, 'app.asar');
  await import('../../src/adapter/main/plugins/action-sheet-main.js');
  await import('../../src/adapter/main/plugins/config-main.js');
  await import('../../src/adapter/main/plugins/device-main.js');
  await import('../../src/adapter/main/plugins/file-transfer-main.js');
  await import('../../src/adapter/main/plugins/file-viewer-main.js');
  await import('../../src/adapter/main/plugins/preferences-main.js');
});
afterAll(() => {
  vi.restoreAllMocks();
  fs.rmSync(root, { recursive: true, force: true });
});

async function call(channel: string, opts: unknown = {}): Promise<Record<string, unknown>> {
  const handler = ElectronMock.ipcMain.__handlers.get(channel)!;
  return await handler({ senderFrame: { url: '' } }, opts) as Record<string, unknown>;
}

describe('ActionSheet', () => {
  const options = [{ title: 'Delete', style: 'DESTRUCTIVE' }, { title: 'Keep' }];
  // Electron answers a dismissed dialog with cancelId, or with 0 when it isn't set.
  beforeEach(() => {
    vi.spyOn(ElectronMock.dialog, 'showMessageBox').mockImplementation((async (opts: { cancelId?: number }) =>
      ({ response: opts.cancelId ?? 0 })) as never);
  });

  it('a dismissed sheet does not report the first option', async () => {
    expect(await call('ActionSheet-showActions', { options })).toEqual({ index: -1, canceled: true });
  });

  it('returns the CANCEL option when there is one', async () => {
    expect(await call('ActionSheet-showActions', { options: [...options, { title: 'Cancel', style: 'CANCEL' }] }))
      .toEqual({ index: 2, canceled: false });
  });
});

describe('FileTransfer.downloadFile', () => {
  async function download(finish: boolean, dest: string): Promise<Record<string, unknown>> {
    const server = createServer((_req, res) => {
      res.writeHead(200, { 'content-length': '8' }).write('part');
      setTimeout(() => (finish ? res.end('done') : res.destroy()), 20);
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    try {
      return await call('FileTransfer-downloadFile', { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, path: dest });
    } finally {
      server.close();
    }
  }

  it('keeps the existing file when the connection drops, and replaces it when it does not', async () => {
    const dir = path.join(root, 'downloads');
    const dest = path.join(dir, 'file.txt');
    fs.mkdirSync(dir);
    fs.writeFileSync(dest, 'previous');

    expect((await download(false, dest))['__capacitorElectronPluginError']).toBe(true);
    expect(fs.readFileSync(dest, 'utf-8')).toBe('previous');
    expect(fs.readdirSync(dir)).toEqual(['file.txt']);

    expect(await download(true, dest)).toEqual({ path: dest });
    expect(fs.readFileSync(dest, 'utf-8')).toBe('partdone');
    expect(fs.readdirSync(dir)).toEqual(['file.txt']);
  });

  it('reaches files outside the mapped directories only with allowAnyPath', async () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'cap-electron-outside-'));
    const file = path.join(outside, 'file.txt');
    const requests: string[] = [];
    const server = createServer((req, res) => {
      requests.push(req.method!);
      req.resume().on('end', () => res.end('new'));
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
    fs.writeFileSync(file, 'previous');
    try {
      for (const target of [file, pathToFileURL(file).href, path.join(root, '..', path.basename(outside), 'file.txt')]) {
        for (const method of ['downloadFile', 'uploadFile']) {
          const result = await call(`FileTransfer-${method}`, { url, path: target });
          expect(JSON.stringify(result)).toContain('allowAnyPath');
        }
      }
      expect(requests).toEqual([]);
      expect(fs.readFileSync(file, 'utf-8')).toBe('previous');

      const inside = path.join(root, 'upload.txt');
      fs.writeFileSync(inside, 'data');
      expect(await call('FileTransfer-uploadFile', { url, path: pathToFileURL(inside).href })).toMatchObject({ bytesSent: 4 });

      setCapacitorRuntimeConfig({ capacitorPlugins: { filesystem: { allowAnyPath: true } } });
      expect(await call('FileTransfer-uploadFile', { url, path: file })).toMatchObject({ bytesSent: 8 });
      expect(await call('FileTransfer-downloadFile', { url, path: file })).toEqual({ path: file });
      expect(fs.readFileSync(file, 'utf-8')).toBe('new');
    } finally {
      setCapacitorRuntimeConfig({});
      server.close();
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
});

it('Preferences stores a number as a string, so it survives a restart', async () => {
  await call('Preferences-set', { key: 'count', value: 5 });
  expect(await call('Preferences-get', { key: 'count' })).toEqual({ value: '5' });
  const file = path.join(root, 'CapacitorStorage', 'TestApp', 'preferences.json');
  expect(JSON.parse(fs.readFileSync(file, 'utf-8'))).toEqual({ count: '5' });
});

it('Device.getId keeps the stored id when it cannot be read', async () => {
  const { identifier } = await call('Device-getId');
  const file = path.join(root, 'CapacitorStorage', 'device-id');
  fs.renameSync(file, `${file}.saved`);
  fs.mkdirSync(file); // reading a directory fails with EISDIR
  expect((await call('Device-getId'))['__capacitorElectronPluginError']).toBe(true);
  fs.rmdirSync(file);
  fs.renameSync(`${file}.saved`, file);
  expect(await call('Device-getId')).toEqual({ identifier });
});

it('FileViewer opens local files only from the allowed folders, also through a file: URL', async () => {
  const { setCapacitorRuntimeConfig } = await import('../../src/adapter/main/runtime-config.js');
  const openPath = vi.spyOn(ElectronMock.shell, 'openPath').mockResolvedValue('');
  const openExternal = vi.spyOn(ElectronMock.shell, 'openExternal').mockResolvedValue(undefined);
  const allowed = path.join(root, 'reports');
  const inside = path.join(allowed, 'a b.pdf');
  const outside = path.join(root, 'secret.txt');
  fs.mkdirSync(allowed);
  for (const file of [inside, outside]) fs.writeFileSync(file, 'x');
  const attempts = (file: string): Array<[string, Record<string, string>]> => [
    ['openDocumentFromLocalPath', { path: file }],
    ['previewMediaContentFromLocalPath', { path: pathToFileURL(file).href }],
    ['openDocumentFromUrl', { url: pathToFileURL(file).href }],
  ];
  const failed = async ([method, opts]: [string, Record<string, string>]) =>
    (await call(`FileViewer-${method}`, opts))?.['__capacitorElectronPluginError'] === true;
  try {
    for (const attempt of attempts(inside)) expect(await failed(attempt), 'nothing allowed by default').toBe(true);
    setCapacitorRuntimeConfig({ plugins: { fileViewer: { allowedDirectories: [allowed] } } });
    for (const attempt of [...attempts(outside), ...attempts(`${allowed}/../secret.txt`)]) expect(await failed(attempt)).toBe(true);
    expect(openPath).not.toHaveBeenCalled();
    for (const attempt of attempts(inside)) expect(await failed(attempt)).toBe(false);
    expect(openPath.mock.calls).toEqual([[inside], [inside], [inside]]);
    expect(openExternal).not.toHaveBeenCalled();
  } finally {
    setCapacitorRuntimeConfig({});
    openPath.mockRestore();
    openExternal.mockRestore();
  }
});

it('FileViewer opens a copy of a resource packaged in app.asar', async () => {
  const source = path.join(root, 'app.asar', 'dist', 'docs', 'manual.pdf');
  fs.mkdirSync(path.dirname(source), { recursive: true });
  fs.writeFileSync(source, 'pdf');
  mockApp['isPackaged'] = true;
  const openPath = vi.spyOn(ElectronMock.shell, 'openPath');
  try {
    expect(await call('FileViewer-openDocumentFromResources', { path: 'docs/manual.pdf' })).toBeUndefined();
    const opened = openPath.mock.calls[0][0];
    expect(opened).not.toContain('app.asar');
    expect(path.basename(opened)).toBe('manual.pdf');
    expect(fs.readFileSync(opened, 'utf-8')).toBe('pdf');
  } finally {
    mockApp['isPackaged'] = false;
  }
});

it('answers the synchronous preload calls of an untrusted page', () => {
  setIpcSenderCheck(() => false);
  try {
    for (const channel of ['CapElectron-getBuiltinCapacitorConfig', 'CapElectron-getCapacitorFileSrcConfig']) {
      const event: Record<string, unknown> = { senderFrame: { url: 'https://evil.test/' } };
      listeners.get(channel)!(event);
      expect(event['returnValue']).toBe(false);
    }
  } finally {
    setIpcSenderCheck(() => true);
  }
});

describe('registerPlugin errors', () => {
  it("keeps the error's own string code and uses UNKNOWN otherwise", async () => {
    const { registerPlugin } = await import('../../src/adapter/main/capacitor-plugin-ipc.js');
    const fail = (error: unknown) => () => { throw error; };
    registerPlugin('CodeTest', {
      own: fail(Object.assign(new Error('gone'), { code: 'NOT_FOUND' })),
      numeric: fail(Object.assign(new Error('odd'), { code: 5 })),
      empty: fail(null),
    }, ['own', 'numeric', 'empty']);

    expect(await call('CodeTest-own')).toMatchObject({ error: { code: 'NOT_FOUND', message: 'gone', method: 'own' } });
    expect(await call('CodeTest-numeric')).toMatchObject({ error: { code: 'UNKNOWN', message: 'odd' } });
    expect(await call('CodeTest-empty')).toMatchObject({ error: { code: 'UNKNOWN', message: 'null' } });
  });
});
