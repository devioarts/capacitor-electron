# Architecture

This document describes how `@devioarts/capacitor-electron` is structured — what each part does, how they connect, and why key decisions were made this way.

---

## Overview

The package is a **Capacitor community platform** — it plugs into Capacitor's multi-platform model and adds Electron as a supported target. As of 1.0.0 it is a **thin Capacitor adapter over [`@devioarts/electron`](https://github.com/devioarts/electron)**, a standalone Electron toolkit package with no Capacitor dependency: `@devioarts/electron` owns every generic Electron desktop capability (tray, menu, shortcuts, CSP, deep-links, custom protocol serving, updater, window-state, secure-storage, power-monitor, downloads, print, managed windows, and more) via `createElectronApp()`/`createElectronBridge()`, **and its own configuration** (`electron.config.ts`, `electron-builder.config.ts`, `dae build`/`dae sync`); this package adds only the Capacitor-specific layer on top: the 16 `@capacitor/*` plugin shims, the `window._CapElectron`/`window.CapacitorCustomPlatform` bridge Capacitor's own runtime expects, `capacitor.config.ts` → `electron/capacitor.config.json` translation (identity fields only), and third-party Capacitor-plugin auto-discovery.

`electron/main.ts` and `electron/preload.ts` are sourced **unmodified** from the installed `@devioarts/electron` package's own template — the same file a plain `@devioarts/electron` project gets, calling `createElectronApp()`/`createElectronBridge()` directly. `cap-electron add`/`upgrade` then injects a few extra lines at stable `// @devioarts/capacitor-electron:*` marker comments that template ships (imports, `setCapacitorRuntimeConfig`/`bootstrapAppIdentity` calls, the `resolveAppProtocolFile` option, the Capacitor preload bridge) — see `src/cli/main-preload-inject.ts`. There is no single wrapper function that hides `createElectronApp()` from the template, and this package no longer ships its own copy of these two files.

It ships these artifacts:

| Part | Location in package | Purpose |
|---|---|---|
| **CLI** (`cap-electron`) | `dist/cli/` | Scaffolds `electron/capacitor-plugins/`, sources `electron/main.ts`/`preload.ts` (with Capacitor's marker-based injections applied), `electron/user/`, `electron/plugins/`, `electron.config.ts`, `electron-builder.config.ts` from the installed `@devioarts/electron` package, syncs plugins, copies assets, delegates dev/build to `dae run`/`dae build` where applicable |
| **Adapter — main** | `./main` export (`dist/adapter/main/`) | `bootstrapAppIdentity()`, `setCapacitorRuntimeConfig()`/`getCapacitorRuntimeConfig()`, `createCapacitorProtocolFileResolver()`, the Capacitor plugin-IPC helpers, and (as a side effect of importing this module) registration of the 16 built-in `@capacitor/*` plugin shims |
| **Adapter — preload** | `./preload` export (`dist/adapter/preload/`) | `createCapacitorPreloadBridge()` — wires `window._CapElectron` and `window.CapacitorCustomPlatform` (not `window.Electron` — that's `@devioarts/electron/preload`'s own `createElectronBridge()`, called directly by the template) |
| **Template** | `templates/electron/`, `templates/electron/capacitor-plugins/` | Only `electron-init.js`, `package.json`, and the Capacitor plugin auto-discovery extension points (`capacitor-plugins/generated/`, `capacitor-plugins/user/`). Everything else — `main.ts`, `preload.ts` (sourced + injected, see `src/cli/main-preload-inject.ts`), `user/`, `plugins/`, `electron.config.ts`, `electron-builder.config.ts` — is sourced from the installed `@devioarts/electron` package at `cap-electron add`/`upgrade`/`upgrade --all` time — see [Config flow](#config-flow) |
| **Shared types** | `dist/shared/types.js` | The third-party Capacitor plugin auto-discovery contract (`PluginSettings`) plus declaration-merging augmentations (`capacitorPlugins`, `app.protocol.capacitorFileAccess`) added to `@devioarts/electron`'s own `ElectronConfig`/`ElectronAppProtocolConfig` types. `window.Electron.*` bridge types and `electron.config.ts`'s own `ElectronConfig` type come from `@devioarts/electron` itself. |

---

## Package layout

```
capacitor-electron/
├── src/
│   ├── cli/              ← CLI scripts (compiled to dist/cli/)
│   │   ├── index.ts      ← cap-electron entry point / command dispatcher
│   │   ├── add.ts        ← cap-electron add
│   │   ├── copy.ts       ← cap-electron copy
│   │   ├── update.ts     ← cap-electron update
│   │   ├── sync.ts       ← cap-electron sync
│   │   ├── run.ts        ← cap-electron run / open
│   │   ├── build.ts      ← cap-electron build
│   │   ├── open.ts       ← backwards-compatible open entry
│   │   ├── kill.ts       ← cap-electron kill
│   │   ├── upgrade.ts    ← cap-electron upgrade / restore
│   │   ├── legacy-project.ts ← conversion of 0.3 projects, used by upgrade
│   │   └── scripts.ts    ← cap-electron scripts
│   ├── shared/
│   │   └── types.ts      ← exported TypeScript interfaces (config-authoring + plugin-settings only)
│   ├── adapter/
│   │   ├── main/
│   │   │   ├── index.ts              ← re-exports below + side-effect imports the 16 plugin shims
│   │   │   ├── app-identity.ts       ← bootstrapAppIdentity(config) — userData path from config.userDataName or appName, 0.3 secure storage copy, app version from electron/package.json
│   │   │   ├── runtime-config.ts     ← setCapacitorRuntimeConfig()/getCapacitorRuntimeConfig() — module-level singleton, populated once by electron/main.ts from its own electron.config.ts import
│   │   │   ├── capacitor-protocol.ts ← Capacitor convertFileSrc() file-route mapping
│   │   │   ├── capacitor-plugin-ipc.ts ← Capacitor-flavored registerPlugin()/emitPluginEvent()
│   │   │   ├── types.ts              ← declaration-merging augmentations onto @devioarts/electron's own ElectronConfig
│   │   │   └── plugins/              ← the 16 @capacitor/* plugin shims
│   │   └── preload/
│   │       └── index.ts              ← createCapacitorPreloadBridge()
│   └── template-plugin/      ← starter template for plugin authors
├── templates/
│   ├── electron/                    ← copied as-is by `cap-electron add` (fs.cpSync, not tar) —
│   │   ├── electron-init.js          ← renderer-side window.Capacitor bootstrap
│   │   ├── package.json              ← template (tokens replaced on `cap-electron add`)
│   │   └── capacitor-plugins/        ← Capacitor plugin auto-discovery — NOT the same as
│   │       ├── generated/            ← @devioarts/electron's own electron/plugins/ (different
│   │       │   └── main.ts, preload.ts   plugin system, different data shape); renamed to
│   │       └── user/                 ← avoid colliding with it once both are scaffolded
│   │           └── main.ts, preload.ts
│   └── (main.ts/preload.ts are no longer templated here — sourced unmodified from
│        the installed @devioarts/electron package's own templates/electron/ and
│        injected via src/cli/main-preload-inject.ts. electron/user/ and electron/plugins/
│        are also sourced from that package, unmodified; electron.config.ts and
│        electron-builder.config.ts get the Capacitor identity, tsconfig.electron.json
│        only covers the Electron files, see src/cli/project-config.ts.)
└── scripts/
    └── build.ts          ← build script: tsc + esbuild (CJS variants + CLI bundling)
```

---

## IPC architecture

Electron enforces a strict security boundary between the main process and the renderer (web view). Communication crosses this boundary via IPC:

```
Renderer (web app)
  │  window.Electron.*          ← system bridge (quit, minimize, updater…)
  │  window.Capacitor.PluginHeaders + nativePromise/nativeCallback
  │                               ← built-in Capacitor plugins and header-routed third-party plugins
  │  CapacitorCustomPlatform.plugins.*
  │                               ← third-party plugins using the `electron:` factory
  │
  ↕  contextBridge (preload.cjs)
  │
Main process (Node.js)
  │  trustedIpcHandle('system:*')     ← system-main.ts and other window.Electron modules
  │  ipcMain.handle('PluginName-method') ← registerPlugin() in functions.ts
  └─ ipcMain.on('event-add-*')        ← lazy event source lifecycle
```

### Why `contextBridge` + `invoke`?

`contextBridge` with `contextIsolation: true` is Electron's recommended secure pattern since Electron 12. It prevents the renderer from accessing Node.js APIs directly while still allowing typed, async communication via `ipcRenderer.invoke` / `ipcMain.handle`.

`main.ts` installs one IPC sender-origin check after the app URL is known. The plugin registry and all `window.Electron.*` system handlers use that same check, so privileged IPC is accepted only from the trusted app origin. In production `file` mode this means files under the packaged app root (`resources/app/`), not arbitrary `file://` URLs; dev/server/protocol modes use their configured origin or app protocol host.

System APIs exposed as `window.Electron.*` reject failed `ipcRenderer.invoke()`
calls directly. Plugin methods registered through `registerPlugin()` take one
extra internal step: main returns a structured failure object with
Capacitor-style metadata, and the preload converts that object back into a
rejected Promise. This keeps renderer error handling consistent across
`window.Electron.*`, built-in Capacitor plugins, and third-party Electron
plugins while preserving `code`, `method`, `platform`, and `details` on the
thrown `Error`.

---

## Plugin system

### Auto-discovery (`cap-electron sync`)

`cap-electron sync` reads all `dependencies` and `devDependencies` in the project's `package.json`. For each package with `"capacitor": { "electron": { "src": "..." } }` in its `package.json`, it loads `electron/dist/plugin-settings.js` and generates two files:

| Generated file | What it does |
|---|---|
| `capacitor-plugins/generated/preload.ts` | Declares which methods and events the plugin exposes — used by the preload IPC bridge |
| `capacitor-plugins/generated/main.ts` | Calls `registerPlugin()` for each discovered plugin in the main process |

Plugin descriptors provide data, not raw code. The generator validates plugin class,
method, event, and config-section names, imports `{ pluginClass }` from
`${packageName}/electron`, and registers auto plugins once `app.whenReady()` resolves.
Legacy `imports` and `beforeRegister` descriptor fields are ignored.

### Manual registration

Users can also register plugins without `cap-electron sync` by editing the `user/` files directly. These files are never overwritten:

- `capacitor-plugins/user/preload.ts` — preload side
- `capacitor-plugins/user/main.ts` — main-process side

### Event lifecycle (`onAdd` / `onRemove`)

When a plugin declares events, the preload tracks listener counts per event type. The first `addListener` call sends `event-add-{PluginName}` to the main process; the last `removeListener` sends `event-remove-{PluginName}-{type}`. This allows the main process to start/stop expensive resources (hardware sensors, file watchers) only when something is actually listening.

---

## Dev mode hot-reload (`cap-electron run` and `open`)

```
cap-electron open
  │
  ├─ 1. Check if dev server is running → spawn `npm run dev` if not
  ├─ 2. Build electron/ once (`npm run build`)
  ├─ 3. Start watch mode (`npm run watch` via esbuild --watch)
  ├─ 4. Wait for dev server to accept connections
  ├─ 5. Launch Electron → loads dist/main.cjs
  │
  └─ Compare dist/ files after 400 ms without writes
       unchanged content → no action, including the first watch build
       main.cjs changed → restart Electron with both new bundles
       only preload.cjs changed → write dist/.dev-reload (timestamp)
```

The CLI creates `electron/dist/.dev-reload` before launching Electron and removes it on exit. In development the Capacitor main adapter watches that file when present. A signal reloads the current main window with the new preload. The main process and native window stay alive. Packaged apps skip the watcher.

In 0.3 the generated `main.ts` handled the signal. In 1.0 this lives in `@devioarts/capacitor-electron/main`, so existing 1.0 projects need the updated adapter in `electron/` and no changes to their entry point.

---

## Build pipeline

The package build (`scripts/build.ts`) uses `tsc` for the library code (mirroring `@devioarts/electron`'s own build) and esbuild only where `tsc` can't help — CJS variants and CLI bundling:

```
src/shared/**/*.ts        ──tsc→     dist/shared/**/*.js + *.d.ts   (ESM)
src/adapter/**/*.ts       ──tsc→     dist/adapter/**/*.js + *.d.ts  (ESM)
                           ──esbuild→ dist/shared/types.cjs, dist/shared/plugin-settings.cjs

src/cli/*.ts  ──esbuild bundled→ dist/cli/*.js  (Node ESM, externals: all node_modules)

templates/  (not copied anywhere — published as-is via package.json's `files` field)
```

`src/adapter` is compiled with `tsc` (not esbuild `bundle: false`) specifically because `adapter/main/index.ts` side-effect-imports all 16 Capacitor plugin shims — an unbundled esbuild entry-point build would silently drop those files.

The template itself uses esbuild directly (not tsc) for the Electron build — see `electron/package.json` scripts. The template targets CommonJS because Electron's main process requires CJS modules loaded via `require()` at startup; this also means `@devioarts/electron` and `@devioarts/capacitor-electron` get inlined into the project's own `dist/main.cjs`/`dist/preload.cjs` at build time, not left as external `node_modules` requires.

---

## Config flow

Two independent config files, two independent flows:

```
capacitor.config.ts   (project root — appId, appName, webDir, other plugins' configSections)
         │
         ▼
  cap-electron sync
         │
         ├─ writes → electron/capacitor.config.json   (appId/appName/webDir + config
         │                                              sections only — read by cap-electron copy
         │                                              and, packaged into the app root, by
         │                                              plugins at runtime)
         ├─ writes → electron/capacitor-plugins/generated/   (Capacitor plugin IPC bridge code)
         └─ runs   → dae sync   (regenerates electron/plugins/generated/ for
                                  @devioarts/electron-native third-party plugins)

electron.config.ts   (project root — Electron's own settings: dev, app, browserWindow, ui, ...)
         │
         ▼
  imported directly by electron/main.ts, bundled in by esbuild at `cap-electron run`/
  `dae build` time — no generated intermediate file, no CLI-time parsing needed for
  electron/main.ts's own runtime use. cap-electron run's dev-server-URL lookup and
  dae build's electron-builder appId/productName overrides are the only CLI-time
  reads of this file, both via the same esbuild-transpile+dynamic-import technique
  dae's own tooling uses (there's no other way to read a .ts file from a plain
  Node CLI without a TypeScript runtime).
```

The Capacitor CLI sets the `CAPACITOR_CONFIG` environment variable when running hooks, which `cap-electron sync` reads preferentially over re-parsing `capacitor.config.ts` from disk. When `CAPACITOR_CONFIG` is not provided, `cap-electron sync` loads `capacitor.config.ts` / `.js` / `.json` through Capacitor CLI's own config loader and reads `app.extConfig`. This keeps Electron sync behaviour aligned with Capacitor itself and supports normal TypeScript config patterns such as `defineConfig`, variables, spreads, and environment-derived values.

---

## Security considerations

- `contextIsolation: true` and `nodeIntegration: false` are enforced in all BrowserWindow instances — these are not configurable by the user.
- Other `browserWindow.webPreferences` options are passed through to Electron, except `preload`, `nodeIntegrationInWorker` and `session`, which are fixed too, and `partition`, which is ignored. Leave `sandbox` unset (default `true`) unless a plugin's preload code specifically requires Node.js access.
- In production `file` mode, the preload bridge remains trusted only while the renderer URL points inside the packaged app root (`resources/app/`). Navigating the main window to another local HTML file does not grant that file privileged IPC.
- `window.Electron.*` and plugin IPC handlers are protected by a shared sender-origin check. External managed windows opened with `url` do not receive the preload bridge, cannot spawn child Electron windows via `window.open()`, and only hand non-web URLs to the OS when their scheme is explicitly configured. Any privileged IPC sent from an untrusted frame is rejected.
- Known limitation: plugin events and main-process error events are currently broadcast to every open `BrowserWindow`. External windows do not receive the preload bridge, so they cannot normally observe those events, but the broadcast target is broader than the app trust model. A future hardening pass should track trusted app `webContents` IDs and emit only to the main app window plus trusted internal `appPath` windows.
- CSP is injected via response headers before the first window loads. In `loadMode: 'protocol'`, the custom app protocol also writes the same CSP header directly onto its own responses, including error responses. In production, the default policy allows no external sources, no `eval`, and no inline scripts beyond styles.
- The single-instance lock is on by default — a second launch focuses the existing window instead of creating a new process, which prevents UI state duplication.
