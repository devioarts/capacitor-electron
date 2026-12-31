// Capacitor Electron adapter — building blocks for the generated electron/main.ts
// template. Unlike pre-1.0, there is no single createCapacitorElectronApp()
// wrapper: electron/main.ts calls @devioarts/electron's own createElectronApp()
// directly (same shape as a plain @devioarts/electron project) and composes
// these Capacitor-specific pieces alongside it — see the template's own
// comments for the exact call order.

import { app } from 'electron';
import { existsSync, watchFile } from 'node:fs';
import { join } from 'node:path';
import { getMainWindow } from './capacitor-plugin-ipc.js';

// Registers each Capacitor plugin's IPC handlers as a side effect of import —
// capacitor-plugin-ipc's registerPlugin() only needs `ipcMain` to exist, not
// app.whenReady() or runtime config, so import-time registration is safe
// regardless of when electron/main.ts calls setCapacitorRuntimeConfig().
import './plugins/config-main.js';
import './plugins/app-main.js';
import './plugins/local-notifications-main.js';
import './plugins/action-sheet-main.js';
import './plugins/dialog-main.js';
import './plugins/browser-main.js';
import './plugins/in-app-browser-main.js';
import './plugins/filesystem-main.js';
import './plugins/preferences-main.js';
import './plugins/toast-main.js';
import './plugins/clipboard-main.js';
import './plugins/device-main.js';
import './plugins/network-main.js';
import './plugins/file-viewer-main.js';
import './plugins/file-transfer-main.js';
import './plugins/privacy-screen-main.js';

// Only cap-electron run/open creates this signal next to the development bundle.
if (!app.isPackaged) {
  const signal = join(app.getAppPath(), '.dev-reload');
  if (existsSync(signal)) {
    watchFile(signal, { interval: 100, persistent: false }, (current, previous) => {
      if (current.size && current.mtimeMs !== previous.mtimeMs) getMainWindow()?.webContents.reload();
    });
  }
}

export { bootstrapAppIdentity } from './app-identity.js';
export { setCapacitorRuntimeConfig, getCapacitorRuntimeConfig } from './runtime-config.js';
export * from './capacitor-plugin-ipc.js';
export * from './capacitor-protocol.js';
export type * from './types.js';
