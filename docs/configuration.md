# Configuration

## Which file to edit

| File | What belongs there |
|---|---|
| `capacitor.config.ts` | `appId`, `appName`, `webDir` and the settings of Capacitor plugins |
| `electron.config.ts` | Everything about the running desktop app: window, security, menus, updater |
| `electron-builder.config.ts` | Everything about the installers: targets, icons, signing, publishing |
| root `package.json` | Version of the packaged app, author, homepage, packages shipped with it |

`cap-electron add` copies `appId`, `appName` and `webDir` from the Capacitor config once. Later changes have to be made in both places:

| `capacitor.config.ts` | Same value in |
|---|---|
| `appId` | `appId` in `electron.config.ts` |
| `appName` | `appName` in `electron.config.ts` |
| `webDir` | `app.distDir` in `electron.config.ts` and `files` in `electron-builder.config.ts` |

`cap-electron build` passes `appId` and `appName` from `electron.config.ts` to electron-builder.

After a change in `capacitor.config.ts`, run `npx cap-electron sync`. The other files need no command.

> Don't put secrets in `electron.config.ts`. It is bundled into the app, where users can read it.

## Example

```typescript
// electron.config.ts
import type {} from '@devioarts/capacitor-electron'; // types of the Capacitor-only options
import type { ElectronConfig } from '@devioarts/electron';

const config: ElectronConfig = {
  appId: 'com.example.app',
  appName: 'My App',

  dev: {
    url: 'http://localhost:5173',
    openDevTools: true,
  },

  app: {
    loadMode: 'protocol',
    protocol: { scheme: 'capacitor-electron' },
    distDir: 'dist',
    singleInstance: true,
    persistWindowState: true,
  },

  browserWindow: {
    width: 1200,
    height: 800,
  },

  security: {
    allowedPermissions: ['media'],
  },

  ui: {
    appMenu: { enabled: true },
  },
};

export default config;
```

## Where to find each option

The `ElectronConfig` type describes every option, so your editor shows them as you type. The full reference is the [`@devioarts/electron` configuration guide](https://github.com/devioarts/electron/blob/main/docs/configuration.md).

| Section | Guide |
|---|---|
| `dev` | [Getting started](getting-started.md#3-run) |
| `app.loadMode`, `app.protocol` | [Load modes](#load-modes) |
| `app.persistWindowState` | [Window state](window-state-persistence.md) |
| `app.deepLinkingScheme` | [Deep linking](deep-linking.md) |
| `app.appLauncherSchemes` | [Browser and App Launcher](browser.md) |
| `app.externalWindowAllowedSchemes` | [Managed windows](electron-desktop-apis.md#managed-windows) |
| `security` | [Security and permissions](security.md) |
| `ui` | [Menus](menus.md), [Tray](tray-menu.md), [Splash screen](splash-screen.md) |
| `autoUpdater` | [Auto-updater](auto-updater.md) |
| `processes.externalCommands` | [External commands](electron-desktop-apis.md#external-commands) |
| `plugins.fileViewer.allowedDirectories` | [File Viewer](file-viewer.md) |

## Capacitor-only options

This package adds four options to `ElectronConfig`:

| Option | Type | Default | Description |
|---|---|---|---|
| `userDataName` | `string` | `appName` | Name of the folder with the app's data |
| `app.protocol.capacitorFileAccess` | `'passive' \| 'all' \| { extensions: string[] }` | `'passive'` | File types that `Capacitor.convertFileSrc()` can load. `'passive'` means common image, media and font files. See [Filesystem](filesystem.md#image-urls-and-capacitorconvertfilesrc). |
| `capacitorPlugins.preferences` | `boolean` | `true` | `false` makes `@capacitor/preferences` use `localStorage` |
| `capacitorPlugins.filesystem.allowAnyPath` | `boolean` | `false` | Lets `@capacitor/filesystem` calls without `directory` and `@capacitor/file-transfer` reach any file the user can |

## Load modes

`app.loadMode` decides how the packaged app loads the web build. In development the app always loads `dev.url`.

| Mode | Use it when |
|---|---|
| `'protocol'` | Default in new projects. Absolute paths such as `/assets/logo.png` and `Capacitor.convertFileSrc()` work. |
| `'file'` | Only if you need `file://`. The web build must use relative paths (`base: './'` in Vite), and the script tag must be `electron-init.js` without the leading slash. |
| `'server'` | You need WebUSB, Web Bluetooth or Web Serial, which require an `http` address. Set a fixed `app.server.port`, otherwise browser storage and device permissions are lost after each start. |

`localStorage` and IndexedDB belong to the page address. Changing `loadMode`, `protocol.scheme` or the server port in a released app hides the data users already have.

## App data folder

The app stores its data in a folder named after `userDataName`, or `appName` if it isn't set:

| System | Path |
|---|---|
| macOS | `~/Library/Application Support/{appFolder}` |
| Windows | `%APPDATA%\{appFolder}` |
| Linux | `~/.config/{appFolder}` |

`{appFolder}` is the name in lowercase, with accents removed and other characters replaced by `-`. `Bob's Shop` becomes `bob-s-shop`.

Changing the name makes the app start with an empty folder. To rename a released app, set `userDataName` to the old name first:

```typescript
appName: 'New Name',
userDataName: 'Old Name',
```

On macOS, also read [Data of installed apps](upgrade-from-0.3.md#data-of-installed-apps): secure storage depends on `appName`.

The development and the installed app share this folder. With `singleInstance` on, they can't run at the same time either.

## App version

The packaged app uses the version from the root `package.json`. In development it comes from `electron/package.json`; `npx cap-electron sync --all` copies it there.
