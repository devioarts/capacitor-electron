# File Transfer

Electron implementation of `@capacitor/file-transfer`.

Official reference: [Capacitor File Transfer API](https://capacitorjs.com/docs/apis/file-transfer).

```ts
import { FileTransfer } from '@capacitor/file-transfer';
import { Filesystem, Directory } from '@capacitor/filesystem';

const file = await Filesystem.getUri({
  directory: Directory.Cache,
  path: 'download.html',
});

await FileTransfer.downloadFile({
  url: 'https://example.com/',
  path: file.uri,
  progress: true,
});
```

## Methods

| Method | Notes |
|---|---|
| `downloadFile(options)` | Supports `url`, `path`, `headers`, `params`, `method`, `progress`, and `disableRedirects`. |
| `uploadFile(options)` | Sends the file as the request body, not as a multipart form. Defaults to `POST` and `application/octet-stream`; set `mimeType` or a `Content-Type` header to change the type. `chunkedMode` and `fileKey` are ignored. |
| `addListener('progress', cb)` | Receives `{ type, url, bytes, contentLength, lengthComputable }`. Downloads report continuously, uploads only at the start and the end. |

`path` is an absolute path or `file://` URL in one of the [mapped directories](filesystem.md): Documents, Downloads, app data or temp. `Filesystem.getUri()` returns such a path. Any other path is rejected before the transfer starts, unless you allow it in `electron.config.ts`:

```typescript
capacitorPlugins: { filesystem: { allowAnyPath: true } },
```

The setting is shared with `@capacitor/filesystem`. Turn it on when your app transfers files the user picks in a system dialog.

A download is written to a temporary `.part` file next to the target and replaces the target only when it is complete.

Supported on macOS, Windows, and Linux. See [platform-support.md](platform-support.md).
