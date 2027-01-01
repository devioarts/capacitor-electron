# @devioarts/capacitor-electron

Capacitor platform plugin that adds Electron support to any Capacitor app. Provides a CLI (`cap-electron`) for scaffolding, syncing plugins, copying assets, and launching the app in development.

> **Early-stage project.** The API and behavior may change between releases. Use with caution in production environments. Bug reports, feature requests, and any other feedback are very welcome — please [open an issue](https://github.com/devioarts/capacitor-electron/issues).

> **1.0.0 is a breaking rearchitecture.** This package is now a thin Capacitor adapter over [`@devioarts/electron`](https://github.com/devioarts/electron), which owns every generic Electron desktop capability (tray, menu, shortcuts, CSP, deep-links, protocol serving, updater, secure-storage, and more). `window.Electron.*` is built by `@devioarts/electron` and its shape is not guaranteed to match pre-1.0 releases — see [CHANGELOG.md](CHANGELOG.md) and [docs/upgrade-from-0.3.md](docs/upgrade-from-0.3.md) before upgrading.

## Requirements

- Node.js ≥ 24
- Capacitor ≥ 8
- Electron ≥ 45

## Installation

```bash
npm install --save-dev @devioarts/capacitor-electron
```

Pin to a specific version:

```bash
npm install --save-dev @devioarts/capacitor-electron@0.1.1
```

### Installing the latest unreleased version

To get changes that haven't been published to npm yet, install directly from GitHub:

```bash
npm install --save-dev github:devioarts/capacitor-electron
```

Or pin to a specific commit or branch:

```bash
npm install --save-dev github:devioarts/capacitor-electron#main
```

> The package is built automatically on install via the `prepare` script — no separate build step needed.
> Note: GitHub-hosted packages do not support `npm update`. Re-run the install command to get the latest.

### Updating

```bash
npm update @devioarts/capacitor-electron
```

After updating, run `npx cap-electron upgrade` (or `npx cap-electron restore`) to apply any changes to system files, then `npx cap-electron sync` to regenerate plugin bridges.

Upgrading a 0.3 project? See [docs/upgrade-from-0.3.md](docs/upgrade-from-0.3.md).

## Quick start

> **Why `npx cap-electron add` instead of `npx cap add electron`?**
> `npx cap add <platform>` resolves the platform by looking for a package named `@capacitor/<platform>` or `@capacitor-community/<platform>`. Because this package is published as `@devioarts/capacitor-electron`, the Capacitor CLI cannot find it that way. Use the dedicated `cap-electron` CLI instead.

### 1. Add Electron to your Capacitor project

```bash
npx cap-electron add
```

Installs the `electron/` folder into your project, creates `electron.config.ts` and `electron-builder.config.ts` with the `appId`, `appName` and `webDir` from your Capacitor config, sets `main` in the root `package.json` to `dist-electron/main.cjs`, then runs `update` and `copy`.

### 2. Register helper scripts (optional)

```bash
npx cap-electron scripts
```

Adds `electron:sync`, `electron:copy` and `electron:open` to your root `package.json`.

### 3. Start developing

```bash
npx cap-electron open
```

Starts your Vite dev server (if not already running), builds the Electron app, and launches it in watch mode. A changed preload reloads the main window. A changed main bundle restarts Electron. Ctrl+C stops the session.

---

## Commands

| Command | Description |
|---|---|
| `npx cap-electron add` | Add Electron to the project — installs the template, then runs `update` and `copy` |
| `npx cap-electron scripts` | Add `electron:sync`, `electron:copy`, and `electron:open` helper scripts to root `package.json` |
| `npx cap-electron copy` | Copy the configured web build output (`webDir`) to `electron/app/` |
| `npx cap-electron update` | Regenerate Capacitor plugin bridges, inject global types, write `electron/capacitor.config.json` (appId/appName/webDir + other plugins' config sections only), and run `dae sync` for `@devioarts/electron`-native plugins |
| `npx cap-electron sync` | Run `copy`, then `update`; if `copy` fails, `update` still runs |
| `npx cap-electron run` | Launch dev mode — starts the web dev server when needed, builds/watches Electron, and hot-reloads |
| `npx cap-electron open` | Alias for `run` |
| `npx cap-electron build [mac\|win\|linux]` | Delegates to `dae build` (`@devioarts/electron`'s own CLI) — bundles `electron/main.ts`+`preload.ts` and packages with `electron-builder` using the project-root `electron-builder.config.ts`. Defaults to the current OS when no platform is passed |
| `npx cap-electron kill` | Kill Electron/Node processes tied to this project |
| `npx cap-electron upgrade` | Update system files from the installed package version and run `update`; your files are not overwritten, and a changed `electron/main.ts` or `preload.ts` is kept as `.bak`. Converts 0.3 projects, see [docs/upgrade-from-0.3.md](docs/upgrade-from-0.3.md) |
| `npx cap-electron restore` | Alias for `upgrade` |
| `npx cap-electron upgrade --all` | Also refresh `tsconfig.electron.json` and merge the template's dependencies and scripts into `electron/package.json`. Creates `electron.config.ts` and `electron-builder.config.ts` if they are missing, never overwrites them |

`cap-electron kill` is a development cleanup helper. On Unix-like systems it
uses `pgrep -f <project-root>` and sends `SIGTERM` to matching processes. On
Windows it searches process command lines with PowerShell/CIM and terminates
matches with `taskkill /T /F`. Because matching is based on the project root
appearing in the process command line, unrelated tools can match if they were
launched with that path as an argument. Review the printed PIDs when other
long-lived tools are running against the same project.

---

## Configuration

**Capacitor config** (`capacitor.config.ts`) stays minimal — just what every
platform shares:

```typescript
import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.example.app',
  appName: 'MyApp',
  webDir: 'dist',
};

export default config;
```

**Electron's own configuration lives in `electron.config.ts`** at the project
root (scaffolded by `cap-electron add`, sourced directly from
[`@devioarts/electron`](https://github.com/devioarts/electron)'s own template
with `appId`, `appName` and `webDir` filled in from your Capacitor config):

```typescript
import type {} from '@devioarts/capacitor-electron'; // types of the Capacitor-only options
import type { ElectronConfig } from '@devioarts/electron';

const config: ElectronConfig = {
  appId: 'com.example.app',
  appName: 'MyApp',

  dev: {
    url: 'http://localhost:5173',
    openDevTools: true,
  },

  app: {
    loadMode: 'protocol',
    distDir: 'dist', // keep in sync with capacitor.config.ts's webDir
    protocol: {
      scheme: 'capacitor-electron',
      capacitorFileAccess: 'passive', // Capacitor-only — see below
    },
    singleInstance: true,
    persistWindowState: true,
  },

  browserWindow: {
    width: 1400,
    height: 900,
  },

  ui: {
    appMenu: { enabled: true },
    trayMenu: { enabled: true, icon: 'assets/tray.png', tooltip: 'MyApp' },
  },

  capacitorPlugins: {
    preferences: true, // Capacitor-only — see below
  },
};

export default config;
```

For the full field reference (`dev`, `app`, `browserWindow`, `security`,
`ui`, `autoUpdater`, `plugins`, ...) see
[`@devioarts/electron`'s own README](https://github.com/devioarts/electron) —
it's the same `ElectronConfig` type, not a fork. `electron/main.ts` imports
this file directly and bundles it in, so there's no intermediate generated
JSON for Electron's own settings anymore.

Three fields are Capacitor-only additions (declaration merging, not part of
`@devioarts/electron` itself):

| Option | Type | Default | Description |
|---|---|---|---|
| `app.protocol.capacitorFileAccess` | `'passive' \| 'all' \| { extensions: string[] }` | `'passive'` | File types served by `Capacitor.convertFileSrc()` under `loadMode: 'protocol'`. `'passive'` allows common image, media, and font files |
| `capacitorPlugins.preferences` | `boolean` | `true` | Native `@capacitor/preferences` bridge. Set `false` to use the plugin's web/localStorage fallback |
| `capacitorPlugins.filesystem.allowAnyPath` | `boolean` | `false` | Lets `@capacitor/filesystem` calls without `directory` and `@capacitor/file-transfer` reach any file, not only the mapped directories |

`electron/main.ts` always enforces these `BrowserWindow` values, regardless of
what `electron.config.ts` sets:

```typescript
webPreferences: {
  preload: '<managed by @devioarts/electron>',
  contextIsolation: true,
  nodeIntegration: false,
  nodeIntegrationInWorker: false,
  session: '<default session>',
}
```

A configured `partition` is ignored. All other `browserWindow.webPreferences`
options are passed to Electron.

**Packaging** (`electron-builder.config.ts`, also at the project root, also
sourced from `@devioarts/electron`'s own template) is a plain
`electron-builder` `Configuration` — see
[electron-builder's own docs](https://www.electron.build/configuration) for
every field. `cap-electron build` delegates to `dae build`
(`@devioarts/electron`'s own CLI), which needs `electron-builder` installed as
a devDependency at the **project root** (not inside `electron/`) — `npm install
--save-dev electron-builder@^26.18.1` there if `cap-electron build` reports it missing.

---

## Built-in Capacitor plugin support

The following `@capacitor/*` plugins are implemented natively for Electron — install the plugin and it works without any extra configuration or IPC wiring.

For per-feature macOS, Windows, and Linux support, see [docs/platform-support.md](docs/platform-support.md).

### Local notifications

```typescript
import { LocalNotifications } from '@capacitor/local-notifications';

await LocalNotifications.schedule({
  notifications: [{ id: 1, title: 'Hello', body: 'Native desktop notification.' }],
});
```

See [docs/local-notifications.md](docs/local-notifications.md) for scheduling, events, and platform limitations.

### Dialog

```typescript
import { Dialog } from '@capacitor/dialog';

await Dialog.alert({ title: 'Notice', message: 'Operation complete.' });

const { value } = await Dialog.confirm({ title: 'Delete', message: 'Are you sure?' });
```

`alert` and `confirm` are native OS dialogs. `prompt` is not supported and always returns `{ value: '', cancelled: true }`. See [docs/dialog.md](docs/dialog.md).

### Action Sheet

```typescript
import { ActionSheet, ActionSheetButtonStyle } from '@capacitor/action-sheet';

const { index } = await ActionSheet.showActions({
  title: 'Choose an action',
  options: [
    { title: 'Edit' },
    { title: 'Delete', style: ActionSheetButtonStyle.Destructive },
    { title: 'Cancel', style: ActionSheetButtonStyle.Cancel },
  ],
});
```

Uses `dialog.showMessageBox` — a native OS dialog, not an HTML overlay. See [docs/action-sheet.md](docs/action-sheet.md).

### App

```typescript
import { App } from '@capacitor/app';

const { version } = await App.getInfo();

App.addListener('appStateChange', ({ isActive }) => {
  console.log('Window', isActive ? 'focused' : 'blurred');
});
```

Covers `getInfo`, `getState`, `exitApp`, `minimizeApp`, `getLaunchUrl`, `getAppLanguage`, `toggleBackButtonHandler`, `toggleEdgeGestureHandler`, and events `appStateChange`, `appUrlOpen`, `resume`, `pause`, `appRestoredResult`, `backButton`. See [docs/app.md](docs/app.md).

### Browser, InAppBrowser & App Launcher

```typescript
import { Browser } from '@capacitor/browser';
import { DefaultWebViewOptions, InAppBrowser } from '@capacitor/inappbrowser';
import { AppLauncher } from '@capacitor/app-launcher';

await Browser.open({ url: 'https://example.com' });
await InAppBrowser.openInWebView({ url: 'https://example.com', options: DefaultWebViewOptions });
await AppLauncher.openUrl({ url: 'myotherapp://action/open' });
```

`Browser.open()` and `InAppBrowser.openInWebView()` use an Electron-owned browser window; AppLauncher and InAppBrowser external/system browser handoffs use `shell.openExternal`. See [docs/browser.md](docs/browser.md) and [docs/in-app-browser.md](docs/in-app-browser.md).

### Filesystem

```typescript
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';

await Filesystem.writeFile({
  path: 'notes.txt',
  directory: Directory.Documents,
  data: 'Hello, Electron!',
  encoding: Encoding.UTF8,
});
```

Full read/write/copy/rename/download support via Node.js `fs/promises`. In production `app.loadMode: 'protocol'`, `Capacitor.convertFileSrc()` maps app-owned `file://` URIs from `getUri()` to `capacitor-electron://localhost/_capacitor_file_/...` URLs for renderer use. The default file-route policy serves passive image, media, and font types; configure `app.protocol.capacitorFileAccess` to opt into additional extensions. See [docs/filesystem.md](docs/filesystem.md) for directory mapping and all methods.

### Clipboard

```typescript
import { Clipboard } from '@capacitor/clipboard';

await Clipboard.write({ string: 'Copied from Electron.' });
const { value } = await Clipboard.read();
```

Supports text, URL text, and image data URLs through Electron's native clipboard. See [docs/clipboard.md](docs/clipboard.md).

### Device

```typescript
import { Device } from '@capacitor/device';

const info = await Device.getInfo();
const id = await Device.getId();
```

Returns desktop OS, architecture, app-specific install id, locale, and WebView/Chrome version. See [docs/device.md](docs/device.md).

### Network

```typescript
import { Network } from '@capacitor/network';

const status = await Network.getStatus();
```

Reports online/offline state and emits `networkStatusChange`; desktop connection type is usually `unknown`. See [docs/network.md](docs/network.md).

### File Viewer

```typescript
import { FileViewer } from '@capacitor/file-viewer';

await FileViewer.openDocumentFromLocalPath({ path: '/absolute/path/report.pdf' });
```

Opens local files and URLs with the OS default application. Local files open only from the folders listed in `electron.config.ts`; none are allowed by default:

```typescript
plugins: { fileViewer: { allowedDirectories: ['documents', 'downloads'] } },
```

See [docs/file-viewer.md](docs/file-viewer.md).

### File Transfer

```typescript
import { FileTransfer } from '@capacitor/file-transfer';
import { Directory, Filesystem } from '@capacitor/filesystem';

const { uri } = await Filesystem.getUri({ directory: Directory.Cache, path: 'file.zip' });
await FileTransfer.downloadFile({ url: 'https://example.com/file.zip', path: uri, progress: true });
```

Supports download, upload, and `progress` events. See [docs/file-transfer.md](docs/file-transfer.md).

### Privacy Screen

```typescript
import { PrivacyScreen } from '@capacitor/privacy-screen';

await PrivacyScreen.enable();
```

Uses Electron content protection where the OS supports it. See [docs/privacy-screen.md](docs/privacy-screen.md) for limitations.

### Preferences

```typescript
import { Preferences } from '@capacitor/preferences';

await Preferences.set({ key: 'theme', value: 'dark' });
const { value } = await Preferences.get({ key: 'theme' });
```

Stored in `{userData}/CapacitorStorage/{appId}/preferences.json` — survives "Clear browsing data". See [docs/preferences.md](docs/preferences.md).

Switching from the web/localStorage fallback to the native bridge? Call `Preferences.migrate()` once to copy `CapacitorStorage.*` and legacy `_cap_*` localStorage keys into the JSON file without overwriting existing native values.

Prefer the web/localStorage fallback instead:

```typescript
// electron.config.ts
capacitorPlugins: {
  preferences: false,
},
```

### Toast

```typescript
import { Toast } from '@capacitor/toast';

await Toast.show({ text: 'Saved.', duration: 'short' });
```

Uses the OS notification system (silent, auto-dismissed). See [docs/toast.md](docs/toast.md).

---

## `window.Electron` — system IPC

The template exposes a `window.Electron` bridge in the renderer (via the preload).

**TypeScript types are wired up automatically by `cap-electron sync`** — it writes a `/// <reference types="@devioarts/electron" />` directive into your `src/vite-env.d.ts` (or `src/env.d.ts`). No import needed in your app code.

If you ever need to add it manually:

```typescript
// src/vite-env.d.ts (or any ambient .d.ts included by your tsconfig)
/// <reference types="@devioarts/electron" />
```

| Method | Returns | Description |
|---|---|---|
| `quit()` | `Promise<void>` | Quit the app |
| `minimize()` | `Promise<void>` | Minimize the window |
| `maximize()` | `Promise<void>` | Maximize the window |
| `unmaximize()` | `Promise<void>` | Restore from maximized |
| `toggleMaximize()` | `Promise<void>` | Toggle maximize/restore |
| `isMaximized()` | `Promise<boolean>` | Returns true if window is maximized |
| `setFullscreen(flag)` | `Promise<void>` | Enter or exit fullscreen |
| `isFullscreen()` | `Promise<boolean>` | Returns true if in fullscreen |
| `focus()` | `Promise<void>` | Bring window to focus |
| `reload()` | `Promise<void>` | Reload the renderer |
| `openDevTools()` | `Promise<void>` | Open DevTools |
| `closeDevTools()` | `Promise<void>` | Close DevTools |
| `getAppVersion()` | `Promise<string>` | Returns `app.getVersion()` |
| `showContextMenu(options?)` | `Promise<boolean>` | Show the configured native context menu from renderer code |
| `onMenuAction(callback)` | `() => void` | Subscribe to actions emitted by native app/context/dock/tray menus |
| `startPowerSaveBlocker(type)` | `Promise<number>` | Prevent app suspension or display sleep |
| `stopPowerSaveBlocker(id)` | `Promise<boolean>` | Stop a previously started power save blocker |
| `isPowerSaveBlockerStarted(id)` | `Promise<boolean>` | Check whether a blocker id is active |

Additional desktop namespaces are exposed under `window.Electron`:

| Namespace | Description |
|---|---|
| `dialogs` | Native open/save/message/error dialogs |
| `secureStorage` | Encrypted local key-value storage via Electron `safeStorage`; key names can be stored plain or hashed (`keys()` is unsupported in hashed mode) |
| `protocols` | Configured protocol/default-client helpers |
| `session` | Cache, storage, cookies, proxy, user agent |
| `downloads` | Electron download manager with progress events |
| `print` | Native print, printer list, and PDF export |
| `desktopCapture` | Screen/window capture source listing |
| `autoLaunch` | Login item / start-at-login settings |
| `nativeTheme` | System theme state and theme source override |
| `windows` | Managed secondary windows; internal `appPath` gets preload, external `url` does not |

See [docs/electron-desktop-apis.md](docs/electron-desktop-apis.md) for the full desktop API surface.

Usage example:

```typescript
await window.Electron.minimize();
const version = await window.Electron.getAppVersion();
```

Power save blocker example:

```typescript
const id = await window.Electron.startPowerSaveBlocker('prevent-display-sleep');

// Later, when the long-running task or presentation ends:
await window.Electron.stopPowerSaveBlocker(id);
```

See [docs/power-save-blocker.md](docs/power-save-blocker.md) for details.

---

## Window state persistence

Remember window size, position, and maximized state between launches:

```typescript
// electron.config.ts
app: {
  persistWindowState: true,
},
```

State is written to `{userData}/window-state.json`. If a previously saved position falls outside all connected monitors (unplugged display), it is discarded and the window opens on the primary monitor instead.

See [docs/window-state-persistence.md](docs/window-state-persistence.md) for details.

---

## Deep linking

Register a custom URL protocol (`myapp://`) so the OS opens your app when the user clicks a matching link:

```typescript
// electron.config.ts
app: {
  deepLinkingScheme: 'myapp',
},
```

```typescript
// Renderer
const unsub = window.Electron.onDeepLink?.(({ url }) => {
  console.log('Opened via deep link:', url);
});
```

See [docs/deep-linking.md](docs/deep-linking.md) for per-platform behaviour and macOS `builder` setup.

---

## Global shortcuts

Register system-wide keyboard shortcuts that fire even when the app has no focus. Define them in `electron/user/shortcuts.ts`:

```typescript
export const shortcuts: GlobalShortcutDef[] = [
  { accelerator: 'CmdOrCtrl+Shift+K', event: 'open-search' },   // → renderer
  { accelerator: 'CmdOrCtrl+Shift+H', action: 'toggleWindow' },  // built-in action
];
```

Shortcuts can also be registered at runtime from the renderer via `window.Electron.registerShortcut()`.

See [docs/global-shortcuts.md](docs/global-shortcuts.md) for all variants, built-in actions, and the full renderer API.

---

## Tray menu

Show a system-tray icon. Enable in `electron.config.ts` and customise the context menu in `electron/user/menu/tray.ts`:

```typescript
// electron.config.ts
ui: {
  trayMenu: {
    enabled: true,
    icon: 'assets/tray.png',
    tooltip: 'My App',
    minimizeToTray: true,  // hide to tray on close instead of quitting
  },
},
```

See [docs/tray-menu.md](docs/tray-menu.md) for icon formats and context menu options.

---

## Native menus

Application, context, Dock, and tray menus are user-owned files under `electron/user/menu/`. Use config only to enable the surface or select the simple preset:

```typescript
// electron.config.ts
ui: {
  appMenu: {
    enabled: true,
  },
  contextMenu: {
    enabled: true,
  },
  dockMenu: {
    enabled: true,
  },
},
```

See [docs/menus.md](docs/menus.md) for application, context, Dock, and tray menu details.

---

## Content Security Policy

CSP is applied automatically via response headers. In development a permissive policy is used (Vite HMR requires `unsafe-eval`). In production a strict policy is applied. When production uses `app.loadMode: 'protocol'`, the same CSP is added directly to the custom protocol responses as well as through Electron's session hook. Override when needed:

```typescript
// electron.config.ts
security: {
  csp: {
    'default-src': "'self'",
    'connect-src': ["'self'", 'https://api.example.com'],
  },
},
```

See [docs/content-security-policy.md](docs/content-security-policy.md) for defaults, common scenarios, and how to disable.

### Permissions

Camera, screen capture, location and similar web features are denied until you list them in `electron.config.ts`. They go only to the app's own pages. When something is denied, the terminal running the app names the permission to add.

```typescript
security: {
  allowedPermissions: ['media', 'display-capture'],
},
```

| Feature | Permission |
|---|---|
| Camera, microphone | `'media'` |
| Screen capture, including `window.Electron.desktopCapture.getSources()` | `'display-capture'` |
| Location | `'geolocation'` |
| Web notifications (`new Notification()`; `@capacitor/local-notifications` needs nothing) | `'notifications'` |
| WebUSB / WebHID / Web Serial | `'usb'` / `'hid'` / `'serial'` |

---

## Auto-updater

Automatic updates via `electron-updater`. Only runs in production builds.

```typescript
// electron.config.ts
autoUpdater: {
  enabled: true,
  channel: 'latest',
  autoDownload: true,
  autoInstallOnQuit: true,
},
```

```typescript
const unsub = window.Electron.updater.on('update-available', (info) => {
  console.log('New version:', info.version);
});

await window.Electron.updater.checkForUpdate();
```

See [docs/auto-updater.md](docs/auto-updater.md) for full API reference and setup instructions.

---

## Splash screen

A frameless window shown while the app is loading. Closes automatically when the renderer is ready.

```typescript
// electron.config.ts
ui: {
  splashScreen: {
    image: 'assets/splash.png',
    width: 600,
    height: 400,
    backgroundColor: '#1a1a2e',
    minDisplayTime: 1500,
  },
},
```

`image` is required — the splash screen is disabled when omitted. See [docs/splash-screen.md](docs/splash-screen.md) for all options.

---

## Distribution

From the project root:

```bash
npx cap-electron build mac    # macOS — x64 + arm64 DMG
npx cap-electron build win    # Windows — x64 + arm64 NSIS installer
npx cap-electron build linux  # Linux — x64 + arm64 .deb
```

The installers are written to `release/`. Replace the neutral `assets/icon.png`
with your own icon (**1024×1024** recommended); electron-builder converts it to `.icns` (macOS) and `.ico` (Windows).

Edit `electron-builder.config.ts` to change targets, signing, publish providers, artifact names, or platform metadata.

See [docs/icons.md](docs/icons.md) for details on window icon vs. bundle icon, platform behavior, and the Windows icon cache.

For current electron-builder platform and architecture behavior, see the [electron-builder CLI docs](https://www.electron.build/docs/cli/).

---

## Linux setup

New projects build a `.deb` by default. In existing projects, set `linux.target` to `['deb']` in `electron-builder.config.ts` to switch. Set `homepage` and an author with an email address in the root `package.json`, or supply `linux.maintainer` instead of the author's email. The default Debian installer sets up an AppArmor profile for the installed executable on Ubuntu. Installing a downloaded update requires administrator authorization.

For an AppImage, add `'AppImage'` to `linux.target` and keep `appImage.executableArgs` set to `[]`. Without it, the AppImage's desktop entry always turns the Chromium sandbox off. On systems that restrict user namespaces, such as Ubuntu 24.04, the AppImage launcher still adds `--no-sandbox`. The app then runs without the sandbox and logs a warning, so offer the `.deb` there.

An AppImage needs `libfuse.so.2`, which Ubuntu 26.04 doesn't install by default. Without it the app doesn't start until the user installs the library or sets `APPIMAGE_EXTRACT_AND_RUN=1`. The `.deb` doesn't need it.

An installed app updates only to its own package type. While users have the AppImage, keep building and publishing it.

### Development on Ubuntu

If `cap-electron run` reports a sandbox error, install the matching official Electron Linux ZIP for your architecture in a root-owned directory. Verify its SHA-256 against the matching Electron release before extracting. Keep the executable and its parent directories writable only by root. Avoid granting user namespaces to a writable `node_modules` path.

For example, for Electron 45.8.3, save this as `/etc/apparmor.d/dae-electron-45.8.3` as root. Change the version in the paths and profile name when upgrading.

```text
abi <abi/4.0>,
include <tunables/global>
profile dae-electron-45.8.3 /opt/electron/45.8.3/electron flags=(unconfined) {
  userns,
}
```

Load the profile once and select that installation for the development command only.

```bash
sudo apparmor_parser -r -T /etc/apparmor.d/dae-electron-45.8.3
ELECTRON_OVERRIDE_DIST_PATH=/opt/electron/45.8.3 npx cap-electron run
```

## Adding Electron support to a Capacitor plugin

See [ELECTRON_PLUGIN_GUIDE.md](ELECTRON_PLUGIN_GUIDE.md) for a step-by-step guide on how to add an `electron/` entry point to your plugin so that `cap-electron sync` picks it up automatically.

---

## Architecture

For a technical overview of how the IPC bridge, plugin system, hot-reload, and build pipeline work, see [docs/architecture.md](docs/architecture.md).

---

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup instructions, code style, and how to submit changes.

---

## License

[MIT](LICENSE)
