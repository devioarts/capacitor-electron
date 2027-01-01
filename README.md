# @devioarts/capacitor-electron

Adds Electron as a platform to a Capacitor app. You get a CLI (`cap-electron`) for creating, running and packaging the desktop app, native implementations of 16 `@capacitor/*` plugins, and the `window.Electron` bridge for desktop-only features.

The package is a thin Capacitor adapter over [`@devioarts/electron`](https://github.com/devioarts/electron), which provides the general Electron features: windows, menus, tray, updater, secure storage and more.

> **1.0.0 is not on npm yet.** Until it is published, `npm install` gives you 0.3, which works differently from this documentation.

> **Upgrading from 0.3?** 1.0 has a new project layout and stricter defaults. Follow [Upgrading from 0.3](docs/upgrade-from-0.3.md).

This is an early-stage project. [Bug reports and feedback](https://github.com/devioarts/capacitor-electron/issues) are welcome.

## Requirements

- Node.js 24 or later
- Capacitor 8 or later
- macOS 13 or later, 64-bit Windows, or 64-bit Linux to run the finished app (Electron 45)

## Quick start

In an existing Capacitor project with a `dev` and a `build` script:

```bash
npm install --save-dev @devioarts/capacitor-electron electron-builder@^26.18.1
```

```bash
npx cap-electron add
```

```bash
npx cap-electron run
```

`npx cap add electron`, as with iOS and Android, works too after [one more install](docs/getting-started.md#use-the-capacitor-cli).

[Getting started](docs/getting-started.md) explains each step, the created files and projects that don't use Vite.

## Documentation

**Guides**

| Guide | What it covers |
|---|---|
| [Getting started](docs/getting-started.md) | Installation, the first app, project files, daily work |
| [Configuration](docs/configuration.md) | Which setting belongs in which file, Capacitor-only options |
| [Plugins](docs/plugins.md) | Built-in plugins and how they differ from web and mobile |
| [Third-party plugins](docs/third-party-plugins.md) | SQLite and other Capacitor plugins |
| [Security and permissions](docs/security.md) | Defaults, camera and other permissions, what to check before a release |
| [Packaging, signing and updates](docs/packaging.md) | Installers for macOS, Windows and Linux |
| [Troubleshooting](docs/troubleshooting.md) | Common problems and their fixes |
| [Upgrading from 0.3](docs/upgrade-from-0.3.md) | Converting a project and keeping user data |

**Plugins**

[Action Sheet](docs/action-sheet.md) · [App](docs/app.md) · [Browser and App Launcher](docs/browser.md) · [Clipboard](docs/clipboard.md) · [Device](docs/device.md) · [Dialog](docs/dialog.md) · [File Transfer](docs/file-transfer.md) · [File Viewer](docs/file-viewer.md) · [Filesystem](docs/filesystem.md) · [InAppBrowser](docs/in-app-browser.md) · [Local Notifications](docs/local-notifications.md) · [Network](docs/network.md) · [Preferences](docs/preferences.md) · [Privacy Screen](docs/privacy-screen.md) · [Toast](docs/toast.md)

**Desktop features**

[`window.Electron` APIs](docs/electron-desktop-apis.md) · [Auto-updater](docs/auto-updater.md) · [Content Security Policy](docs/content-security-policy.md) · [Deep linking](docs/deep-linking.md) · [Global shortcuts](docs/global-shortcuts.md) · [Icons](docs/icons.md) · [Menus](docs/menus.md) · [Power save blocker](docs/power-save-blocker.md) · [Splash screen](docs/splash-screen.md) · [Tray](docs/tray-menu.md) · [Window state](docs/window-state-persistence.md) · [Support by operating system](docs/platform-support.md)

**Writing plugins and contributing**

[Add Electron to a Capacitor plugin package](ELECTRON_PLUGIN_GUIDE.md) · [Write a plugin inside your app](docs/electron-plugin-guide.md) · [Architecture](docs/architecture.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Security policy](SECURITY.md)

## Commands

Run the commands from the project root with `npx cap-electron <command>`.

| Command | Description |
|---|---|
| `add` | Creates `electron/` and the configuration files, then runs `update` and `copy`. Does nothing if `electron/` exists. |
| `run`, `open` | Starts the web dev server if it isn't running, builds the Electron sources and launches the app. Restarts or reloads it when they change. |
| `sync` | Runs `copy`, then `update`. Run it after you install or remove a Capacitor plugin or change `capacitor.config.ts`. |
| `sync --all` | Also copies the version, author and other package details from the root `package.json` to `electron/package.json`. |
| `copy` | Copies the web build (`webDir`) to `electron/app/`. |
| `update` | Registers installed plugins, writes `electron/capacitor.config.json`, and adds `electron-init.js` and the `window.Electron` types to the project. |
| `build [mac\|win\|linux]` | Builds the web app and packages installers into `release/`. Without an argument it builds for the current system. |
| `prepare` | Only compiles the Electron sources in `electron/`. |
| `scripts` | Adds `electron:sync`, `electron:copy` and `electron:open` to the root `package.json`. |
| `kill` | Ends leftover Node, Bun and Electron processes of this project. |
| `upgrade`, `restore` | Updates the system files after a new package version. Converts 0.3 projects. |
| `upgrade --all` | Also refreshes `tsconfig.electron.json`, merges the template's dependencies and scripts into `electron/package.json`, and creates missing configuration files. |

`add`, `copy`, `update`, `sync`, `run` and `open` also work as `npx cap <command> electron` if you [set it up](docs/getting-started.md#use-the-capacitor-cli). Plain `npx cap sync` leaves Electron out unless you add the script described there.

`kill` matches processes whose command line contains the project path, and programs started from inside the project. Another Node tool started with that path ends too.

## Linux setup

`cap-electron build linux` needs `homepage` and an author with an email address in the root `package.json`. It creates a `.deb`; see [Linux packages](docs/packaging.md#linux) for the AppImage and its limits.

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

## License

[MIT](LICENSE)
