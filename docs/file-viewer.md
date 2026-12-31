# File Viewer

Electron implementation of `@capacitor/file-viewer`.

Official reference: [Capacitor File Viewer API](https://capacitorjs.com/docs/apis/file-viewer).

```ts
import { FileViewer } from '@capacitor/file-viewer';

await FileViewer.openDocumentFromLocalPath({ path: '/Users/me/file.pdf' });
await FileViewer.openDocumentFromUrl({ url: 'https://example.com/file.pdf' });
```

## Methods

| Method | Electron behavior |
|---|---|
| `openDocumentFromLocalPath({ path })` | Opens an absolute path or `file://` URL with the OS default application. The file must be in an allowed folder, see below. |
| `openDocumentFromResources({ path })` | Opens a file from the packaged web resources directory. A packaged app opens a temporary copy, because other programs can't read inside `app.asar`. |
| `openDocumentFromUrl({ url })` | Opens `http` and `https` URLs in the browser. A `file` URL works like `openDocumentFromLocalPath()`. |
| `previewMediaContentFrom*` | Aliases to the matching document-opening method. |

## Allowed folders

Local files open only from the folders in `electron.config.ts`, subfolders included. None are allowed by default, and the error names the setting.

```ts
plugins: {
  fileViewer: { allowedDirectories: ['documents', 'downloads', '/Users/shared/reports'] },
},
```

Use `'documents'`, `'data'`, `'cache'`, `'temp'`, `'downloads'`, `'desktop'`, `'home'`, or a path (absolute, or relative to the project root). Files saved with `Directory.Data` are in `'data'`. Programs in an allowed folder run when opened, so list only the folders you need. `openDocumentFromResources()` needs no setting.

The upstream mobile plugin has iOS-specific media preview behavior. Electron uses native desktop file associations instead.

Supported on macOS, Windows, and Linux. See [platform-support.md](platform-support.md).
