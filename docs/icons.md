# Icons

There are two separate icon concepts in a packaged Electron app:

| | **Window icon** | **App bundle icon** |
|---|---|---|
| Where it appears | Title bar, taskbar (Windows/Linux), macOS Dock at runtime | OS file explorer, installer, Start Menu, Finder, `.exe`/`.app` file |
| How to configure | `browserWindow.icon` in `electron.config.ts` | `assets/icon.png`, set as `icon` in `electron-builder.config.ts` |
| Format | Any image (PNG recommended) | PNG 512×512 minimum, 1024×1024 recommended; optional `.icns`/`.ico` overrides |

---

## Window icon (`browserWindow.icon`)

```typescript
// electron.config.ts
browserWindow: {
  icon: 'assets/icon.png',
},
```

Image paths are relative to the project root. The packaged app contains everything in `assets/`; if
your images are elsewhere, add their folder to `files` in `electron-builder.config.ts`.

**Platform behavior:**
- **Windows** — shown in the window title bar and taskbar button
- **Linux** — shown in the window title bar and taskbar button
- **macOS** — updates the Dock icon at runtime via `app.dock.setIcon()`; has no effect on the `.app` bundle icon in Finder

---

## App bundle icon (`electron-builder.config.ts`)

The bundle icon (shown in Finder, Explorer, the installer, and the `.exe`/`.app` file itself)
is configured via electron-builder, not at runtime. `cap-electron add` creates a neutral
`assets/icon.png`; replace it with your own (minimum 512×512, recommended **1024×1024**).
electron-builder converts it to the format each platform needs.

To use another file, set `icon` in `electron-builder.config.ts`, at the top level or under
`mac` (`.icns`), `win` (`.ico`), or `linux`.

Don't set a separate `nsis.uninstallerIcon` when you build the Windows installer on macOS: the uninstaller would be corrupted and users could not uninstall or update the app.

If Windows still shows the Electron icon, check that `win.signAndEditExecutable` is not `false`:
that option also stops electron-builder from writing the icon and metadata into the `.exe`.

For deterministic Windows output, you can also set `win.icon` to a real multi-size `.ico`.
Recommended embedded sizes: 16, 24, 32, 48, 64, 128, and 256 px.

---

## Windows icon cache

After changing the `.exe` icon, Windows may still show the old icon due to the icon cache.
To force a refresh run in PowerShell (no admin needed):

```powershell
ie4uinit.exe -show
```

Or log out and back in.
