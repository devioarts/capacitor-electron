// Module-level config singleton — main.ts imports electron.config.ts directly
// (bundled at build time, no runtime JSON read) and calls
// setCapacitorRuntimeConfig(config) once before createElectronApp(). Plugin
// shims that need config values read them lazily via getCapacitorRuntimeConfig()
// at call time (never at module-import time — ES import statements always run
// before the importing module's own body, so a shim reading config at its own
// top level would see it as unset regardless of where main.ts calls the setter).
import type { ElectronConfig } from '@devioarts/electron';

let _config: ElectronConfig | null = null;

/** Call once from electron/main.ts, before createElectronApp(). */
export function setCapacitorRuntimeConfig(config: ElectronConfig): void {
  _config = config;
}

/** Returns null before setCapacitorRuntimeConfig() has run — only call from IPC handlers / method bodies, never at module top level. */
export function getCapacitorRuntimeConfig(): ElectronConfig | null {
  return _config;
}
