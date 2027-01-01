# Security and permissions

A page in an Electron app can reach the user's files and system through plugins and `window.Electron`. The defaults limit what the page can do. Open only what your app needs.

## Defaults

| Area | Default |
|---|---|
| Node.js in the page | Off. `contextIsolation` and `nodeIntegration` can't be changed. |
| Chromium sandbox | On. Some Linux packages can't use it, see [Linux](packaging.md#linux). |
| Plugins and `window.Electron` | Only your app's own pages can call them |
| Navigation | The main window can't leave your app. `window.open()` and `target="_blank"` are blocked there. |
| Permissions | All denied |
| [Content Security Policy](content-security-policy.md) | Strict in the packaged app, looser in development |
| Local files | Filesystem and File Transfer reach Documents, Downloads, app data and temp. File Viewer reaches none. |
| `convertFileSrc()` | Images, media and fonts only |

## Permissions

Camera, microphone, location and similar web features work only after you allow them:

```typescript
// electron.config.ts
security: {
  allowedPermissions: ['media', 'geolocation'],
},
```

| Feature | Permission |
|---|---|
| Camera and microphone | `'media'` |
| Screen capture, including `window.Electron.desktopCapture` | `'display-capture'` |
| Location | `'geolocation'` |
| Web notifications (`new Notification()`) | `'notifications'` |
| `navigator.clipboard` read, write | `'clipboard-read'`, `'clipboard-sanitized-write'` |
| WebUSB, WebHID, Web Serial | `'usb'`, `'hid'`, `'serial'` |

`@capacitor/local-notifications`, `@capacitor/clipboard` and the matching `window.Electron` features don't need any of these.

The page sees only a general error when something is denied. The terminal running `cap-electron run` names the permission to add.

Pages in `InAppBrowser.openInWebView()` have [their own list](in-app-browser.md#electron-options).

### System permissions on macOS

macOS asks the user separately for the camera, microphone and screen recording. The text in that question comes from `electron-builder.config.ts`:

```typescript
mac: {
  extendInfo: {
    NSCameraUsageDescription: 'The camera is used to scan codes.',
    NSMicrophoneUsageDescription: 'The microphone is used for calls.',
  },
},
```

A signed app with the hardened runtime also needs the matching entitlements, `com.apple.security.device.camera` and `com.apple.security.device.audio-input`. Set your own entitlements file in `mac.entitlements`, and keep the values electron-builder uses by default. We haven't tested this with a signed build.

## Settings that open access

| Setting | What it allows |
|---|---|
| `capacitorPlugins.filesystem.allowAnyPath: true` | The page can read, change and delete any file the user can |
| `app.protocol.capacitorFileAccess: 'all'` | Files from user folders, including scripts, load as part of your app |
| `plugins.fileViewer.allowedDirectories` | Files open in their default app, and programs run |
| `processes.externalCommands` | The page can start the listed programs. Limit their arguments with `allowedArgs`. |
| `app.externalWindowAllowedSchemes`, `app.appLauncherSchemes` | Links can start other apps |
| `security.allowSessionOverrides: true` | The page can change the proxy and user agent |
| `security.csp: false` | No protection from injected scripts |
| `browserWindow.webPreferences.sandbox: false` | The preload script runs outside the sandbox |
| `app.server.host` other than `127.0.0.1` | Other computers can load the app's files |

## Showing other websites

Open them with `InAppBrowser.openInWebView()`, `Browser.open()` or `window.Electron.windows.create({ url })`. These windows don't get plugins or `window.Electron`. InAppBrowser and Browser also keep their cookies apart from your app.

Don't load another website as the page of the main window or in `windows.create({ appPath })`.

## Passwords and tokens

Use [`window.Electron.secureStorage`](electron-desktop-apis.md#secure-storage), which encrypts values with a key kept by the system. Preferences, `localStorage`, files and SQLite aren't encrypted.

On Linux, check `getSelectedStorageBackend()`. Without a system keyring, the protection is weak.

Anything in the web build, `electron.config.ts` or `capacitor.config.ts` is readable by anyone who has the app. Keep server keys on a server.

## Input from outside

Links opened through [deep linking](deep-linking.md) can come from any website. Check the address and ask before doing anything that can't be undone.

## Before a release

- Nothing in `allowedPermissions` and in the settings above that the app doesn't need
- `security.csp` allows only the servers you use
- No secrets in the web build or configuration
- The app is [signed](packaging.md#signing)
- Updates come from an `https` address
- Electron is up to date. Security fixes arrive only with a new build of your app.

Report vulnerabilities in this package as described in the [security policy](../SECURITY.md).
