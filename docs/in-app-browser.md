# InAppBrowser

Electron implementation of `@capacitor/inappbrowser`.

Official references: [Capacitor InAppBrowser API](https://capacitorjs.com/docs/apis/inappbrowser), Electron [BrowserWindow](https://electronjs.org/docs/latest/api/browser-window), and Electron [shell](https://electronjs.org/docs/latest/api/shell).

```bash
npm install @capacitor/inappbrowser
npx cap-electron sync
```

---

## Modes

### `openInExternalBrowser()`

Opens the URL in the user's default browser via Electron `shell.openExternal()`.

```ts
import { InAppBrowser } from '@capacitor/inappbrowser';

await InAppBrowser.openInExternalBrowser({ url: 'https://example.com' });
```

Only `http://` and `https://` URLs are accepted.

### `openInSystemBrowser()`

On mobile, Capacitor maps this to SafariViewController / Android Custom Tabs. Electron does not have that OS layer, so this method also uses `shell.openExternal()`.

The upstream `SystemBrowserOptions` object is accepted for API compatibility but ignored on Electron.

### `openInWebView()`

Opens the URL in an Electron-owned browser window. This mode supports close/load/navigation events and Electron-specific window/session options.

`openInWebView()` is single-instance. Opening a new web view closes the currently active Electron web view first, emits `browserClosed`, and then creates the new window.

```ts
import { DefaultWebViewOptions, InAppBrowser } from '@capacitor/inappbrowser';

await InAppBrowser.openInWebView({
  url: 'https://example.com',
  options: {
    ...DefaultWebViewOptions,
    showToolbar: true,
    showURL: true,
    showNavigationButtons: true,
    electron: {
      window: {
        width: 1000,
        height: 720,
        title: 'Preview',
      },
      session: {
        partition: 'persist:inappbrowser',
      },
      navigation: {
        openExternalLinksInSystemBrowser: true,
      },
    },
  },
});
```

---

## WebView Options

Electron uses these upstream `WebViewOptions`:

| Option | Electron behavior |
|---|---|
| `showToolbar` | Shows/hides the Electron toolbar area |
| `showURL` | Shows/hides the current URL label |
| `closeButtonText` | Text for the close control |
| `toolbarPosition` | `TOP` or `BOTTOM` toolbar placement |
| `showNavigationButtons` | Shows back/forward/reload controls |
| `leftToRight` | Places navigation controls before close |
| `customWebViewUserAgent` | Sets the embedded page user agent |
| `clearCache` | Clears the selected Electron session cache before opening |
| `clearSessionCache` | Clears the selected Electron session's cookies/storage/cache before opening |

Mobile-only `android.*` and `iOS.*` options are accepted but ignored unless they have a direct Electron equivalent above.

---

## Electron Options

Add Electron-only options under `options.electron`. Mobile platforms ignore this unknown key at runtime.

```ts
electron: {
  window?: {
    width?: number;
    height?: number;
    minWidth?: number;
    minHeight?: number;
    maxWidth?: number;
    maxHeight?: number;
    x?: number;
    y?: number;
    center?: boolean;
    title?: string;
    alwaysOnTop?: boolean;
    resizable?: boolean;
    minimizable?: boolean;
    maximizable?: boolean;
    fullscreenable?: boolean;
    closable?: boolean;
    movable?: boolean;
    show?: boolean;
    frame?: boolean;
    autoHideMenuBar?: boolean;
    modal?: boolean;
    backgroundColor?: string;
    opacity?: number;
    fullscreen?: boolean;
    titleBarStyle?: 'default' | 'hidden' | 'hiddenInset';
  };
  session?: {
    partition?: string;
    clearCache?: boolean;
    clearStorage?: boolean;
  };
  navigation?: {
    openExternalLinksInSystemBrowser?: boolean;
  };
  permissions?: {
    allowed?: string[];
  };
}
```

`electron.window` follows the shape of Electron `BrowserWindowConstructorOptions`, but it is sanitized before use. Security-sensitive fields are ignored, including `webPreferences`, `preload`, `nodeIntegration`, `contextIsolation`, `sandbox`, `webSecurity`, `session`, and `partition`.

When `electron.window.modal` is `true`, Capacitor Electron uses the focused app window as the modal parent when one is available.

Without `electron.session.partition`, embedded pages use a persistent session of their own (`persist:cap-electron-inappbrowser`), shared by `InAppBrowser` and `Browser`. It is never the app's main session: cookies and logins are not shared with your app, and `clearCache`, `clearSessionCache`, and `permissions.allowed` cannot affect the main window. Set `partition` to choose a different session.

Embedded pages run with an explicit deny-by-default permission policy. This is
applied to the selected session on every `openInWebView()` call, including
custom partitions created with `electron.session.partition`. If the embedded web
content has a legitimate need for a browser permission, opt in per call:

```ts
await InAppBrowser.openInWebView({
  url: 'https://calls.example.com',
  options: {
    electron: {
      permissions: {
        allowed: ['media'], // camera/microphone
      },
    },
  },
});
```

Use Electron permission names such as `media`, `geolocation`, or
`notifications`. Screen sharing needs `display-capture`; `media` covers only
camera and microphone. Keep the allowlist narrow; permissions not listed are denied.

---

## TypeScript

If your renderer app wants typed `options.electron`, augment `@capacitor/inappbrowser`:

```ts
import '@capacitor/inappbrowser';

declare module '@capacitor/inappbrowser' {
  interface WebViewOptions {
    electron?: {
      window?: { width?: number; height?: number; title?: string };
      session?: { partition?: string };
      navigation?: { openExternalLinksInSystemBrowser?: boolean };
      permissions?: { allowed?: string[] };
    };
  }
}
```

List the options you use; the package doesn't export a type for them.

---

## Events

Events are emitted for `openInWebView()` only.

| Event | Payload | Electron source |
|---|---|---|
| `browserClosed` | none | Window `closed` |
| `browserPageLoaded` | none | Embedded page `did-finish-load` |
| `browserPageNavigationCompleted` | `{ url }` | Embedded page navigation |

Pages in the web view can hand over only `http:`, `https:`, `mailto:` and `tel:` links to the system. Add other schemes, such as `zoommtg`, to `app.externalWindowAllowedSchemes` in `electron.config.ts`; the same list applies to windows opened with `windows.create({ url })`. The window closes when its page calls `window.close()`.

`openInExternalBrowser()` and `openInSystemBrowser()` use `shell.openExternal()`, so Electron cannot observe page load or close events for them.

---

## Supported operating systems

All three modes are supported on macOS, Windows, and Linux for `http://` and `https://` URLs. OS-specific behavior comes from Electron `BrowserWindow` and `shell.openExternal()`; see [platform-support.md](platform-support.md).
