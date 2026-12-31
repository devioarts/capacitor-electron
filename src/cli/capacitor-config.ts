// Reads the project's Capacitor config: CAPACITOR_CONFIG when the Capacitor CLI
// runs us as a hook, otherwise through @capacitor/cli's own loader (ts/js/json).
import { createRequire } from 'module';

const depRequire = createRequire(import.meta.url);

export async function readCapacitorConfig(capacitorRoot: string): Promise<Record<string, unknown> | null> {
  if (process.env['CAPACITOR_CONFIG']) {
    try { return JSON.parse(process.env['CAPACITOR_CONFIG']) as Record<string, unknown>; } catch { /* fall through */ }
  }

  try {
    const { loadConfig } = depRequire('@capacitor/cli/dist/config.js') as {
      loadConfig: () => Promise<{ app?: { extConfig?: Record<string, unknown> } }>;
    };
    const originalCwd = process.cwd();
    try {
      process.chdir(capacitorRoot);
      const loaded = await loadConfig();
      return loaded.app?.extConfig ?? null;
    } finally {
      process.chdir(originalCwd);
    }
  } catch (err) {
    console.warn(`[cap-electron] Failed to load capacitor config with @capacitor/cli: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}
