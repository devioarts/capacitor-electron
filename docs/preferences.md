# Preferences

Built-in Electron implementation of `@capacitor/preferences`. No extra configuration required — install the Capacitor plugin and it works on Electron out of the box.

Data is stored in `{userData}/CapacitorStorage/{appId}/preferences.json`. An in-memory Map serves as a write-through cache so reads never hit disk.

Official reference: [Capacitor Preferences API](https://capacitorjs.com/docs/apis/preferences).

If you prefer the plugin's web fallback, disable the native bridge:

```typescript
// electron.config.ts
capacitorPlugins: {
  preferences: false,
},
```

With that setting, `@capacitor/preferences` uses `localStorage` in the renderer.

---

## Setup

```bash
npm install @capacitor/preferences
npx cap-electron sync
```

---

## Basic usage

```typescript
import { Preferences } from '@capacitor/preferences';

// Write
await Preferences.set({ key: 'theme', value: 'dark' });

// Read
const { value } = await Preferences.get({ key: 'theme' });
console.log(value); // 'dark'

// Delete
await Preferences.remove({ key: 'theme' });
```

---

## API reference

### `set(options)`

```typescript
await Preferences.set({ key: string, value: string });
```

Stores a string value; other types are converted to a string. The store is persisted to disk after each write.

### `get(options)`

```typescript
const { value } = await Preferences.get({ key: string });
```

Returns `{ value: string }` or `{ value: null }` when the key does not exist.

### `remove(options)`

```typescript
await Preferences.remove({ key: string });
```

Deletes the key. A no-op when the key does not exist.

### `clear()`

```typescript
await Preferences.clear();
```

Removes all stored keys.

### `keys()`

```typescript
const { keys } = await Preferences.keys();
```

Returns all stored key names.

### `migrate()`

```typescript
const { migrated, existing } = await Preferences.migrate();
// migrated: ['theme'], existing: ['token']
```

Migrates Preferences data from renderer `localStorage` into the native Electron file store.

The migration is non-destructive: `localStorage` is not cleared, and native file-store values are never overwritten. Keys that are copied are returned in `migrated`; keys that already exist in the file store are returned in `existing`.

Recognized `localStorage` keys:

| Source key | Stored key |
|------------|------------|
| `CapacitorStorage.theme` | `theme` |
| `_cap_theme` | `theme` |

If both `CapacitorStorage.theme` and `_cap_theme` exist, the `CapacitorStorage.*` value is preferred.

### `removeOld()`

```typescript
await Preferences.removeOld();
```

No-op.

---

## Storage location

| Platform | Path |
|----------|------|
| Windows  | `%APPDATA%\{appFolder}\CapacitorStorage\{appId}\preferences.json` |
| macOS    | `~/Library/Application Support/{appFolder}/CapacitorStorage/{appId}/preferences.json` |
| Linux    | `~/.config/{appFolder}/CapacitorStorage/{appId}/preferences.json` |

`{appFolder}` is described in [App data folder](configuration.md#app-data-folder). Changing `appName` without `userDataName`, or changing `appId`, later makes the app start with empty Preferences. The file is created automatically on the first write.

If the file is corrupted, it is moved to `preferences.json.corrupt-{timestamp}` next to the original and the store starts empty. If it exists but cannot be read (for example because of permissions), Preferences calls reject and nothing is overwritten.

All Preferences methods are supported on macOS, Windows, and Linux. See [platform-support.md](platform-support.md).

---

## Why not `localStorage`?

The web fallback for `@capacitor/preferences` uses `localStorage`. On Electron this works, but has drawbacks:

| | `localStorage` | This implementation |
|---|---|---|
| Cleared by "Clear browsing data" | Yes | No |
| Size limit | ~5–10 MB | No limit (filesystem) |
| Accessible from main process | No | Yes (plain JSON) |
| `clearAll` side-effects | May clear Chromium internals | Isolated file |

---

## Limitations

| Feature | Status | Reason |
|---------|--------|--------|
| `group` (namespace) | Ignored | All keys share one flat key space. `migrate()` recognizes the default `'CapacitorStorage'` web namespace only |
| `removeOld()` | No-op | Migrating from `localStorage` is non-destructive on Electron |
| Concurrent access from multiple processes | Not safe | Writes are queued within one process, not across processes. `app.singleInstance` (on by default) prevents this |
