// Capacitor plugin IPC wiring — the Capacitor-flavored counterpart to
// @devioarts/electron's own registerPlugin().
//
// Why this isn't just @devioarts/electron's registerPlugin(): that one calls
// plugin methods with positional arguments and wraps every result in an
// IpcResult<T> = {ok,data}|{ok:false,error} envelope. Capacitor plugins call
// with a single options object and expect the raw resolved value back,
// rejecting only when the result carries a __capacitorElectronPluginError
// marker — a different, non-interchangeable contract. So this module keeps
// the original registerPlugin()/emitPluginEvent() implementation, but reuses
// @devioarts/electron's trust-boundary state (isIpcSenderTrusted) instead of
// maintaining a second, independent sender-check — createCapacitorElectronApp()
// never calls setIpcSenderCheck() itself, so both families of IPC channel
// share exactly the same trusted-origin decision.
import { ipcMain, BrowserWindow } from 'electron';
import { isIpcSenderTrusted } from '@devioarts/electron/main';

export type AnyRecord = Record<string, unknown>;
export type EventHooks = Record<string, { onAdd?: () => void; onRemove?: () => void }>;
const PLUGIN_FAILURE_MARKER = '__capacitorElectronPluginError';

function isPlainObject(v: unknown): v is AnyRecord {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function pluginFailure(method: string, code: string, message: string): AnyRecord {
  return {
    success: false,
    [PLUGIN_FAILURE_MARKER]: true,
    error: { code, message, platform: 'electron', method, details: {} },
  };
}

/**
 * Broadcast an event from a plugin to all renderer windows.
 * Safe to call before any window exists.
 */
export function emitPluginEvent(pluginClass: string, eventType: string, data?: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send(`event-${pluginClass}-${eventType}`, data);
    }
  }
}

/**
 * Register a Capacitor plugin's IPC handlers in the main process.
 *
 * For each method in `methods`, registers an `ipcMain.handle` handler on the
 * channel `{pluginClass}-{method}`. The options argument must be a plain JSON
 * object; errors thrown by the implementation are caught and returned as a
 * structured failure object marked with `__capacitorElectronPluginError`, with
 * the error's own string `code` if it has one. electron-init.js converts only
 * those marked failures back into rejected Promises in the page, so normal plugin data like `{ success: false }` is delivered
 * unchanged.
 */
export function registerPlugin(
  pluginClass: string,
  instance: AnyRecord,
  methods: readonly string[],
  events?: EventHooks,
): void {
  for (const method of methods) {
    ipcMain.handle(`${pluginClass}-${method}`, async (event, opts: unknown) => {
      if (!isIpcSenderTrusted(event)) {
        return pluginFailure(method, 'FORBIDDEN', 'IPC sender not trusted');
      }
      if (!isPlainObject(opts) && opts !== undefined) {
        return pluginFailure(method, 'INVALID_PARAMS', 'Options must be a plain object');
      }
      try {
        return await (instance[method] as (opts: AnyRecord) => Promise<unknown>)(
          opts ?? {},
        );
      } catch (err) {
        const code = (err as { code?: unknown } | null | undefined)?.code;
        return pluginFailure(
          method,
          typeof code === 'string' && code ? code : 'UNKNOWN',
          err instanceof Error ? err.message : String(err),
        );
      }
    });
  }

  if (!events || Object.keys(events).length === 0) return;

  const listenerCounts = new Map<string, Map<number, number>>();
  const webContentsById = new Map<number, Electron.WebContents>();

  const totalListeners = (type: string): number => {
    let total = 0;
    for (const count of listenerCounts.get(type)?.values() ?? []) total += count;
    return total;
  };

  const cleanupWebContents = (wcId: number): void => {
    for (const [type, perWindow] of listenerCounts) {
      const before = totalListeners(type);
      if (!perWindow.delete(wcId)) continue;
      if (perWindow.size === 0) listenerCounts.delete(type);
      if (before > 0 && totalListeners(type) === 0) events[type]?.onRemove?.();
    }
    webContentsById.delete(wcId);
  };

  const trackWebContents = (wc: Electron.WebContents): void => {
    if (webContentsById.has(wc.id)) return;
    webContentsById.set(wc.id, wc);
    wc.once('destroyed', () => cleanupWebContents(wc.id));
  };

  ipcMain.on(`event-add-${pluginClass}`, (event, type: string) => {
    if (!isIpcSenderTrusted(event)) return;
    if (!events[type]) return;
    const wc = event.sender;
    const before = totalListeners(type);
    let perWindow = listenerCounts.get(type);
    if (!perWindow) {
      perWindow = new Map<number, number>();
      listenerCounts.set(type, perWindow);
    }
    trackWebContents(wc);
    perWindow.set(wc.id, (perWindow.get(wc.id) ?? 0) + 1);
    if (before === 0) events[type]?.onAdd?.();
  });
  for (const [type, hooks] of Object.entries(events)) {
    ipcMain.on(`event-remove-${pluginClass}-${type}`, (event) => {
      if (!isIpcSenderTrusted(event)) return;
      const perWindow = listenerCounts.get(type);
      if (!perWindow) return;

      const before = totalListeners(type);
      const wcId = event.sender.id;
      const next = (perWindow.get(wcId) ?? 0) - 1;
      if (next > 0) perWindow.set(wcId, next);
      else perWindow.delete(wcId);

      if (perWindow.size === 0) listenerCounts.delete(type);
      if (before > 0 && totalListeners(type) === 0) hooks.onRemove?.();
    });
  }
}

export { getMainWindow, onMainWindowChanged, setMainWindow } from '@devioarts/electron/main';
