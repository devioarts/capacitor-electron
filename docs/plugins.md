# Plugins

Install a Capacitor plugin as usual, then run `npx cap-electron sync`. The plugins below have a native Electron implementation in this package and need no other setup, except where the table says so.

For plugins that aren't listed, see [Third-party plugins](third-party-plugins.md).

## Detecting Electron

```typescript
import { Capacitor } from '@capacitor/core';

Capacitor.getPlatform();       // 'electron'
Capacitor.isNativePlatform();  // true, also on iOS and Android
```

Code that treats every native platform as a phone needs a check for `'electron'`.

## Differences from web and mobile

| Plugin | On Electron | Setting |
|---|---|---|
| [Action Sheet](action-sheet.md) | Native message box. Destructive options get a `⚠` prefix instead of red text. | |
| [App](app.md) | `appStateChange`, `resume` and `pause` follow window focus, not background state. Back button and gestures do nothing. | `app.deepLinkingScheme` for `appUrlOpen` |
| [App Launcher](browser.md) | `canOpenUrl()` says whether your app may open the address, not whether an app for it is installed. | `app.appLauncherSchemes` for anything but web addresses |
| [Browser](browser.md) | Opens a window of your app instead of a system browser tab. | |
| [Clipboard](clipboard.md) | Text, addresses and images. | |
| [Device](device.md) | `getBatteryInfo()` returns an empty object. Linux reports `operatingSystem: 'unknown'`. | |
| [Dialog](dialog.md) | `prompt()` isn't available and always returns `cancelled: true`. Build your own input in HTML. | |
| [File Transfer](file-transfer.md) | Uploads send the file as the request body, not as a multipart form. Upload progress is reported only at the start and the end. | `capacitorPlugins.filesystem.allowAnyPath` for other folders |
| [File Viewer](file-viewer.md) | Opens the file in the system's default app. Local files are refused until you allow their folder. | `plugins.fileViewer.allowedDirectories` |
| [Filesystem](filesystem.md) | Real folders of the user. Full paths work only inside the mapped folders. `readFileInChunks()` isn't available. | `capacitorPlugins.filesystem.allowAnyPath` for other folders |
| [InAppBrowser](in-app-browser.md) | `openInWebView()` opens a separate window. Extra options are under `options.electron`. | `app.externalWindowAllowedSchemes` for links to other apps |
| [Local Notifications](local-notifications.md) | Scheduled notifications exist only while the app runs. `schedule.on` is rejected. Permission is always `granted`, even if the user turned notifications off in the system. | |
| [Network](network.md) | Connection type is `unknown` or `none`. Changes are noticed within 10 seconds. | |
| [Preferences](preferences.md) | Stored in a JSON file. `group` is ignored. | `capacitorPlugins.preferences: false` for `localStorage` |
| [Privacy Screen](privacy-screen.md) | Asks the system to hide the windows from screen capture. The result depends on the system. | |
| [Toast](toast.md) | Shown as a system notification. `position` is ignored. | |

[Platform support](platform-support.md) lists each method by operating system.

## Errors

Plugin methods reject with an `Error` that has a `message` and a `code`, as on mobile, so the same `try`/`catch` works on every platform. On Electron it also has `method` and `platform`.

A plugin can set its own `code`. Without one, the code is `UNKNOWN`. The built-in plugins above don't set the codes that their iOS and Android versions use, such as those of `@capacitor/filesystem`, so don't compare these in shared code. `INVALID_PARAMS` means that the options weren't an object, `FORBIDDEN` that the call came from a page outside your app.

When a plugin has no Electron or web implementation, Capacitor itself rejects, with the code `UNIMPLEMENTED`.

## Plugins and `window.Electron`

Some features exist in both places. Use the Capacitor plugin in code you share with mobile, and [`window.Electron`](electron-desktop-apis.md) for features only the desktop has.

The `plugins` section of `electron.config.ts` turns on the separate plugins of `@devioarts/electron`, such as `window.Electron.Filesystem`. The Capacitor plugins don't need it. The one exception is `plugins.fileViewer.allowedDirectories`, which `@capacitor/file-viewer` uses too.

## Writing your own

- [Write a plugin inside your app](electron-plugin-guide.md)
- [Add Electron to a Capacitor plugin package](../ELECTRON_PLUGIN_GUIDE.md)
