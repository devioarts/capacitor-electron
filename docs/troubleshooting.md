# Troubleshooting

Start with the messages in the terminal running `npx cap-electron run` and in DevTools, which open with the app in development.

## Installation

**`cap-electron add` says the platform already exists.** `electron/` is already there. Use `npx cap-electron upgrade --all` to add missing files. To start over, move the folder away first, because `electron/user/` and `electron/capacitor-plugins/user/` contain your code.

**`npm install failed in electron/`.** `add` removes the unfinished folder. Fix the problem npm printed and run the command again.

**`npx cap add electron` does nothing or doesn't find the platform.** The Capacitor CLI needs [one more package name](getting-started.md#use-the-capacitor-cli). Without it, the CLI can find the `electron` package itself and end without a message. Or use `npx cap-electron add`.

## Starting the app

**`Timed out waiting for dev server`.** `dev.url` in `electron.config.ts` doesn't match the address your dev server prints, or the server took longer than 60 seconds. Use a full address, not `'auto'`. To make Vite fail instead of choosing another port, set `server.strictPort: true`.

**The app shows a different project.** Another dev server is using the port. Stop it, or give this project its own port in both the dev server and `dev.url`.

**The dev server doesn't start.** The root `package.json` needs a script named `dev`.

**The app closes right after it starts.** The installed version or another copy is probably running. Both use the same data folder and only one can run. Quit the other one.

**Old processes stay running.** Run `npx cap-electron kill`.

**Sandbox error on Ubuntu.** See [Development on Ubuntu](../README.md#development-on-ubuntu).

## Plugins

**A plugin behaves as in a browser, or data is missing.** The page probably doesn't load `electron-init.js`. Run this in DevTools:

```js
window.Capacitor.PluginHeaders?.map((plugin) => plugin.name)
```

If the list is missing, run `npx cap-electron sync` and check that `<script src="/electron-init.js"></script>` is right after `<body>` in your HTML page.

**A third-party plugin isn't in the list.** See [Installing a supported plugin](third-party-plugins.md#installing-a-supported-plugin).

**`"..." plugin is not implemented on electron`.** The plugin has no Electron or web version, or you haven't run `npx cap-electron sync` since installing it.

**A plugin works in development but not in the packaged app.** Move it to `dependencies` in the root `package.json`.

**`... is outside the Filesystem directories`.** Full paths work only in Documents, Downloads, app data and temp. See [Directory mapping](filesystem.md#directory-mapping).

**Scheduled notifications don't appear after a restart.** They exist only while the app runs. Save your schedule and create it again at startup.

**Notification buttons are missing on macOS.** They need a signed app and the alert style. See [Action buttons](local-notifications.md#action-buttons-and-text-replies).

## Blocked features

**Camera, microphone, location or screen capture is denied.** The terminal names the permission to add. See [Permissions](security.md#permissions).

**Requests to your server work in development but not in the packaged app.** The console shows a Content Security Policy error. Add the server to `connect-src`, see [Content Security Policy](content-security-policy.md). Your server may also have to allow the app's origin, `capacitor-electron://localhost` in new projects, in its CORS settings.

**Links don't open.** The main window blocks other sites and new windows. Use `Browser.open()`, or `AppLauncher.openUrl()` for the user's browser.

## Packaging

### Don't release this build

The built page doesn't load `electron-init.js`, so plugins would use their web versions. Check that:

- the HTML page your web build starts from contains the script right after `<body>`
- the web build copies `public/electron-init.js`
- with `loadMode: 'file'`, the tag is `<script src="electron-init.js"></script>`, without a slash

Then build again.

**`electron-builder not found`.** Install it in the project root, not in `electron/`.

**`Cannot compute electron version from installed node modules`.** With pnpm, Electron has to be installed in the project root too, see [Install](getting-started.md#1-install).

**The Linux build asks for `homepage` or an email.** Add them to the root `package.json`, see [Before the first build](packaging.md#before-the-first-build).

**The packaged app shows an empty window.** Check that `app.distDir` in `electron.config.ts` and `files` in `electron-builder.config.ts` contain your `webDir`. With `loadMode: 'file'`, the web build needs relative paths.

**The installer is several hundred MB larger than expected.** Move `@devioarts/capacitor-electron`, `electron` and `electron-builder` from `dependencies` to `devDependencies`.

**Windows still shows the old icon.** See [Windows icon cache](icons.md#windows-icon-cache).

## Updates and data

**Nothing happens after `checkForUpdate()`.** The updater works only in the packaged app with `autoUpdater.enabled: true`. Listen to the `error` event, because the method itself doesn't report failed checks.

**Updates fail on macOS.** The app must be signed and the release must contain the `.zip` and `latest-mac.yml`. See [Updates](packaging.md#updates).

**User data is gone after an update.** The app is probably looking in another place. Check whether `appName`, `userDataName`, `appId`, `loadMode` or `protocol.scheme` changed since the last release, and change it back. The old data is still on the disk. See [App data folder](configuration.md#app-data-folder).

**macOS asks for a password to the Keychain.** The app reads secure storage written by a build with another signature. This is normal for unsigned test builds.

## Reporting a problem

[Open an issue](https://github.com/devioarts/capacitor-electron/issues) with the package version, operating system, Electron version, terminal output and the smallest project that shows the problem. Report security problems [privately](../SECURITY.md).
