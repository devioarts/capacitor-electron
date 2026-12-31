// Third-party Capacitor plugin auto-discovery contract. window.Electron.*
// bridge typings and electron.config.ts's ElectronConfig come from
// @devioarts/electron itself — see its own ambient `declare global`/exports.
// Capacitor-only extensions to that ElectronConfig (declaration merging) live
// in ../adapter/main/types.ts, picked up automatically once electron/main.ts
// imports anything from @devioarts/capacitor-electron/main.
export * from '../adapter/main/types.js';
export * from './plugin-settings.js';
