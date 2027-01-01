# Third-party plugins

How a Capacitor plugin from npm behaves depends on what its author provides:

| The plugin has | Result on Electron |
|---|---|
| Support for this package | `cap-electron sync` registers it. Nothing else to do. |
| Electron code for another Capacitor platform, such as `@capacitor-community/electron` | `sync` doesn't register it. You have to [connect it yourself](#connecting-a-plugin-by-hand). |
| A web version | The web version runs. |
| Only iOS and Android code | Calls reject with `UNIMPLEMENTED`. |

## Installing a supported plugin

Install it in the project root, not in `electron/`:

```bash
npm install my-capacitor-plugin
```

```bash
npx cap-electron sync
```

`sync` lists the plugins it found:

```text
  ✓  @devioarts/capacitor-sqlite  →  CapacitorSqlite
```

If yours is missing, the app still starts and uses the plugin's web version or none. Check that:

- the plugin is listed directly in the root `package.json`. Plugins that are only dependencies of other packages aren't found.
- the plugin's `package.json` contains `capacitor.electron.src`
- that folder contains `dist/plugin-settings.js`

Keep plugins in `dependencies`. Packages in `devDependencies` aren't shipped as files, and a plugin that loads its own files at runtime fails in the packaged app.

## SQLite

### `@devioarts/capacitor-sqlite`

This plugin supports Electron. It uses the SQLite built into Node.js and has no native module to compile.

```bash
npm install @devioarts/capacitor-sqlite
```

```bash
npx cap-electron sync
```

```typescript
import { CapacitorSqlite } from '@devioarts/capacitor-sqlite';

const opened = await CapacitorSqlite.open({
  database: 'myapp',
  migrations: [
    {
      version: 1,
      statements: ['CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL)'],
    },
  ],
});
if (!opened.success) throw new Error(opened.error.message);

await CapacitorSqlite.run({
  database: 'myapp',
  statement: 'INSERT INTO users (name) VALUES (?)',
  values: ['Jana'],
});
```

Skip the manual registration described in the plugin's README: `sync` generates it.

- Databases are in `CapacitorSQLite/` in the [app data folder](configuration.md#app-data-folder). Changing `appName` without `userDataName` makes the app start with an empty database.
- It must be in `dependencies`. It starts a worker from its own files, which are missing in the installed app otherwise.
- Databases aren't encrypted. Keep passwords and tokens in [secure storage](electron-desktop-apis.md#secure-storage).

The [plugin's README](https://github.com/devioarts/capacitor-sqlite) describes its API.

### `@capacitor-community/sqlite`

Version 9.0.0 contains Electron code but no `plugin-settings.js`, so `sync` skips it without a message. We haven't tested connecting it by hand. Don't rely on it without trying the packaged app on every system you support.

## Connecting a plugin by hand

You can register any class that runs in Electron's main process and whose methods take one options object. The plugin must export that class.

```typescript
// electron/capacitor-plugins/user/main.ts
import { registerPlugin, type AnyRecord } from '@devioarts/capacitor-electron/main';
import { MyPlugin } from 'my-plugin/electron';

registerPlugin('MyPlugin', new MyPlugin() as unknown as AnyRecord, ['getData']);
```

```typescript
// electron/capacitor-plugins/user/preload.ts
export const pluginsUser = {
  MyPlugin: {
    methods: ['getData'],
  },
} as const;

export type PluginUserRegistry = typeof pluginsUser;
```

The name must be the one the plugin passes to `registerPlugin()` in its web code. List the same methods in both files. For events and plugins that need `app.whenReady()`, see [Write a plugin inside your app](electron-plugin-guide.md).

A plugin with a compiled native module also has to be built for the Electron version and for each architecture you package.

If you maintain the plugin, [add support to the package](../ELECTRON_PLUGIN_GUIDE.md) instead.

## Before a release

Test plugins in the packaged app, not only with `cap-electron run`. Missing files and native modules show up only there.
