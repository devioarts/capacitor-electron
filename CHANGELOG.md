# Changelog

All notable changes to this project are documented here.

Format based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

## [1.0.0] - Unreleased

### Changed — BREAKING
- Linux builds default to `.deb` in new projects. 0.3 projects without an explicit target get `.deb` and AppImage, because installed AppImage apps can only update to another AppImage. Existing builder configs are preserved. `cap-electron add` and `upgrade` report metadata missing for the `.deb`, and `build linux` stops early without it. See [Linux setup](README.md#linux-setup) for package metadata and Ubuntu development.
- **Electron 45** (from 43) in the package, the playground, and generated projects. Existing projects get it with `cap-electron upgrade --all` followed by `npm install` in `electron/`. What it means for apps:
  - macOS 12, 32-bit Windows (`ia32`), and 32-bit ARM Linux (`armv7l`) are no longer supported. Remove those architectures from `electron-builder.config.ts`.
  - Screen capture needs `'display-capture'` in `security.allowedPermissions`, and in `permissions.allowed` for `InAppBrowser.openInWebView()`. `'media'` now covers only camera and microphone.
  - Electron's `clipboard` module is asynchronous, based on `ClipboardItem`, and no longer available in the renderer. Update your own main-process code and plugins that use it; `@capacitor/clipboard` keeps working unchanged.
  - `safeStorage.encryptString()`, `decryptString()`, and `isEncryptionAvailable()` are deprecated and removed in Electron 46; use the async variants in your own code. `window.Electron.secureStorage` already does and still reads existing values.
  - Sandboxed preload scripts no longer have `Buffer`, `setImmediate`, or `require('events' | 'timers' | 'url')`.
  - On Linux, badge counts and window progress bars need a packaged app with `appId` set and a dock or taskbar that supports the LauncherEntry D-Bus API. `cap-electron build` sets up the app side.
- **Stricter defaults** from `@devioarts/electron`. `cap-electron upgrade` tells 0.3 projects which of these apply to them:
  - Camera, screen capture, USB, HID, serial, web notifications and other permissions are denied unless listed in `security.allowedPermissions`, and only the app's own pages get them. `desktopCapture.getSources()` needs `'display-capture'`.
  - `FileViewer` opens local files only from `plugins.fileViewer.allowedDirectories`, which is empty by default. This also applies to `file:` URLs.
  - `Filesystem` calls without `directory` reach only the mapped directories, unless `capacitorPlugins.filesystem.allowAnyPath` is `true`. The same limit and setting apply to `FileTransfer.downloadFile()` and `uploadFile()`.
  - Pages in `InAppBrowser.openInWebView()` and `Browser.open()` can hand over only web, `mailto:` and `tel:` links to the system, plus the schemes in `app.externalWindowAllowedSchemes`.
  - `Filesystem.rmdir()` and `rename()` refuse the home folder, the mapped directories, folders above them and disk roots.
  - Windows opened with `appPath` can't leave the app; links to other sites open in the browser.
  - Programs started through `externalCommands` are stopped when the app quits.
- Generated projects use TypeScript 7 in `electron/package.json` (previously 5). `cap-electron upgrade --all` updates existing projects too; TypeScript 7 no longer has the classic compiler API, so tools in `electron/` that import `typescript` need a version that supports it.
- **Rearchitected as a thin Capacitor adapter over [`@devioarts/electron`](https://github.com/devioarts/electron)**, a new standalone Electron toolkit package. All 27 generic Electron desktop modules previously implemented in `src/template-electron/src/system/static/electron-api/*` (tray, menu, shortcuts, CSP, deep-links, custom protocol, updater, window-state, secure-storage, power-monitor, downloads, print, desktop-capture, auto-launch, native-theme, external-commands, managed windows, session, dialogs, screen, and more) are deleted from this package entirely and now come from `@devioarts/electron`'s `createElectronApp()`/`createElectronBridge()`.
- `window.Electron.*` is now built by `@devioarts/electron` itself. The property names, method signatures, and TypeScript types are **not** guaranteed to match the pre-1.0 shape 1:1 — review `@devioarts/electron`'s own docs when upgrading and update any renderer code calling `window.Electron.*` directly.
- **Electron's own configuration moved out of `capacitor.config.ts` into a plain `electron.config.ts`** at the project root — the same `ElectronConfig` shape a standalone `@devioarts/electron` project uses, imported directly by `electron/main.ts` at build time (no more generated JSON round-trip for it). `capacitor.config.ts` keeps only `appId`/`appName`/`webDir` plus other plugins' declared `configSections`. Two Capacitor-only fields (`capacitorPlugins.preferences`, `app.protocol.capacitorFileAccess`) are added to `ElectronConfig` via TypeScript declaration merging, not a separate config surface.
- **`electron/main.ts` and `electron/preload.ts` are no longer this package's own template files.** They're now sourced *unmodified* from the installed `@devioarts/electron` package's own template at `cap-electron add`/`upgrade` time, then a few extra lines are injected at stable `// @devioarts/capacitor-electron:*` marker comments that template ships — `bootstrapAppIdentity()`, `setCapacitorRuntimeConfig()`, `createCapacitorProtocolFileResolver()` on the main side, `createCapacitorPreloadBridge()` on the preload side (see `src/cli/main-preload-inject.ts`). This eliminates a second, hand-maintained copy of these files that could drift from `@devioarts/electron`'s own template; the injection throws a clear error if `@devioarts/electron` ever changes its template in a way that removes an expected marker.
- **`electron/user/`, `electron/plugins/` (third-party `@devioarts/electron`-native plugins), `electron.config.ts`, and `electron-builder.config.ts` are no longer templated by this package** — `cap-electron add`/`upgrade --all` copy them directly from the installed `@devioarts/electron` package instead, so they never drift out of sync with upstream. Only the Capacitor-specific `electron/capacitor-plugins/{generated,user}/` (renamed from `electron/plugins/{generated,user}/` to avoid colliding with `@devioarts/electron`'s own plugin folders — a *different* plugin system), `electron-init.js`, and `package.json` remain this package's own template.
- `electron-builder.config.ts` moved to the **project root** (not inside `electron/`) and is now a plain `electron-builder` `Configuration` sourced from `@devioarts/electron`'s own template — the automatic icon/asset-copying from `capacitor.config.ts` paths is removed; reference assets by their path from the project root in `electron.config.ts` and add them to `files` in `electron-builder.config.ts`. `cap-electron build` now delegates to `dae build` (`@devioarts/electron`'s own CLI) for bundling + packaging; `electron-builder` (and, if you invoke `dae` directly, `@devioarts/electron`) must be installed as a devDependency at the **project root**, not inside `electron/`.
- `cap-electron sync`/`update` now also runs `dae sync` to regenerate `@devioarts/electron`-native third-party plugins; Capacitor's own plugin auto-discovery (`capacitor.electron.src` + `plugin-settings.js`) is unchanged, just retargeted to `electron/capacitor-plugins/generated/`.
- The Preferences Capacitor plugin shim is now always registered (previously conditionally registered based on `capacitorPlugins.preferences` at module load); each method now checks the setting itself and rejects when disabled. Same effective behavior, different mechanism — required because Preferences' old conditional-registration check ran at module-import time, before Capacitor's own runtime config (loaded from the now-imported `electron.config.ts`) is available.
- The 16 Capacitor plugin shims (App, ActionSheet, Browser+AppLauncher, Clipboard, Device, Dialog, FileTransfer, FileViewer, Filesystem, InAppBrowser, LocalNotifications, Network, Preferences, PrivacyScreen, Toast, plus the config provider) otherwise keep their pre-1.0 implementations, registering through a small Capacitor-flavored `registerPlugin()`/`emitPluginEvent()` (`./main` export) that shares its IPC trust-boundary state with `@devioarts/electron` instead of maintaining an independent one.
- Capacitor's `convertFileSrc()` file-route mapping for `loadMode: 'protocol'` is now implemented via a new `resolveAppProtocolFile` extension point contributed to `@devioarts/electron`'s `setupAppProtocol()`/`createElectronApp()`, rather than a fully separate protocol handler.
- Template scaffolding switched from a packed `template-electron.tar.gz` (extracted via `tar`) to a plain `templates/` directory copied with `fs.cpSync` — the `tar` dependency is removed.
- `@devioarts/capacitor-electron/globals` is removed. `window.Electron` typings now come from `@devioarts/electron`'s own ambient declarations; `cap-electron sync` now injects `/// <reference types="@devioarts/electron" />` instead.
- Added `./main` and `./preload` package exports: `bootstrapAppIdentity`, `setCapacitorRuntimeConfig`/`getCapacitorRuntimeConfig`, `createCapacitorProtocolFileResolver`, `createCapacitorPreloadBridge`, plus the Capacitor plugin-IPC helpers (`registerPlugin`, `emitPluginEvent`, `getMainWindow`, ...).
- `electron/package.json` now depends on `@devioarts/electron` in addition to `@devioarts/capacitor-electron`.

### Changed
- Updated the development toolchain to TypeScript 7 and Vitest 5, replaced ESLint with Oxlint, and refreshed all other dependencies.

### Added
- `cap-electron upgrade` converts 0.3 projects: settings from `plugins.Electron` move to `electron.config.ts` and `electron-builder.config.ts`, old files move to `electron-0.3-backup/`, and installed apps keep their data. See [docs/upgrade-from-0.3.md](docs/upgrade-from-0.3.md).
- The Capacitor CLI can run the platform: `npx cap add|copy|update|sync|run|open electron`, next to `npx cap-electron`. With both package names installed, `add` also includes Electron in plain `npx cap sync`. See [Use the Capacitor CLI](docs/getting-started.md#use-the-capacitor-cli).
- `userDataName` in `electron.config.ts` sets the name of the app's data folder independently of `appName`.
- Capacitor 9 support; Capacitor 8 keeps working (`@capacitor/cli` peer range stays `>=8.0.0`). The playground and tests now use Capacitor 9.
- `LocalNotifications.registerActionTypes()` now shows action buttons and a text reply field, reported through `localNotificationActionPerformed`. See [docs/local-notifications.md](docs/local-notifications.md#action-buttons-and-text-replies) for what each system supports.
- `LocalNotifications.update()`, `cancelAll()`, `getAll()`, `getByIds()` and `removeDeliveredNotificationsById()` (`@capacitor/local-notifications` 8.3+), and a no-op `App.toggleEdgeGestureHandler()` (`@capacitor/app` 9).

### Fixed
- Failed Capacitor plugin calls reach the page with their `code`, `method` and `platform`, not only with the message. A text `code` that a plugin sets on its error is kept instead of being replaced by `UNKNOWN`.
- macOS builds of new and converted projects also create the `.zip` that automatic updates download. Add `'zip'` to `mac.target` in existing `electron-builder.config.ts` files.
- Concurrent downloads of the same URL now keep their own save paths even when the second response arrives first.
- On Windows, quitting Electron during `cap-electron run` or `open` now stops the esbuild watchers and the dev server started by that session.
- `cap-electron run` and `open` ignore identical build output, preventing an extra Electron restart when the first watch build finishes.
- Editing `electron/preload.ts` in development reloads the main window with the new preload while keeping the main process running, as in 0.3.
- `cap-electron upgrade --all` no longer overwrites `electron.config.ts`, `electron-builder.config.ts`, or the name, version, author and other own fields in `electron/package.json`.
- `cap-electron upgrade` adds missing files in subfolders too, such as `electron/user/menu/`; without them the build failed.
- `npm run typecheck` in `electron/` checks the Electron files; it had no tsconfig and only printed the `tsc` help. Existing projects get the fix with `upgrade --all`.
- Secure storage values saved by 0.3 stay readable: the app copies the old file to its new location at the first start.
- `cap-electron add` and `upgrade --all` carry `appId`, `appName` and `webDir` from the Capacitor config into `electron.config.ts` and `electron-builder.config.ts` (previously `com.example.app`, `My App` and `dist`), and set `main` in the root `package.json`, without which packaging failed.
- New projects use `loadMode: 'protocol'`, so web builds with absolute asset paths load in the packaged app.
- `electron/capacitor.config.json` is packaged into the app root, so plugins can read their `configSections` there.
- `cap-electron run` starts Electron from the project root, so relative image paths in `electron.config.ts` resolve.
- Scaffolded `template-electron`/`templates` code is now typechecked as part of `npm run typecheck` and `npm run build` (previously excluded — see AUDIT.md N9), which surfaced and fixed a real type error in `app.setVersion()` usage and an unsound array destructure in the InAppBrowser toolbar layout code.
- Generated projects now get a `typescript` devDependency in `electron/package.json` (previously missing, causing `tsc: command not found` in scaffolded projects — AUDIT.md N9).
- Preferences no longer treat a corrupted or unreadable `preferences.json` as empty and overwrite it on the next write. A corrupted file is kept as `preferences.json.corrupt-<timestamp>`; an unreadable one makes the call reject. File location and format are unchanged.
- `LocalNotifications.schedule()` rejects `schedule.on`, which Electron doesn't support, instead of showing the notification immediately.
- `localNotificationActionPerformed` no longer fires twice for one button press or reply on Windows.
- `Preferences.set()` stores numbers and other non-string values as strings; they were lost at the next start.
- `Device.getId()` no longer replaces the stored id when its file can't be read.
- `Filesystem.rmdir()` with an empty path no longer deletes the whole mapped directory. An empty path without `directory` is rejected.
- `Filesystem.readdir()` no longer fails because of one broken link, and reports a link to a directory as a directory.
- An interrupted `FileTransfer.downloadFile()` no longer replaces the existing file with an incomplete one.
- `ActionSheet.showActions()` no longer reports the first option when the dialog is dismissed: it returns the `CANCEL` option, or `-1` with `canceled: true`.
- `FileViewer.openDocumentFromResources()` works in packaged apps.
- Dialogs and notification clicks use the main window instead of the newest one.
- The page in `InAppBrowser.openInWebView()` ends when its window closes; it kept running, sound included.
- `cap-electron upgrade` keeps a changed `electron/main.ts` or `preload.ts` as `<file>.<timestamp>.bak`, and finishes a 0.3 conversion that stopped after the old files were moved.
- `cap-electron add` removes the unfinished `electron/` when `npm install` fails, so it can be run again.
- `cap-electron run` stops the dev server when the terminal closes, and reads an `electron.config.ts` that imports packages.
- Web builds that don't start from a root `index.html` get `electron-init.js` too (`src/index.html` in Angular, `public/index.html` in Create React App). `cap-electron build` fails when the packaged page doesn't load it; plugins silently used their web versions.
- `cap-electron add` and `upgrade --all` add a neutral `assets/icon.png`. A Windows installer built on macOS without an icon had a corrupted uninstaller.
- `cap-electron update` accepts dependencies with names npm no longer allows, such as `JSONStream`.

### Security
- **BREAKING:** `InAppBrowser.openInWebView()` and `Browser.open()` no longer share the app's main session when `electron.session.partition` is not set; they use their own persistent session (`persist:cap-electron-inappbrowser`). Previously `clearCache`/`clearSessionCache` could wipe the app's own cookies and storage, and `permissions.allowed` also applied to the main window. Apps that relied on sharing cookies or logins between the main window and the embedded browser must pass the login explicitly; existing logins inside the embedded browser are lost once on upgrade.
- `cap-electron kill` no longer passes the project path through a shell (or into PowerShell code on Windows), and matches it literally instead of as a regular expression. It ends only Node, Bun and Electron processes and programs inside the project, not editors or projects whose path starts the same.
- `cap-electron copy` rejects a `webDir` that contains `electron/`, lies inside `electron/app`, or has no `index.html`, before it deletes the previous `electron/app`.
- Pages in `InAppBrowser.openInWebView()` can no longer open local files, network shares or other programs through their links; see the stricter defaults above.
- Untrusted pages get an answer to the preload's synchronous calls instead of freezing.

## [0.3.0] - 2026-07-08

### Added
- Added `window.Electron.externalCommands`, a native-process bridge for configured command aliases with argument validation, stdin support, output events, timeouts, and output-size limits.
- Added Electron 43 support in the package and generated Electron template.
- Added integration coverage for the CLI lifecycle and expanded E2E preparation for real generated Electron apps.
- Added focused tests for external commands, file trust, protocol serving, InAppBrowser behavior, managed windows, secure storage, window state, and renderer initialization.
- Added GitHub funding metadata.

### Changed
- Updated the development toolchain to ESLint 10, TypeScript 6, Electron 43, and refreshed lockfiles.
- Split npm test scripts into `test:unit`, `test:integration`, `test:e2e`, and `test:all` so release checks can target the right level of coverage.
- Improved `serveMode: 'protocol'` behavior, including app protocol diagnostics, CSP handling on protocol responses, and safer app-route resolution.
- Improved `Capacitor.convertFileSrc()` support in protocol mode with mapped Capacitor file roots and configurable file-extension access.
- Expanded InAppBrowser Electron options for window sizing, session partitions, cache/storage clearing, navigation behavior, and permission allowlists.
- Improved managed secondary windows so trusted app routes and untrusted external URLs are handled through separate loading paths.
- Improved local notification scheduling/reporting behavior and window state persistence.
- Refreshed README and feature docs for Electron desktop APIs, filesystem protocol access, InAppBrowser, deep linking, CSP, local notifications, platform support, and window state persistence.

### Fixed
- Fixed protocol-mode serving edge cases that could break absolute asset paths, custom protocol responses, or `Capacitor.convertFileSrc()` URLs.
- Fixed external managed-window handling so custom schemes are delegated to the operating system only when explicitly allowed.
- Fixed renderer initialization and plugin bridge error propagation to reject failed calls consistently.
- Fixed secure storage behavior around hashed key mode and unsupported key listing.
- Fixed E2E and CI setup so generated playground apps are prepared before browser tests run.

### Security
- Hardened protocol-mode file serving by separating trusted app assets from user-writable Capacitor file routes.
- Restricted `convertFileSrc()` protocol access to passive media/font/image files by default, with explicit opt-in for additional extensions or all files.
- Kept untrusted external managed windows isolated from the preload bridge and blocked script/data-style URL schemes.
- Added deny-by-default InAppBrowser permission handling, including custom session partitions.
- Implemented external native commands as an allowlisted, no-shell bridge rather than accepting arbitrary renderer-provided commands.

## [0.2.0] - 2026-06-26

### Added
- Added `cap-electron run` / `open` development workflow with dev-server startup, Electron build/watch, and cleanup handling.
- Added `cap-electron build`, `prepare`, `sync`, and richer update/upgrade helpers for generated Electron projects.
- Added native Electron bridge APIs for dialogs, secure storage, protocols, sessions, downloads, printing, desktop capture, auto launch, native theme, managed windows, screen/display, power monitor, power save blocker, process errors, menus, tray, splash screen, updater, and global shortcuts.
- Added native Capacitor plugin implementations for Browser, Clipboard, Device, File Transfer, File Viewer, InAppBrowser, Network, Preferences, and Privacy Screen.
- Added custom app protocol support for production builds that need web-style absolute asset paths.
- Added a full playground app for manual and automated feature validation.
- Added GitHub issue templates, PR template, CI workflow, lint config, Vitest config, Playwright config, mocks, unit tests, and E2E coverage.
- Added feature documentation for desktop APIs, platform support, menus, InAppBrowser, file transfer, file viewer, privacy screen, network, device, clipboard, power save blocker, and testing.

### Changed
- Reworked the Electron template into separate `capacitor-api`, `electron-api`, and `plugins-api` areas.
- Reworked shared bridge/config types so generated projects and package consumers share the same public contracts.
- Improved package metadata generation and plugin auto-registration for third-party Capacitor plugins.
- Improved Electron builder defaults, icon/splash asset handling, app identity handling, and generated config snapshots.
- Improved documentation across README, architecture, icons, CSP, deep linking, filesystem, preferences, updater, tray/menu, splash, and window-state guides.

### Fixed
- Fixed Windows development launch and process cleanup behavior.
- Fixed native menu, tray, protocol, and filesystem edge cases found through playground and unit testing.
- Fixed update/copy/sync helper behavior around project directory detection and generated files.

### Security
- Enforced context isolation, disabled renderer Node integration, and kept preload wiring controlled by the template.
- Added CSP defaults and documentation for development and production serving modes.
- Added safer URL/protocol handling for browser, app launcher, deep links, and managed windows.
- Added native secure storage backed by Electron `safeStorage`.

## [0.1.1] - 2026-06-15

### Added
- Initial release of Capacitor Electron platform.
- CLI commands: `add`, `copy`, `open`, `update`, `upgrade`, `kill`, and `scripts`.
- Support for Electron 42, Capacitor 8, and Vite 8.
- Built-in plugins: App, Action Sheet, App Menu, Auto Updater, Browser, Dialog, Filesystem, Global Shortcuts, Local Notifications, Preferences, Splash Screen, Toast, Tray Menu, and Window State Persistence.
- Templates: `template-electron` and `template-plugin`.
- IPC bridge between Electron main and renderer through the preload script.
- Configuration through `electron-builder.js`.
- Deep linking, Content Security Policy, icons, and assets support.
