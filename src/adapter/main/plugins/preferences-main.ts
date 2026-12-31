// Electron implementation of @capacitor/preferences
import { app } from 'electron';
import * as fs from 'fs/promises';
import * as fssync from 'fs';
import * as path from 'path';
import { registerPlugin, type AnyRecord } from '../capacitor-plugin-ipc.js';
import { getCapacitorRuntimeConfig } from '../runtime-config.js';

// ── In-memory store + disk persistence ───────────────────────────────────────
//
// Namespaced by appId so multiple Capacitor apps in dev mode don't share
// storage. Lazily initialized on first real method call (not at module load)
// — appId comes from runtime config, which isn't set until electron/main.ts
// calls setCapacitorRuntimeConfig(), after this module has already been imported.

const WEB_PREFIX = 'CapacitorStorage.';
const OLD_PREFIX = '_cap_';

interface Store {
  map: Map<string, string>;
  path: string;
  persistQueue: Promise<void>;
}

let _store: Store | null = null;

function getStore(): Store {
  if (_store) return _store;

  const appId = getCapacitorRuntimeConfig()?.appId ?? app.getName();
  const storeDir = path.join(app.getPath('userData'), 'CapacitorStorage', appId);
  const storePath = path.join(storeDir, 'preferences.json');
  const map = new Map<string, string>();

  fssync.mkdirSync(storeDir, { recursive: true });
  for (const [k, v] of Object.entries(readStoreFile(storePath))) {
    if (typeof v === 'string') map.set(k, v);
  }

  _store = { map, path: storePath, persistQueue: Promise.resolve() };
  return _store;
}

function readStoreFile(file: string): Record<string, unknown> {
  let raw: string;
  try {
    raw = fssync.readFileSync(file, 'utf-8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return {};
    // Any other failure must not look like an empty store — the next set() would wipe the file.
    throw err;
  }
  try {
    const data: unknown = JSON.parse(raw);
    if (data && typeof data === 'object' && !Array.isArray(data)) return data as Record<string, unknown>;
  } catch {
    // Not JSON — handled below, same as JSON that isn't an object.
  }
  // Keep the damaged file for recovery instead of letting the next write replace it.
  const backup = `${file}.corrupt-${Date.now()}`;
  fssync.renameSync(file, backup);
  console.warn(`[Preferences] ${file} is corrupted, moved to ${backup}`);
  return {};
}

function isEnabled(): boolean {
  return getCapacitorRuntimeConfig()?.capacitorPlugins?.preferences !== false;
}

function assertEnabled(): void {
  if (!isEnabled()) {
    throw new Error('Preferences plugin is disabled (capacitorPlugins.preferences: false in electron.config.ts)');
  }
}

function persist(store: Store): Promise<void> {
  const payload = JSON.stringify(Object.fromEntries(store.map));
  const tmpPath = `${store.path}.${process.pid}.${Date.now()}.tmp`;

  // Async writes avoid blocking Electron's main process. The queue preserves
  // write order so older snapshots cannot land after newer Preferences changes.
  const write = store.persistQueue.then(async () => {
    await fs.writeFile(tmpPath, payload, { encoding: 'utf-8', flush: true });
    await fs.rename(tmpPath, store.path);
  });
  store.persistQueue = write.catch(() => undefined);
  return write;
}

// ── Plugin class ────────────────────────────────────────────────────────────

/**
 * Electron implementation of the Capacitor Preferences plugin.
 *
 * Stores data in `userData/CapacitorStorage/{appId}/preferences.json`. An in-memory Map serves as a
 * write-through cache so reads never hit disk.
 *
 * Advantages over the web fallback (localStorage):
 * - Data survives "Clear browsing data" in Chromium.
 * - No 5-10 MB size limit.
 * - Accessible from the main process.
 *
 * Limitations:
 * - The `group` (namespace) option is ignored — all keys share one flat store.
 * - `migrate()` supports the default web fallback namespace only; custom groups are ignored.
 */
class Preferences {
  async get(opts: AnyRecord): Promise<{ value: string | null }> {
    assertEnabled();
    return { value: getStore().map.get(opts['key'] as string) ?? null };
  }

  async set(opts: AnyRecord): Promise<void> {
    assertEnabled();
    const store = getStore();
    const value = opts['value'];
    // Like localStorage on the web: only strings survive a restart, see getStore().
    // oxlint-disable-next-line typescript/no-base-to-string
    store.map.set(opts['key'] as string, (value == null ? value : String(value)) as string);
    await persist(store);
  }

  async remove(opts: AnyRecord): Promise<void> {
    assertEnabled();
    const store = getStore();
    store.map.delete(opts['key'] as string);
    await persist(store);
  }

  async clear(): Promise<void> {
    assertEnabled();
    const store = getStore();
    store.map.clear();
    await persist(store);
  }

  async keys(): Promise<{ keys: string[] }> {
    assertEnabled();
    return { keys: [...getStore().map.keys()] };
  }

  async migrate(opts: AnyRecord): Promise<{ migrated: string[]; existing: string[] }> {
    assertEnabled();
    const store = getStore();
    const migrated: string[] = [];
    const existing: string[] = [];
    const candidates = new Map<string, string>();
    const localStorageEntries = opts['__localStorage'];

    if (localStorageEntries && typeof localStorageEntries === 'object' && !Array.isArray(localStorageEntries)) {
      const entries = Object.entries(localStorageEntries as Record<string, unknown>);

      for (const [rawKey, value] of entries) {
        if (typeof value !== 'string' || !rawKey.startsWith(WEB_PREFIX)) continue;
        const key = rawKey.slice(WEB_PREFIX.length);
        if (key) candidates.set(key, value);
      }

      for (const [rawKey, value] of entries) {
        if (typeof value !== 'string' || !rawKey.startsWith(OLD_PREFIX)) continue;
        const key = rawKey.slice(OLD_PREFIX.length);
        if (key && !candidates.has(key)) candidates.set(key, value);
      }
    }

    for (const [key, value] of candidates) {
      if (store.map.has(key)) {
        existing.push(key);
      } else {
        store.map.set(key, value);
        migrated.push(key);
      }
    }

    if (migrated.length > 0) await persist(store);

    return { migrated, existing };
  }

  async removeOld(): Promise<void> {
    assertEnabled();
  }
}

registerPlugin(
  'Preferences',
  new Preferences() as unknown as AnyRecord,
  ['get', 'set', 'remove', 'clear', 'keys', 'migrate', 'removeOld'],
);
