# Upgrading from 0.3

`cap-electron upgrade` converts a 0.3 project to the 1.0 layout. It moves the settings and keeps the data of installed apps readable. Your own code in `electron/src/user/` has to be moved by hand.

Commit your project first, so you can review what changed.

> 1.0.0 is not on npm yet. Until it is published, `@latest` installs 0.3 and there is nothing to convert.

```bash
npm install --save-dev @devioarts/capacitor-electron@latest
npx cap-electron upgrade
```

If the command stops, for example because `npm install` failed, fix the problem and run it again. It continues where it stopped.

## What the command does

- Converts `plugins.Electron` from the Capacitor config into `electron.config.ts`, and `plugins.Electron.builder` together with the 0.3 packaging defaults into `electron-builder.config.ts`. Existing files with these names are kept.
- Updates `type`, `main`, scripts and dependencies in `electron/package.json` and runs `npm install` there. Other fields stay as they are.
- Moves `main.ts`, `preload.ts`, `src/`, `electron-builder.js` and `tsconfig.json` from `electron/` to `electron-0.3-backup/`. Delete that folder when you no longer need it.
- Replaces the removed `@devioarts/capacitor-electron/globals` type reference.
- Prints what is left to do in your project.

## Linux packages

0.3 built an AppImage by default. An installed AppImage can only update to another AppImage, so projects without an explicit Linux target now build both `.deb` and AppImage. Publish both with `latest-linux.yml` and `latest-linux-arm64.yml` from the same build. Explicit targets and existing builder files stay as they are; if you remove AppImage, its users stop getting updates.

Users who switch from the AppImage to the `.deb` keep their data, because both use the same data folder.

An AppImage needs `libfuse.so.2`, which Ubuntu 26.04 doesn't install by default. Without it the app doesn't start until the user installs the library or sets `APPIMAGE_EXTRACT_AND_RUN=1`. The `.deb` doesn't need it.

The `.deb` needs `homepage` and an author with an email address in the root `package.json`. `upgrade` lists what is missing. See [Linux setup](../README.md#linux-setup).

## Finish by hand

1. Remove `plugins.Electron` and the import from `./electron/src` from the Capacitor config. They are no longer used.
2. Install `electron-builder` in the project root: `npm install --save-dev electron-builder@^26.18.1`. If the root `package.json` lists `electron`, update it to the version the command prints.
3. Check the version in the root `package.json`. 0.3 packaged the version from `electron/package.json`, 1.0 packages the root one. If it is not higher than your last release, installed apps won't update.
4. Import `window.Electron` types from `@devioarts/electron` instead of `@devioarts/capacitor-electron`.
5. If the Capacitor config reads `process.env`, remove secrets from the two new files. They contain the values from the moment of the upgrade.
6. Check the stricter defaults below.
7. Move your own code, see below.

Icons from `electron/assets/` are kept. If one is missing, the command adds a neutral `assets/icon.png`; replace it with your own.

`cap-electron build` now writes to `release/` in the project root.

The build fails while the page in your web build doesn't load `electron-init.js`, because plugins would silently use their web versions. `cap-electron sync` adds the script to `index.html`, `src/index.html` or `public/index.html`. If your project starts from another page, add `<script src="electron-init.js"></script>` right after `<body>` and make sure the build copies `public/electron-init.js`.

**Windows apps built on macOS without an icon:** the 0.3 installer contains a broken uninstaller, so 1.0 can't update such an app. Users have to remove the old version by hand first, then install the new one. Don't delete the app's data folder.

## Stricter defaults

1.0 allows less until you turn it on in `electron.config.ts`. The command prints the lines that apply to your project.

| Your app uses | What to do |
|---|---|
| `window.Electron.desktopCapture` | Add `'display-capture'` to `security.allowedPermissions` |
| WebUSB, WebHID, Web Serial | Add `'usb'`, `'hid'` or `'serial'` to `security.allowedPermissions` |
| `new Notification()`, `Notification.permission` | Add `'notifications'` to `security.allowedPermissions`. `@capacitor/local-notifications` needs nothing. |
| `@capacitor/file-viewer` with local files | List the folders in `plugins.fileViewer.allowedDirectories`, for example `['documents', 'downloads']` |
| `Filesystem` with full paths and no `directory` | Only paths in Documents, Downloads, app data and temp work. For others, such as files from a dialog, set `capacitorPlugins.filesystem.allowAnyPath: true` |
| `FileTransfer` with paths outside Documents, Downloads, app data and temp | Use `Filesystem.getUri()` for the path, or set `capacitorPlugins.filesystem.allowAnyPath: true` |
| InAppBrowser or Browser pages that open other apps | List the schemes in `app.externalWindowAllowedSchemes`. Web, `mailto:` and `tel:` links always work. |
| `LocalNotifications` with `schedule.on` | Use `schedule.at` or `schedule.every`; `on` is rejected |
| `externalCommands` | Programs still running are stopped when the app quits |
| Windows opened with `appPath` | Links to other sites open in the browser |
| `Filesystem.rmdir()` | Deletes what is inside a directory, never the whole `Directory.Data`, `Directory.Documents`, the home folder or a disk |

## Moving your own code

The files in `electron-0.3-backup/src/user/` have a counterpart in `electron/`. Skip the ones you never changed.

| 0.3 | 1.0 | What changes |
|---|---|---|
| `src/user/main-user.ts` | `user/main-user.ts` | `onReady(getWin)` is now `onReady({ mainWindow })` |
| `src/user/shortcuts.ts` | `user/shortcuts.ts` | Import `GlobalShortcutDef` from `@devioarts/electron/main` |
| `src/user/menu/*.ts` | `user/menu/*.ts` | Import the menu types from `@devioarts/electron/main` |
| `src/user/plugins-main-user.ts` | `capacitor-plugins/user/main.ts` | Import `registerPlugin` from `@devioarts/capacitor-electron/main` |
| `src/user/plugins-preload-user.ts` | `capacitor-plugins/user/preload.ts` | Nothing |

Changes made directly in `electron/main.ts` or `electron/preload.ts` belong in a [plugin](electron-plugin-guide.md) or in `user/main-user.ts`. Put IPC handlers in a plugin, because `onReady()` runs after the page has loaded. `upgrade` replaces both files and keeps a changed version as `<file>.<timestamp>.bak`.

## Data of installed apps

These values keep the data of installed apps readable. Don't change them in an upgraded app:

| Setting in `electron.config.ts` | Why |
|---|---|
| `userDataName` | Folder with all app data: SQLite, Preferences, files, localStorage. 0.3 named it after `electron/package.json`, 1.0 uses `appName` by default. |
| `app.loadMode`, `app.protocol.scheme` | localStorage and IndexedDB belong to the page address, which depends on these. |
| `appId` | Part of the Preferences path and of hashed secure storage keys. |
| `appName` | macOS stores the secure storage encryption key under this name. |

Secure storage moved from `CapacitorStorage/secure-storage.json` to `secure-storage.json` in the same folder. The app copies the old file at the first start and leaves the original in place.

If you created a new `electron/` folder instead of running `upgrade`, set `userDataName` to the old folder name yourself.

On macOS, the Keychain ties the encryption key to the app's signature. Release the new version with the same signing identity as the old one. Unsigned builds have a different signature every time, so macOS asks for the login password when a new build reads old secure storage values.
