# Getting started

This guide adds a desktop app to a Capacitor project and runs it.

## Before you start

You need:

- Node.js 24 or later
- a Capacitor 8 or 9 project with a Capacitor config (`appId`, `appName`, `webDir`)
- a `dev` script that starts the web dev server and a `build` script that writes the web build to `webDir`

`cap-electron run` always calls the script named `dev`, and `cap-electron build` the script named `build`. If your project uses another name, add an alias, for example `"dev": "ng serve"` for Angular.

Commit your project first. `add` changes `package.json`, your HTML page and a `.d.ts` file.

## 1. Install

> 1.0.0 is not on npm yet. Until it is published, this command installs 0.3, which works differently.

```bash
npm install --save-dev @devioarts/capacitor-electron electron-builder@^26.18.1
```

Keep both in `devDependencies`. Everything in `dependencies` is shipped with the app, so they would add a second copy of Electron to the installer.

With pnpm, also install Electron in the project root, in the same version as in `electron/package.json`. `cap-electron build` needs it there, and pnpm doesn't make the dependencies of other packages available:

```bash
pnpm add -D electron@45.8.3
```

We have tested only npm.

## 2. Add Electron

```bash
npx cap-electron add
```

The command installs packages in `electron/` and creates these files:

| Path | Purpose | Yours to edit |
|---|---|---|
| `electron.config.ts` | Window, security, menus, updater and other Electron settings | Yes |
| `electron-builder.config.ts` | Installers, signing, publishing | Yes |
| `assets/icon.png` | Neutral app icon to replace with your own | Yes |
| `tsconfig.electron.json` | Types for the Electron files in your editor | Yes, but `upgrade --all` replaces it |
| `electron/user/` | Menus, shortcuts, your own main-process code | Yes |
| `electron/capacitor-plugins/user/` | Capacitor plugins you register by hand | Yes |
| `electron/plugins/user/` | `@devioarts/electron` plugins you register by hand | Yes |
| `electron/main.ts`, `electron/preload.ts` | Entry points | No, `upgrade` replaces them and keeps a changed version as `.bak` |
| `electron/*/generated/` | Registration of installed plugins | No, `sync` replaces it |
| `electron/app/` | Copy of the web build | No, `copy` replaces it |
| `public/electron-init.js` | Connects Capacitor to Electron | No, `update` replaces it |

It also:

- sets `main` in the root `package.json` to `dist-electron/main.cjs`, which the packaged app starts from. If `main` already points to an existing file, it is kept and you have to change it before packaging.
- adds `<script src="/electron-init.js"></script>` right after `<body>` in `index.html`, `src/index.html` or `public/index.html`, whichever it finds first. Without this script, plugins silently use their web versions.
- adds the types of `window.Electron` to an existing `.d.ts` file such as `src/vite-env.d.ts`, or creates `src/capacitor-electron.d.ts`.

If you haven't built the web app yet, `add` reports that it skipped the copy. That doesn't matter for development.

Commit everything except `release/`, `dist-electron/` and the folders listed in `electron/.gitignore`.

## 3. Run

```bash
npx cap-electron run
```

The command starts your dev server, waits up to 60 seconds for it, builds the Electron sources and opens the app. Press Ctrl+C to stop everything it started. A dev server that was already running stays running.

The address comes from `dev.url` in `electron.config.ts`. Change it if your server doesn't use port 5173:

```typescript
dev: {
  url: 'http://localhost:4200', // Angular
},
```

Use the full address. `'auto'`, which the comment in the file mentions, works only with the `dae` command of `@devioarts/electron`.

What happens when you change a file:

| Change | Result |
|---|---|
| Web app | Your dev server reloads it as usual |
| `electron/preload.ts` and its imports | The main window reloads |
| `electron/main.ts`, `electron/user/`, `electron.config.ts` | Electron restarts |
| `capacitor.config.ts`, installed plugins | Run `npx cap-electron sync` |

The dev server gets the environment variable `APP_PLATFORM=electron`, which you can use in its configuration.

## 4. Use a plugin and a desktop feature

```bash
npm install @capacitor/preferences
```

```bash
npx cap-electron sync
```

```typescript
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';

await Preferences.set({ key: 'theme', value: 'dark' });

if (Capacitor.getPlatform() === 'electron') {
  const version = await window.Electron.getAppVersion();
  await window.Electron.dialogs.showMessageBox({ message: `Version ${version}` });
}
```

`window.Electron` exists only in the desktop app, so check the platform in code you share with web and mobile.

Continue with [Plugins](plugins.md) and [window.Electron APIs](electron-desktop-apis.md).

## 5. Package

Replace `assets/icon.png`, then run:

```bash
npx cap-electron build
```

The installers are in `release/`. Read [Packaging, signing and updates](packaging.md) before you give them to users.

## Projects without Vite

`add` takes `webDir` from the Capacitor config and looks for the HTML page in the usual places, so Angular and Create React App need little extra:

- Set `dev.url` to the address of your dev server.
- Make sure the web build copies `public/electron-init.js` to the root of `webDir`. Current Angular projects copy `public/`; older ones need it added to `assets` in `angular.json`.
- If your HTML page is somewhere else, add the script yourself, right after `<body>`.

`cap-electron build` checks the result and fails if the built page doesn't load the script.

## Use the Capacitor CLI

`npx cap-electron` always works. If you prefer the same commands as for iOS and Android, also install the package under the name where the Capacitor CLI looks for Electron:

```bash
npm install --save-dev @capacitor-community/electron@npm:@devioarts/capacitor-electron
```

Keep `@devioarts/capacitor-electron` installed too, because `electron.config.ts` takes types from it. The original `@capacitor-community/electron` uses the same name, so the two can't be installed together. If your project has it, uninstall it and move its `electron/` folder away first.

| Capacitor CLI | Same as |
|---|---|
| `npx cap add electron` | `npx cap-electron add` |
| `npx cap sync electron` | `npx cap-electron sync` |
| `npx cap copy electron` | `npx cap-electron copy` |
| `npx cap update electron` | `npx cap-electron update` |
| `npx cap run electron` | `npx cap-electron run` |
| `npx cap open electron` | `npx cap-electron open` |

What the Capacitor CLI can't do:

- `npx cap build electron` is refused. Package with `npx cap-electron build`, and use `cap-electron` for the other commands too, such as `upgrade` and `kill`.
- Options don't reach Electron. For example, `sync --all` works only with `cap-electron`.
- In an Nx workspace it looks for the commands in the workspace's `package.json` and doesn't find them. Use `cap-electron`.

Without the extra package, the full name works as well: `npx cap add @devioarts/capacitor-electron`.

### Include Electron in `npx cap sync`

Without a platform, `npx cap sync` goes through iOS, Android and web only. If both package names are installed, `add` therefore puts a `capacitor:sync:after` script into the root `package.json`, which also runs `cap-electron sync`. If you installed the second name later, run `npx cap add electron` again: it leaves the existing `electron/` alone and only adds the script.

- It runs once per `npx cap sync`, and also for `npx cap sync web`. `npx cap sync ios` and `npx cap sync android` stay without Electron.
- It only copies and updates files. It never starts the app or the dev server.
- It does nothing if `electron/` or the package is missing.
- If you already have a `capacitor:sync:after` script, `add` keeps it and prints the command to add to yours.

To stop including Electron, delete the script.

## Updating the package

```bash
npm install --save-dev @devioarts/capacitor-electron@latest
```

```bash
npx cap-electron upgrade --all
```

If you [use the Capacitor CLI](#use-the-capacitor-cli), update its package at the same time, so that both names have the same version:

```bash
npm install --save-dev @capacitor-community/electron@npm:@devioarts/capacitor-electron@latest
```

Then run `npm install` in `electron/`, because `--all` can change its dependencies. Your configuration files and `user/` folders are kept.
