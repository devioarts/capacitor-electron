# Feature Testing Tracker

> Version: **1.0.0 (unreleased)** | Updated: 2027-01-01

## How to test

Run everything from the repository root. `@devioarts/electron` is linked from `../../github/electron`; build it there first (`npm run build`), because the tests use its `dist/`.

| What | Command | Notes |
|---|---|---|
| Lint, types | `npm run lint`, `npm run typecheck` | |
| Unit | `npm run test:unit` | |
| Integration | `npm run test:integration` | Builds first, then runs the real CLI in temporary projects |
| E2E | `npm run test:e2e -- --trace off` | Prepares the playground, uses port 5183, opens windows. If the preparation fails, the result is not valid. |
| By hand | `npx cap-electron run` in `playground/` | Follow the tables below |

### Packaged app

1. Start `npx tsx tests/local-registry.ts`. It serves both unpublished packages and prints `npm_config_userconfig`; set that variable for the `npm` and `cap-electron` commands below.
2. Create a Capacitor project outside the repository with `index.html` and a `build` script in the root. Install `@devioarts/capacitor-electron`, `electron-builder` and the plugins to test, then run `npx cap-electron add`.
3. Run `npx cap-electron build`. For an unsigned macOS build set `CSC_IDENTITY_AUTO_DISCOVERY=false` and `mac.identity: null`.
4. Start the app twice: the first run writes data, the second one must read it. Use text with diacritics. On macOS, `--use-mock-keychain` avoids the Keychain prompt.

Test both `loadMode: 'protocol'` and `'file'`, and Capacitor 8 and 9.

### Conversion from 0.3

1. Create and package a project with `@devioarts/capacitor-electron@0.3.0`, start it and store data: SQLite, Preferences, secure storage, files, localStorage, IndexedDB. SQLite must also be installed in `electron/`.
2. Install 1.0, run `npx cap-electron upgrade`, do the steps it prints and package again.
3. Start the new app with the same user data. All values must still be there.

### Windows and Linux

Use a clean system or a virtual machine with a snapshot. Install the packaged app, run the checks above, restart the app, update it and uninstall it. Test buttons, replies and clicks on notifications by hand; each must be reported once.

## How to record results

- Add automated and packaged-app results to the 1.0 status below, with the date, both commits, the system and architecture.
- Record single features in the tables further down, using the legend. Write what differs into the cell or Notes.
- Use ✅ only for what you ran on that system. Keep everything else in "Not tested yet".
- After a fix, leave ⚠️ until it is tested again on the system where the problem appeared.
- Put user-visible changes into `CHANGELOG.md` and the matching file in `docs/`.

## 1.0 status

2026-12-31, commit 3af1b5e with `@devioarts/electron` 3f78388, unless noted.

| Check | macOS (Apple Silicon) | Windows 11 ARM (VM) | Ubuntu 26.04 ARM (VM) |
|---|---|---|---|
| Unit, integration and E2E tests | ✅ 276 / 20 / 25 with the local download fix | ⚠️ 275 / 18 / 24 passed with a preparation workaround | ⚠️ 276 / 20 / 22 passed, 2 E2E failures |
| Packaged app installs and starts | ✅ Capacitor 8 and 9, unpacked app ¹ | ✅ | ✅ |
| SQLite, Preferences, secure storage and files after a restart | ✅ ¹ | ✅ | ✅ |
| Conversion from 0.3 with data | ✅ ¹ | ✅ | ✅ |
| `cap-electron kill` | ✅ integration test | ✅ | ✅ |
| `Filesystem` limits, `schedule.on` rejected | ✅ unit tests | ✅ | ✅ |
| Notifications with buttons | ✅ earlier commit | ✅ once per press ² | ✅ |
| Text reply in a notification | ✅ earlier commit | ✅ once with the entered text ² | — |
| Click on the notification body | 🧪 | ✅ once ² | ✅ once per API |
| Tray, badge count and progress on the icon | 🧪 not repeated for 1.0 | ✅ tray and progress; Electron has no badge count on Windows | ✅ |
| Installer: clean install, update, reinstall, uninstall | 🧪 | ✅ arm64; x64 installs and starts on ARM | ✅ .deb, local test app |
| `cap-electron run` from a path with a space | ✅ Angular on port 5183 | ✅ | ✅ with versioned Electron |
| Window position after a restart | ✅ Angular app, see below | ✅ | ⚠️ only the size is restored, probably a Wayland limit |

¹ Checked at a40b875, before the last changes to `Filesystem` paths, InAppBrowser links and `schedule.on`.

² On 2026-12-31, the packaged playground (`11bf145` with `@devioarts/electron` `8460723`, Electron 45.8.3) passed all six checks on Windows 11 build 26200 in an ARM64 VM. Each action produced one event, with a further 3 seconds checked for duplicates.

| API | Button | Reply | Body click |
|---|---|---|---|
| `LocalNotifications` | `ano` from Notification Center | `odpoved` with `inputValue` equal to `testln` | `tap` |
| `window.Electron.notifications` | `action` with index 1 | `reply` with `testen` | `click` |

On 2026-12-31, lint, typecheck and all three suites passed on macOS 27.3 arm64 at `eea0474` with `@devioarts/electron` `46cc370`. The local Filesystem test checked the empty path with `resolveRemovablePath` directly, without calling `rmdir`.

### Linux packages for 0.3 projects on 2027-01-01

Changes on `e6781ad` with `@devioarts/electron` `0e4ca61`, macOS 27.3 arm64. Lint, typecheck, 278 unit, 20 integration and 25 E2E tests passed. Two real 0.3.0 projects were converted with `cap-electron upgrade`, one in file mode with these commits and one in protocol mode with `@devioarts/electron` `f68b8c7`. Both packaged 1.0 apps read their SQLite, Preferences, secure storage, files, localStorage and IndexedDB data. `upgrade` named the missing homepage and the AppImage notes. `cap-electron build linux` stopped without a homepage and, with one, created `.deb` and AppImage for x64 and arm64. `latest-linux.yml` and `latest-linux-arm64.yml` listed both types. Both AppImages contained `app-update.yml` and no `package-type` file, which would make them update as a `.deb`.

On the Ubuntu 26.04 ARM64 VM, `0c86756` with `@devioarts/electron` `0e4ca61` and a local feed:

- An installed 0.3.0 AppImage updated to 1.0.0 and then to 1.0.1. Each time it downloaded the AppImage restarted by itself and kept its data.
- The AppImage started without the sandbox, the bridge answered and the warning was logged once. Its desktop entry has `Exec=AppRun %U`.
- The `.deb` ran with the sandbox (Seccomp 2) and updated to the `.deb` 1.0.1 from the same feed after system authorization.

The AppImage runs used `APPIMAGE_EXTRACT_AND_RUN=1`, because the system has no `libfuse.so.2`. The 0.3.0 AppImage didn't start without it.

### Concurrent downloads on 2027-01-01

Local changes on `e6781ad` with `@devioarts/electron` based on `f68b8c7`. Build, lint, typecheck, 276 unit, 20 integration and 25 E2E tests passed on macOS. The two-request E2E regression failed on the original code and passed three times after the fix on macOS 27.3 arm64. The server waited for the second download to finish before sending the first response.

In separate tests on macOS (unsigned packaged app) and Ubuntu 26.04 ARM64 (development app), three requests to the same URL finished in order 3, 1, 2. Direct downloads and HTTP 302 redirects passed with Electron 45.8.3. IDs, original URLs, paths and file contents matched. No internal fragments reached the server. On the Windows 11 ARM64 VM, three simultaneous downloads of one URL finished in order 3, 1, 2 in both packages, directly and through HTTP 302, with matching IDs, original URLs, paths and contents. Tested with `0c86756` and `@devioarts/electron` `0e4ca61`.

### Follow-up checks on 2027-01-01

Tested `e6781ad` with `@devioarts/electron` `f68b8c7` and Electron 45.8.3. On macOS 27.3 arm64, build, lint, typecheck and all 320 tests passed.

The ARM64 VMs used fresh archives of both commits and Node 24.17.0. On Windows 11 build 26200, the adapter build passed with the standalone dependency compiled directly by tsc. Windows skipped one unit test and two npm failure recovery cases in the CLI integration suite. Stock E2E preparation failed with EINVAL when spawning npm.cmd. Enabling shell execution for the fixed npm and npx calls in a temporary copy of tests/e2e/prepare.ts let all 24 E2E tests pass with unchanged assertions. No processes from the temporary projects or listeners on 5183 or 5187 remained after the Windows runs.

On Ubuntu 26.04 ARM64 with GNOME Wayland at 1280×800, build, unit and integration passed. Two of 24 E2E tests failed. The 1200×800 window reported maximized at startup. The final test expected a boolean from autoLaunch.isEnabled(), which rejects as unsupported on Linux. A separate probe in the temporary copy asserted that rejection and then verified login settings, displays and idle state on Wayland and Xvfb. The original window test passed on a 1920×1080 Xvfb display. The display size and window manager both changed. With only the Linux autoLaunch expectation adjusted, the full Xvfb run passed all 24 tests. After both suites, neither test port had a listener and no process referenced the temporary project directories.

An unsigned macOS test app used the Capacitor adapter, preload and separate profiles. Protocol, server and file modes all loaded with the sandbox enabled. Both protocol handlers sent CSP on the page and a missing asset before the session listener modified headers. The default handler supplied one policy in the renderer. With `handle`, the policy appeared twice. Hashed key storage used the mock keychain. With a fixed protocol origin and profile, Preferences persisted across relaunch in both configurations. Only the native plugin created preferences.json.

The same app at 1.0.2 checked a local HTTP feed with automatic downloads off. The renderer received checking-for-update followed by update-not-available for 1.0.2, update-available with release notes for 1.0.3, or error for HTTP 404. No macOS download or installation was attempted. In a separate download test, returning the second response first swapped file contents for two simultaneous requests to the same URL on both runs.

### Windows 11 ARM64 VM, 2026-12-31 to 2027-01-01

Tested local changes on `327803f` and `ed04664` with Electron 45.8.3 and Vite 8.0.16. Both `run` and `open` launched once and ignored identical bundle rewrites. In each session, two edits to `main.ts` each replaced the main process once. Three edits to `preload.ts` each loaded the new bridge value once with the same main PID, native window handle and webContents. Editing both files together caused one restart with the new preload.

**Shutdown on 2027-01-01.** Before the fix, `app.quit()` left Vite running on port 5183. The CLI built from tag `v0.3.0` with Electron 43.0.0 also left Vite and both esbuild watchers running five seconds after exit. With the fix, `run` and `open` passed the edit sequence again, exited 0, removed `.dev-reload` and left no project processes or listener. With a separately started Vite, `open` stopped both watchers and the same server PID still returned HTTP 200. The CLI lifecycle test for server and watcher shutdown also passed on Windows.

### Follow-up checks on 2026-12-31

| System | Builds | Result |
|---|---|---|
| Ubuntu 26.04 ARM64 VM, GNOME Wayland | Preload fix on `327803f` with local `ed04664` changes, Vite 8.0.16 and Electron 45.8.3 | Before the fix a signal left the original preload value in the page. With both `run` and `open`, each of three preload edits loaded the new bridge value once in the same window and main process. Rewriting identical output did nothing. A combined main and preload edit restarted Electron once, then the next preload edit reloaded the page normally. The sandbox stayed active and shutdown released port 5183. |
| Ubuntu 26.04 ARM64 VM, GNOME Wayland | Watch fix on `327803f` with local `ed04664` changes, Vite 8.0.16 and Electron 45.8.3 | Reproduced two main process launches before the first ready event. After the fix, three `run` sessions and two `open` sessions each launched once. Identical rewrites had no effect. Eight main edits each caused one restart, including a simultaneous preload edit. Each session released port 5183 and removed the reload signal on group SIGHUP. Before the adapter fix above, the CLI wrote the preload signal but no new renderer load completed within four seconds. |
| macOS 27.3 arm64 | Local changes on `327803f` and `ed04664` | Lint, typecheck, 276 unit, 20 integration and 24 E2E tests passed, including loading a changed preload in the same window. Both playgrounds built x64 and arm64 .deb files. On Ubuntu ARM64, checked both arm64 packages for maintainer, homepage, executable-specific AppArmor profiles and desktop entries without `--no-sandbox`. |
| Ubuntu 26.04 ARM64 VM, GNOME Wayland | Local changes on `327803f` and `ed04664`, Electron 45.8.3 | Both CLIs gave a sandbox diagnostic and exited 1 with the restricted npm binary. With [Linux setup](README.md#linux-setup), both launched in a path containing spaces, restarted twice after main edits and released ports on group SIGHUP. Verified the bridge, platform `electron` in Capacitor and sandboxed renderers. Repeated with Vite 8.0.16. Before the watch fix above, one Capacitor start included an extra restart after the initial watch build. |
| Ubuntu 26.04 ARM64 VM | Same local builds, test app generated with `cap-electron add` | Installed the unsigned .deb 1.0.0. The bridge checked a local feed, downloaded 1.0.1 and called `quitAndInstall()`. After system authorization the app restarted automatically. Both dpkg and the bridge reported 1.0.1. Both versions ran with nested PID namespaces, NoNewPrivs 1 and Seccomp 2. A separate launch with `--no-sandbox` showed the error and exited 1 before onReady. Removed the package. |
| Windows 11 ARM VM | `327803f` with `ed04664`, Angular app | Built two unsigned NSIS installers with `cap-electron build win`. Installed 1.0.0 and used the updater with a loopback feed to download and install 1.0.1. It restarted automatically. Both versions rendered the heading, reported platform `electron` and the same native app ID, and refused screen enumeration. Verified 1.0.1 in the EXE and registry. |
| Ubuntu 26.04 ARM VM, GNOME Wayland | `3af1b5e` with `3f78388` | Clicked the LocalNotifications card in the notification center and the Electron banner. Received exactly one `tap` and one `click`, respectively. Watched each for 3 seconds after delivery. |
| Ubuntu 26.04 ARM VM, Wayland and X11 (Xvfb) | Installed playground and Angular AppImage below | Live capture tracked both color changes in the playground. The Angular app rejected source enumeration without `display-capture`. |
| macOS 27.3 arm64 | `327803f` with `ed04664` | The packaged Angular app restored its position (77, 98) and size 855×572 on restart. |
| macOS 27.3 arm64 | Same commits, Angular dev server | Ran `cap-electron run` in a path with spaces. The Angular heading, platform and native app ID survived a restart after editing `electron/main.ts`. Sending SIGHUP to the process group freed port 5183 and stopped both watchers. Sending it to the dispatcher alone left the server, watchers and Electron running. |
| macOS 27.3 arm64 and x64 under Rosetta | `327803f` with `ed04664` | Angular CLI 22.3.2, Angular 22.3.4 and Capacitor 9.2.1. Ran `cap-electron add`, `sync` and `build mac` with `webDir` set to `dist/angular-check/browser`. Both unsigned apps rendered the Angular heading, reported platform `electron` and returned the configured ID from `App.getInfo()`. |
| macOS 27.3, x64 under Rosetta | Same commits, packaged playground | Verified the 400×280 splash image and transition to the main window. Launching again restored a hidden window and the second process exited 0. |
| Windows 11 ARM VM | `ed04664`, standalone project | `dae run` worked in a path with spaces. Verified restart on a main-process edit, second start from the tray and `dae kill`. See the electron test log. |
| Windows 11 ARM VM | `11bf145` with `8460723` | The packaged playground captured a live screen stream, including two color changes. Clicking the tray icon hid the window. A second launch restored the original process's window and exited 0. |
| Windows 11 ARM VM | `ed04664`, standalone Electron app | The updater installed 1.0.1 over 1.0.0 from a local feed and restarted the test app. The Capacitor playground had no update feed. |
| Ubuntu 26.04 ARM VM | `327803f` with `ed04664` | The Angular AppImage could not mount without `libfuse.so.2`. With `APPIMAGE_EXTRACT_AND_RUN=1` the app rendered the heading, reported platform `electron` and returned the configured app ID. |
| Ubuntu 26.04 ARM VM | `3af1b5e` with `3f78388`, installed playground | An InAppBrowser test page opened the local test handler for `mailto:` and blocked an unlisted scheme. Both schemes were registered to the same test handler. On a private session bus without a keyring, `basic_text` retained a test value across restart. |

Not tested yet:

- physical x64 computer, and the x64 Linux packages and updates
- Linux: AppImage without extraction (with `libfuse.so.2`), Snap
- signed builds and updates from a production feed

---

## Legend

| Symbol | Meaning |
|--------|---------|
| ✅ | Tested and working |
| ⚠️ | Tested — partial or known issues |
| ❌ | Tested — failing |
| 🧪 | Not yet tested |
| 🚧 | In progress / not complete |
| — | Not applicable on this platform |

**Column headers:** `macOS` = Apple Silicon · `win` = Windows x64 · `lin` = Linux

**Steps / Expected column:** describes the minimal sequence to exercise the feature and the correct observable outcome. Write deviations and remarks directly into the result cell (e.g. `⚠️ dialog opens but title is wrong`).

---

## CLI Commands

Run all commands from the Capacitor project root. Requires a valid Capacitor project with `@devioarts/capacitor-electron` installed.

| Command | Steps / Expected | macOS | win | lin | Notes                                                        |
|---------|-----------------|-------|-----|-----|--------------------------------------------------------------|
| `add` | `npx cap-electron add` on a clean project → Expected: `electron/` directory created with full file structure; `electron.config.ts` and `electron-builder.config.ts` created with the Capacitor `appId`/`appName`/`webDir`; `main` set in root `package.json`; `update` and `copy` run automatically | ✅ | ✅ | 🧪 |                                                              |
| `scripts` | `npx cap-electron scripts` after `add` → Expected: `electron:sync`, `electron:copy`, and `electron:open` added to root `package.json` without overwriting existing scripts | ✅ | ✅ | 🧪 |                                                              |
| `copy` | Build web app → `npx cap-electron copy` → Expected: `webDir` output copied to `electron/app/`; `electron-init.js` injected into `index.html` | ✅ | ✅ | 🧪 |                                                              |
| `update` | `npx cap-electron update` → Expected: plugin bridges in `electron/capacitor-plugins/generated/` regenerated; global types injected; config synced | ✅ | ✅ | 🧪 |                                                              |
| `sync` | `npx cap-electron sync` → Expected: runs `copy` then `update`; if `copy` fails, `update` still runs | ✅ | ✅ | 🧪 |                                                              |
| `open` / `run` (dev) | `npx cap-electron open` or `npx cap-electron run` → Expected: Vite dev server starts; Electron launches pointing to dev URL; app loads in window | ✅ | ✅ | ✅ | Vite 8.0.16 on Ubuntu ARM64, see follow-up checks |
| Hot-restart on main change | While `open` running → edit `electron/dist/main.cjs` → Expected: Electron main process restarts automatically; window reloads | ✅ | ✅ | ✅ | Eight edits on Ubuntu ARM64 and six on Windows ARM64, including combined edits |
| Renderer reload on preload change | While `open` running → edit `electron/dist/preload.cjs` → Expected: renderer window reloads automatically | ✅ | ✅ | ✅ | Verified the new preload value in the same window on Ubuntu and Windows ARM64 |
| `build` | `npx cap-electron build` → Expected: Electron sources compiled; electron-builder packages for host OS; installer artifact created in `release/` | ✅ | 🧪 | 🧪 |                                                              |
| `build mac` | Run on macOS → Expected: `.dmg` created | ✅ | — | — | Gatekeeper requires code signing for unsigned-build warnings |
| `build win` | Run on Windows → Expected: NSIS `.exe` installer created | — | 🧪 | — |                                                              |
| `build linux` | Run on Linux → Expected: .deb (or configured target) created | — | — | 🧪 |                                                              |
| `kill` | With a running Electron instance → `npx cap-electron kill` → Expected: Node/Electron processes bound to project root terminated; exit code 0 | ✅ | 🧪 | 🧪 | Dev cleanup helper; matches process command lines containing the project root, so review printed PIDs when other tools are using the same path |
| `upgrade` | On existing project → Expected: `electron/main.ts` and `electron/preload.ts` updated; `electron/user/` files left intact; generated files cleaned and regenerated | ✅ | ✅ | 🧪 |                                                              |
| `upgrade --all` | → Expected: also refreshes `tsconfig.electron.json` and merges template deps/scripts into `electron/package.json`; existing `electron.config.ts` and `electron-builder.config.ts` stay unchanged | ✅ | ✅ | 🧪 |                                                              |
| `restore` | After failed upgrade → Expected: system files restored from template; user files unaffected | ✅ | ✅ | 🧪 | need run sync after                                          |

---

## Electron Bridge (`window.Electron`)

### Main window — Playground: **Window tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `minimize()` | Window → Window controls → **minimize()** → Expected: window minimises to Dock / taskbar | ✅ | ✅ | ✅ | |
| `maximize()` | Window → **maximize()** → Expected: window fills screen | ✅ | ✅ | ✅ | |
| `unmaximize()` | Maximise first → **unmaximize()** → Expected: window returns to previous size | ✅ | ✅ | ✅ | |
| `toggleMaximize()` | Window → **toggleMaximize()** repeatedly → Expected: alternates between maximised and restored each call | ✅ | ✅ | ✅ | |
| `isMaximized()` | Maximise window → **isMaximized()** → Expected: `true`; restore → `false` | ✅ | ✅ | ✅ | |
| `focus()` | Minimise window manually → Window → **focus()** → Expected: window comes to foreground | ✅ | ✅ | ✅ | |
| `setFullscreen(true)` | Window → Fullscreen → **setFullscreen(true)** → Expected: enters full-screen; title bar / menu bar hidden | ✅ | ✅ | ✅ | |
| `setFullscreen(false)` | While fullscreen → **setFullscreen(false)** → Expected: exits full-screen; window returns to previous bounds | ✅ | ✅ | ✅ | |
| `isFullscreen()` | Window → **isFullscreen()** → Expected: `false` in normal state; `true` while fullscreen | ✅ | ✅ | ✅ | |
| `reload()` | Window → Destructive → **reload()** → Expected: renderer reloads; app state resets to initial | ✅ | ✅ | ✅ | |
| `quit()` | Window → Destructive → **quit()** → Expected: application exits completely | ✅ | ✅ | ✅ | |
| `getAppVersion()` | Electron Info tab → **getAppVersion** button → Expected: version string matching `package.json` version field | ✅ | ✅ | ✅ | |
| `openDevTools()` | Window → DevTools → **openDevTools()** → Expected: Chrome DevTools panel opens | ✅ | ✅ | ✅ | |
| `closeDevTools()` | With DevTools open → **closeDevTools()** → Expected: DevTools panel closes | ✅ | ✅ | ✅ | |
| `setBadgeCount(n)` | Window → Badge count → enter number → **setBadgeCount()** → Expected: numeric badge shown on Dock / taskbar icon | ✅ | — | 🧪 | macOS: Dock badge · Windows: unsupported · Linux: packaged app with `appId`, dock or taskbar with LauncherEntry support |
| `getBadgeCount()` | After `setBadgeCount(5)` → **getBadgeCount()** → Expected: returns `5` | ✅ | — | — | Documented by Electron only for macOS |
| Badge clear (`setBadgeCount(0)`) | After setting badge → **Clear badge** → Expected: badge removed from icon | ✅ | — | 🧪 | Linux: same requirements as `setBadgeCount(n)` |
| `onElectronError` listener | Electron Info → Events → **enable onElectronError** → trigger an uncaught error in main process → Expected: event logged with message and stack | ✅ | ✅ | ✅ | Requires deliberate main-process error or test hook |
| Bridge capabilities grid | Electron Info → Expected: green dot for all 10 core bridges (dialogs, secureStorage, protocols, session, downloads, print, desktopCapture, autoLaunch, nativeTheme, windows); updater dot red/absent if `app.autoUpdater.enabled: false`; onDeepLink dot red/absent if `app.deepLinkingScheme` not set | ✅ | ✅ | ✅ | |
| Inspect bridge keys | Electron Info → **inspect bridge keys** → Expected: sorted list of all keys on `window.Electron` logged | ✅ | ✅ | ✅ | |

### Dialogs — Playground: **Dialogs tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `showOpenDialog` — single file | Dialogs → Open dialog → single mode → **Open** → select one file → Expected: `{ filePaths: ["<path>"] }` | ✅ | ✅ | ✅ | |
| `showOpenDialog` — multi-select | Enable multi-select → **Open** → select multiple files → Expected: array with multiple paths | ✅ | ✅ | ✅ | |
| `showOpenDialog` — directory | Enable directory picker → **Open** → select folder → Expected: `{ filePaths: ["<dir>"] }` | ✅ | ✅ | ✅ | |
| `showOpenDialog` — cancel | Open dialog → press **Cancel** → Expected: `{ filePaths: [] }` or `undefined` (no selection) | ✅ | ✅ | ✅ | |
| `showOpenDialog` — filter preset | Select a filter preset (Images / Documents / Videos / Archives) → **Open** → Expected: file picker shows only matching extensions | ✅ | ✅ | ✅ | |
| `showOpenDialog` — custom extensions | Enter custom extensions (e.g. `json,yaml`) → **Open** → Expected: file picker filters to those extensions only | ✅ | ✅ | ✅ | |
| `showSaveDialog` — basic | Dialogs → Save dialog → enter default filename → **Save** → Expected: OS save dialog opens; chosen path returned | ✅ | ✅ | ✅ | |
| `showSaveDialog` — cancel | Save dialog → **Cancel** → Expected: `undefined` returned | ✅ | ✅ | ✅ | |
| `showSaveDialog` — filter preset | Select filter preset → **Save** → Expected: save dialog filters extensions | ✅ | ✅ | ✅ | |
| `showMessageBox` — info | Dialogs → Message boxes → **showMessageBox info** → Expected: info dialog; clicking OK returns `{ response: 0 }` | ✅ | ✅ | ✅ | |
| `showMessageBox` — question (multi-button) | **showMessageBox question** (2+ buttons) → click second button → Expected: `{ response: 1 }` | ✅ | ✅ | ✅ | |
| `showMessageBox` — cancelId | showMessageBox with cancelId set → press Escape → Expected: `{ response: <cancelId> }` | ✅ | ✅ | ✅ | Escape behaviour may vary by OS |
| `showErrorBox` | Dialogs → **showErrorBox** → Expected: error dialog with title + body; click OK to dismiss | ✅ | ✅ | ✅ | |

### Secure Storage — Playground: **Secure storage tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `set(key, value)` | Secure storage → enter key + value → **set()** → Expected: no error; value persisted | ✅ | ✅ | ✅ | macOS: Keychain · Windows: DPAPI · Linux: secret-service |
| `get(key)` existing | After `set()` → **get(same key)** → Expected: returns exact stored value | ✅ | ✅ | ✅ | |
| `get(key)` nonexistent | **get()** on unknown key → Expected: returns `null` or `undefined` | ✅ | ✅ | ✅ | |
| `keys()` | Store multiple keys → **keys()** → Expected: array listing all stored key names | ✅ | ✅ | ✅ | |
| `keys()` with hashed key mode | Set `security.secureStorageKeys: 'hashed'` before the first write. Store a value, read it by key and check that `keys()` rejects with an explanatory error. | ✅ | 🧪 | 🧪 | Hashed mode does not store original key names, so listing usable keys is unsupported |
| `remove(key)` | After `set()` → **remove(key)** → `get(key)` → Expected: `null` | ✅ | ✅ | ✅ | |
| `clear()` | Store multiple entries → **clear()** → `keys()` → Expected: empty array | ✅ | ✅ | ✅ | |
| Persistence across restarts | `set(key, value)` → quit app → relaunch → `get(key)` → Expected: value still present | ✅ | ✅ | ✅ | |
| `isEncryptionAvailable()` | Secure storage → **isEncryptionAvailable()** → Expected: `true` on macOS and Windows; `true` or `false` on Linux | ✅ | ✅ | ✅ | Linux: may be `false` in headless / minimal env |
| `getSelectedStorageBackend()` | → Expected: `safeStorage` on macOS / Windows; `safeStorage` or `basic_text` on Linux | ✅ | ✅ | ✅ | |
| `encryptString(value)` | Enter plaintext → **encryptString()** → Expected: opaque hex / base64 string returned | ✅ | ✅ | ✅ | |
| `decryptString(encrypted)` | After `encryptString()` → **decryptString(result)** → Expected: original plaintext returned | ✅ | ✅ | ✅ | |

### Protocols — Playground: **Protocols tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `getConfiguredSchemes()` | Protocols → **getConfiguredSchemes()** → Expected: array of custom scheme names from config | ✅ | ✅ | ✅ | |
| `isProtocolHandled(scheme)` | Enter scheme → **isProtocolHandled()** → Expected: `true` if intercepted by app; `false` otherwise | ✅ | 🧪 | ✅ | True for the app scheme in protocol mode, false in server and file modes and for an unregistered scheme. |
| `isDefaultProtocolClient(scheme)` | → Expected: `true` if this app is OS-level default handler | ✅ | ✅ | ✅ | Windows: packaged build required |
| `setAsDefaultProtocolClient(scheme)` | → Expected: returns `true`; OS routes scheme to this app | ✅ | ✅ | ✅ | Windows: packaged build required · Linux: depends on DE |
| `removeAsDefaultProtocolClient(scheme)` | After `setAsDefault` → **remove** → Expected: returns `true`; OS handler removed | 🧪 | 🧪 | ✅ | |
| `openExternal(url)` | Enter URL → **openExternal()** → Expected: URL opens in system default browser | ✅ | ✅ | ✅ | |

### Session — Playground: **Session tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `getUserAgent()` | Session → User agent section → **getUserAgent()** → Expected: current UA string logged | ✅ | ✅ | ✅ | |
| `setUserAgent(string)` | Enter custom UA → **setUserAgent()** → `getUserAgent()` → Expected: returns new UA | ✅ | ✅ | ✅ | |
| `resolveProxy(url)` | Enter URL → **resolveProxy()** → Expected: PAC proxy string returned (e.g. `DIRECT`) | ✅ | ✅ | ✅ | |
| `setProxy(rules)` | Enter proxy rules → **setProxy()** → `resolveProxy()` → Expected: proxy rules reflected | ✅ | ✅ | ✅ | |
| `setProxy({})` (reset) | After `setProxy(rules)` → **reset proxy** → `resolveProxy()` → Expected: returns `DIRECT` | ✅ | ✅ | ✅ | |
| `closeAllConnections()` | Session → **closeAllConnections()** → Expected: returns without error | ✅ | ✅ | ✅ | |
| `clearCache()` | Session → Clear cache section → **clearCache()** → Expected: returns without error | ✅ | ✅ | ✅ | |
| `clearStorageData()` — all | No storage type selected → **clearStorageData()** → Expected: all storage types cleared | ✅ | ✅ | ✅ | |
| `clearStorageData()` — per-type | Toggle one or more type chips (cookies / indexdb / localstorage / serviceworkers / cachestorage / filesystem / shadercache / websql) → **clearStorageData()** → Expected: only selected types cleared | ✅ | ✅ | ✅ | |
| `setCookie(details)` | Cookies section → enter URL + name + value → **setCookie()** → Expected: no error | ✅ | ✅ | ✅ | |
| `getCookies(filter)` | After `setCookie()` → enter URL filter → **getCookies()** → Expected: array contains the set cookie | ✅ | ✅ | ✅ | |
| `removeCookie(url, name)` | After `setCookie()` → **removeCookie()** → `getCookies()` → Expected: cookie absent from result | ✅ | ✅ | ✅ | |

### Downloads — Playground: **Downloads tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `start(url)` — default save path | Downloads → enter URL → **start (no path)** → Expected: file saved to default downloads folder; `started` event logged | ✅ | ✅ | ✅ | |
| `start(url, savePath)` — explicit path | Enter URL + absolute save path → **start()** → Expected: file saved exactly at specified path | ✅ | ✅ | ✅ | |
| Concurrent same-URL downloads | Start multiple downloads of the same URL with distinct save paths. Return responses out of order and verify each ID, URL, path and file body. | ✅ | ✅ | ✅ | Tested direct responses and redirects on macOS and Ubuntu ARM64. |
| `started` event | Start any download → Expected: `started` event logged with `id`, `url`, `savePath`, `totalBytes` | ✅ | ✅ | ✅ | |
| `updated` events (progress) | Download a large file → Expected: repeated `updated` events with increasing `receivedBytes` and `percent` | ✅ | ✅ | ✅ | |
| `completed` event | After full download → Expected: `completed` event with final `savePath` | ✅ | ✅ | ✅ | |
| `getActive()` | During active download → **getActive()** → Expected: array with current item (id, url, receivedBytes, totalBytes) | ✅ | ✅ | ✅ | |
| `pause(id)` | During active download → **pause()** → Expected: `updated` event with paused state; download halts | ✅ | ✅ | ✅ | |
| `resume(id)` | After `pause()` → **resume()** → Expected: download continues; `updated` events resume | ✅ | ✅ | ✅ | |
| `cancel(id)` | During active download → **cancel()** → Expected: `cancelled` event logged; file not complete | ✅ | ✅ | ✅ | |
| `interrupted` event | Simulate network loss during download → Expected: `interrupted` event logged | ✅ | ✅ | ✅ | |

### Print — Playground: **Print tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `getPrinters()` | Print → **getPrinters()** → Expected: array of printer objects; at minimum the system default printer listed | ✅ | ✅ | 🧪 | Empty array on macOS with no printers configured. Printing was not exercised. |
| `print()` — native dialog | Print → **print (with dialog)** → Expected: OS print dialog opens; confirm → page sent to printer | 🧪 | ✅ | 🧪 | Requires installed printer |
| `print()` — silent | Print → **print silent** → Expected: page sent directly to default printer without dialog | 🧪 | ✅ | 🧪 | Requires installed printer |
| `printToPDF()` — to file path | Enter absolute destination path → **printToPDF()** → Expected: `{ path: "…" }` returned; PDF file created at that path and opens correctly | ✅ | ✅ | ✅ | |
| `printToPDF()` — base64 return | Leave path empty → **printToPDF()** → Expected: `{ data: "<base64>" }` returned; download link appears automatically; click link → PDF downloaded | ✅ | ✅ | ✅ | |
| `printToPDF` — A4 page size | Select A4 → printToPDF → Expected: PDF page dimensions 210 × 297 mm | ✅ | ✅ | ✅ | |
| `printToPDF` — Letter page size | Select Letter → Expected: 215.9 × 279.4 mm | ✅ | ✅ | ✅ | |
| `printToPDF` — Legal page size | Select Legal → Expected: 215.9 × 355.6 mm | ✅ | ✅ | ✅ | |
| `printToPDF` — A3 page size | Select A3 → Expected: 297 × 420 mm | ✅ | ✅ | ✅ | |
| `printToPDF` — landscape | Enable landscape → printToPDF → Expected: PDF in landscape orientation (width > height) | ✅ | ✅ | ✅ | |
| `printToPDF` — printBackground | Enable printBackground → printToPDF → Expected: PDF includes CSS background colours | ✅ | ✅ | ✅ | |

### Desktop Capture — Playground: **Capture tab**

Needs `security.allowedPermissions: ['display-capture']`, set in the playground. Without it `getSources()` rejects with `NOT_CONFIGURED`.

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `getSources(['screen'])` | Capture → select **screen** → **getSources()** → Expected: list of screen sources; each card shows source name, id, thumbnail image | ✅ | ✅ | ✅ | macOS: requires Screen Recording permission |
| `getSources(['window'])` | Select **window** → Expected: list of open window sources with thumbnails | ✅ | ✅ | ✅ | macOS: Screen Recording permission · Linux: varies by display server |
| `getSources(['screen','window'])` | Select **all** → Expected: combined screens + windows list | ✅ | ✅ | ✅ | |
| `thumbnailSize` option | Set thumbnailSize (e.g. 320 × 180) → **getSources()** → Expected: thumbnails have approximately the configured dimensions | ✅ | ✅ | ✅ | |
| `fetchWindowIcons` option | Enable **fetchWindowIcons** → getSources(window type) → Expected: app icon column populated for window sources | ✅ | ✅ | ✅ | |
| Thumbnail rendering | → Expected: each source card renders `<img>` from thumbnail data URL (not blank); "no thumbnail" shown only when thumbnail is genuinely empty | ✅ | ✅ | ✅ | |

### Auto Launch — Playground: **Auto launch tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `isEnabled()` | Auto launch → **isEnabled()** → Expected: `false` on first run; `true` after enabling | ⚠️ first launch only | ✅ | — | macOS returned false. On Linux the call rejects as unsupported, verified on Ubuntu ARM64. |
| `setEnabled(true)` | → **setEnabled(true)** → log out / reboot → Expected: app launches at login; `isEnabled()` returns `true` | 🧪 | ✅ | — | Dev-mode path may work on macOS; packaged app more reliable on Windows |
| `setEnabled(false)` | After enabling → **setEnabled(false)** → reboot → Expected: app does NOT auto-start; `isEnabled()` returns `false` | 🧪 | ✅ | — | |
| `getSettings()` | Auto launch → **getSettings()** → Expected: `{ openAtLogin: bool, … }` object | ✅ | ✅ | ✅ | Ubuntu returned openAtLogin false. |

### Native Theme — Playground: **Theme tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `get()` snapshot | Theme → **get()** → Expected: `{ themeSource, shouldUseDarkColors, shouldUseHighContrastColors, shouldUseInvertedColorScheme }` | ✅ | ✅ | ✅ | |
| `setThemeSource('light')` | Theme → **setThemeSource light** → Expected: app uses light mode regardless of OS setting; `shouldUseDarkColors: false` | ✅ | ✅ | ✅ | |
| `setThemeSource('dark')` | → **setThemeSource dark** → Expected: app uses dark mode; `shouldUseDarkColors: true` | ✅ | ✅ | ✅ | |
| `setThemeSource('system')` | After forcing light or dark → **setThemeSource system** → Expected: app reverts to OS appearance; `themeSource: 'system'` | ✅ | ✅ | ✅ | |
| `onUpdated` listener | Theme tab → listener auto-active on mount → change OS appearance (System Preferences / Settings) → Expected: `updated` event fires with new theme state logged | ✅ | ✅ | ✅ | |

### Managed Windows — Playground: **Managed windows tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `create({ appPath })` — internal app route | Managed windows → choose internal route mode → enter `#/settings` or `/` → **create()** → Expected: new trusted app window opens with the Electron preload bridge available | ✅ | ✅ | ✅ | Use hash routes when production `loadMode` is `file` |
| `create({ url })` — valid HTTPS | Managed windows → choose external URL mode → enter `https://` URL → **create()** → Expected: new untrusted `BrowserWindow` opens without the preload bridge; appears in `list()` result | ✅ | ✅ | ✅ | |
| External URL popup guard | In an external managed window, trigger `window.open('https://example.com')` or a `target="_blank"` link → Expected: no child Electron window is created; web popup opens in the system browser | ✅ | ✅ | ✅ | Non-web popup URLs are denied |
| External URL navigation guard | In an external managed window, try to navigate top-level content to `file:///etc/passwd`, `javascript:alert(1)`, or `data:text/html,...` → Expected: navigation is blocked; `http` / `https` navigations still work | ✅ | ✅ | ✅ | Security guard for untrusted web content |
| External URL non-web allowlist | Set `app.externalWindowAllowedSchemes: ['mailto']`, then trigger `mailto:user@example.com` from an external managed window → Expected: no Electron navigation; URL opens through the OS default handler | 🧪 | 🧪 | 🧪 | Dangerous schemes remain blocked even when configured |
| `create({ url })` — non-HTTP rejection | Enter `file:///etc/passwd` or `javascript:alert(1)` in external URL mode → **create()** → Expected: error returned; no window opened | ✅ | ✅ | ✅ | Security guard — non-http(s) URLs must be rejected |
| `list()` | After creating windows → **list()** → Expected: array of `ManagedWindowInfo` with `id`, `url`, `title`, `visible` for each | ✅ | ✅ | ✅ | |
| Window selection UI | **list()** → click a row → Expected: row highlighted; per-window action buttons appear | ✅ | ✅ | ✅ | |
| `focus(id)` | Select a window → **focus()** → Expected: that window comes to foreground | ✅ | ⚠️ | ✅ | Windows: selháhí když je tracked window hlavní okno — `Error invoking remote method 'windows:focus': Error: Managed window not found: 2` |
| `hide(id)` | Select window → **hide()** → Expected: window hidden; still in `list()` with `visible: false` | ✅ | ✅ | ✅ | |
| `show(id)` | After `hide()` → **show()** → Expected: window visible again; `visible: true` in list | ✅ | ✅ | ✅ | |
| `setBounds(id, bounds)` | Select window → enter x, y, width, height → **setBounds()** → Expected: window moves and resizes to specified bounds | ✅ | ✅ | ✅ | |
| `close(id)` | Select window → **close()** → Expected: window closed; removed from subsequent `list()` | ✅ | ✅ | ✅ | |
| `openExternal(url)` | Managed windows → enter URL → **openExternal()** → Expected: URL opens in system default browser | ✅ | ✅ | ✅ | |
| Refresh list | After any mutating action → list auto-refreshes → Expected: list reflects new state without manual refresh | ✅ | ✅ | ✅ | |

### Global Shortcuts — Playground: **Shortcuts tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `registerShortcut(accelerator, event)` | Shortcuts → enter accelerator (e.g. `CmdOrCtrl+Shift+1`) + event name → **register** → Expected: returns `true`; shortcut active globally | ✅ | ✅ | 🧪 | Can fail for OS-reserved accelerators |
| `registerShortcut` — unavailable accelerator | Enter an OS-reserved combo → **register** → Expected: returns `false`; no error thrown | ✅ | ✅ | 🧪 | |
| `onShortcut` listener | Register shortcut → enable listener → press accelerator (app may be in background) → Expected: event logged with correct event name | ✅ | ✅ | 🧪 | |
| `unregisterShortcut(accelerator)` | After registering → **unregisterShortcut()** → press accelerator → Expected: no event fires | ✅ | ✅ | 🧪 | |
| Preset: CmdOrCtrl+Shift+1 | **Register preset 1** → Expected: shortcut registered; press combo → event logged | ✅ | ✅ | 🧪 | |
| Preset: CmdOrCtrl+Shift+2 | **Register preset 2** → same | ✅ | ✅ | 🧪 | |

### Power Monitor — Playground: **Power tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `onPowerMonitorEvent` — suspend | Power → **enable listener** → put machine to sleep → wake → Expected: `suspend` event logged | ✅ | ✅ | ✅ | |
| `onPowerMonitorEvent` — resume | (continued from above) → Expected: `resume` event logged on wake | ✅ | ✅ | ✅ | |
| `onPowerMonitorEvent` — lock-screen | Power → enable listener → lock screen → Expected: `lock-screen` event logged | ✅ | ✅ | ✅ | Linux: depends on DE / screensaver |
| `onPowerMonitorEvent` — unlock-screen | After lock → unlock → Expected: `unlock-screen` event logged | ✅ | ✅ | ✅ | |
| `onPowerMonitorEvent` — on-battery | Enable listener → unplug power adapter → Expected: `on-battery` event | ✅ | ✅ | ✅ | Desktop machines without battery: not testable |
| `onPowerMonitorEvent` — on-ac | Plug power adapter back in → Expected: `on-ac` event | ✅ | ✅ | ✅ | |
| `onPowerMonitorEvent` — shutdown | Enable listener → initiate system shutdown → Expected: `shutdown` event fires before app exits | ✅ | ✅ | ✅ | |
| Toggle listener off | Power → **disable listener** → trigger power event → Expected: no new events logged | ✅ | ✅ | ✅ | |
| `getPowerMonitorIdleState(threshold)` | Power → enter threshold (e.g. `30`) → **getIdleState()** → Expected: `'active'`, `'idle'`, or `'locked'` | ✅ | ✅ | ✅ | |
| `getPowerMonitorIdleTime()` | Power → **getIdleTime()** → Expected: integer seconds since last user input; positive if idle | ✅ | ✅ | ✅ | |
| `startPowerSaveBlocker('prevent-app-suspension')` | Power → select type → **start blocker** → Expected: returns numeric `id`; `isPowerSaveBlockerStarted(id)` returns `true` | ✅ | ✅ | ✅ | |
| `startPowerSaveBlocker('prevent-display-sleep')` | Select type → **start blocker** → Expected: returns `id`; system display should not auto-sleep while active | ✅ | ✅ | ✅ | Verify by observing display-sleep behaviour |
| `isPowerSaveBlockerStarted(id)` | After `startPowerSaveBlocker()` → **isPowerSaveBlockerStarted(id)** → Expected: `true`; invalid `id` → `false` | ✅ | ✅ | ✅ | |
| `stopPowerSaveBlocker(id)` | After start → **stop blocker** → `isPowerSaveBlockerStarted(id)` → Expected: `false` | ✅ | ✅ | ✅ | |

### Screen / Display — Playground: **Screen tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `getAllDisplays()` | Screen → **getAllDisplays()** → Expected: array of display objects; single-monitor: 1 item; multi-monitor: N items | ✅ | ✅ | ✅ | |
| `getPrimaryDisplay()` | Screen → **getPrimaryDisplay()** → Expected: single display object | ✅ | ✅ | ✅ | |
| `getCursorScreenPoint()` | Move cursor to a known position → **getCursorScreenPoint()** → Expected: `{ x, y }` reflecting cursor position | ✅ | ✅ | ✅ | |
| `getCursorDisplay()` | On multi-monitor setup, move cursor to secondary display → **getCursorDisplay()** → Expected: display object for the screen containing cursor | ✅ | ✅ | ✅ | Meaningful only with multiple monitors |
| `onScreenEvent` — display-added | Screen → **enable listener** → connect external display → Expected: `display-added` event with new display info | ✅ | ✅ | ✅ | Requires ability to connect external monitor |
| `onScreenEvent` — display-removed | With external display → enable listener → disconnect → Expected: `display-removed` event | ✅ | ✅ | ✅ | |
| `onScreenEvent` — display-metrics-changed | Enable listener → change display resolution or scaling → Expected: `display-metrics-changed` event | ✅ | ✅ | ✅ | |
| Toggle listener off | Screen → **disable listener** → reconnect monitor → Expected: no new events logged | ✅ | ✅ | ✅ | |

### Deep Links — Playground: **Deep links tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `onDeepLink` — warm instance | Deep links → **enable listener** → while app is running, execute `open "capelectron://test/path"` in terminal → Expected: URL logged in listener callback | ✅ | ✅ | 🧪 | Windows: packaged build required · Linux: depends on DE |
| `onDeepLink` — cold start | Quit app → execute deep-link command → Expected: app launches; `onDeepLink` fires with URL | ✅ | ✅ | 🧪 | |
| `App.getLaunchUrl()` — first call after deep link | Cold start via deep link → App tab → **getLaunchUrl()** → Expected: `{ url: "capelectron://…" }` | ✅ | ✅ | 🧪 | |
| `App.getLaunchUrl()` — second call (consumed) | Call `getLaunchUrl()` a second time → Expected: `null` (URL consumed on first call) | ✅ | ✅ | 🧪 | |
| `App.getLaunchUrl()` — normal launch | Launch without deep link → getLaunchUrl() → Expected: `null` | ✅ | ✅ | 🧪 | |
| Editable scheme input | Deep links → change scheme input → Expected: displayed test commands update to use the new scheme | ✅ | ✅ | 🧪 | Scheme must match `app.deepLinkingScheme` in `electron.config.ts` |
| Deep link with `singleInstance:false` | Set `app.deepLinkingScheme` and `app.singleInstance:false` → launch app → trigger link while running → Expected: URL is not forwarded to the existing window | 🧪 | 🧪 | 🧪 | Running-instance forwarding on Windows/Linux depends on Electron's `second-instance` event |
| `appUrlOpen` Capacitor event | App tab → enable Events → trigger deep link while app running → Expected: `appUrlOpen` event with `{ url }` (Capacitor-layer equivalent of `onDeepLink`) | ✅ | ✅ | 🧪 | |

### Native Menus — Playground: **Native menus tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-----|-----|-----|-------|
| App menu — custom items | Native menus → **enable onMenuAction listener** → click a custom item in the app menu bar → Expected: `onMenuAction` event with item `id` and `source: 'app'` | ✅ | ✅ | ✅ |  |
| App menu — Edit submenu shortcuts | Use Edit menu shortcuts (Undo Cmd+Z, Cut, Copy, Paste) in a text input → Expected: actions apply | ✅ | ✅ | ✅ |  |
| `showContextMenu()` — by element id | Menus → enable listener → **showContextMenu by element id** → Expected: context menu appears at element; click item → `onMenuAction` fires with item `id` | ✅ | ✅ | ✅ | |
| `showContextMenu()` — by class + dataset | **showContextMenu by class + data-menu-id** → Expected: correct menu shown for matched element | ✅ | ✅ | ✅ | |
| `showContextMenu()` — at cursor | **showContextMenu at cursor** → Expected: menu appears at current mouse position | ✅ | ✅ | ✅ | |
| `showContextMenu()` — returns false on Escape | Show menu → press Escape → Expected: returns `false`; no `onMenuAction` event | ✅ | ✅ | ✅ | |
| Right-click context menu trigger | Right-click on a page element → Expected: context menu shown; `onMenuAction` event has `trigger: 'right-click'` | ✅ | ✅ | ✅ | |
| Tray icon — visible | Launch app with tray configured → Expected: icon visible in system tray / menu bar | ✅ | ✅ | ✅ | Linux: depends on DE |
| Tray tooltip | Hover tray icon → Expected: tooltip text visible | ✅ | ✅ | ✅ | |
| minimizeToTray | Close main window with `minimizeToTray: true` → Expected: window hides; tray icon remains; app not quit | ✅ | ✅ | ✅ | |
| Tray menu item → onMenuAction | Click tray menu item → Expected: `onMenuAction` event with `source: 'tray'` | ✅ | ✅ | ✅ | |
| Dock menu visible | Right-click app in macOS Dock → Expected: custom dock items shown | ✅ | — | — | macOS only |
| Dock menu → onMenuAction | Click dock menu item → Expected: `onMenuAction` fires with `source: 'dock'` | ✅ | — | — | macOS only |

### Auto Updater — Playground: **Updater tab**

*Prerequisite: packaged app with valid electron-updater feed configured. Dev mode is a deliberate no-op.*

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `checkForUpdate()` | Updater → **checkForUpdate()** → Expected: `checking-for-update` event; then `update-available` or `update-not-available` | ✅ | ✅ | ✅ | Loopback feed on ARM64 |
| `update-available` event | Feed has newer version → Expected: `update-available` event with `UpdateInfo` (`version`, `releaseNotes`) | ✅ | 🧪 | ✅ | Ubuntu 1.0.1 and macOS 1.0.3 |
| `update-not-available` event | Feed has same/older version → Expected: `update-not-available` event | ✅ | 🧪 | 🧪 | |
| `downloadUpdate()` | After `update-available` → **downloadUpdate()** → Expected: `download-progress` events; then `update-downloaded` | 🧪 | ✅ | ✅ | |
| `download-progress` event | During download → Expected: repeated events with `{ bytesPerSecond, percent, transferred, total }` | 🧪 | 🧪 | 🧪 | |
| `update-downloaded` event | After download completes → Expected: `update-downloaded` event fires | 🧪 | 🧪 | ✅ | Received 1.0.1 |
| `quitAndInstall()` | After `update-downloaded` → **quitAndInstall()** → Expected: app quits; installer / updater runs | 🧪 | ✅ | ✅ | System authorization and automatic relaunch |
| `error` event | Use a missing feed URL → **checkForUpdate()** → Expected: `error` event with error message | ✅ | 🧪 | 🧪 | |
| Disabled updater | Set `autoUpdater.enabled: false`. The bridge remains available. Both `checkForUpdate()` and `downloadUpdate()` resolve to `undefined`. | ✅ | 🧪 | 🧪 | Checked in all three packaged load modes. |

---

## Capacitor Plugins

### App — Playground: **App tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `getInfo()` | App → **getInfo()** → Expected: `{ id, name, build, version }` matching app metadata | ✅ | ✅ | ✅ | |
| `getState()` | App → **getState()** → Expected: `{ isActive: true }` when window focused; click away → `{ isActive: false }` | ✅ | ✅ | ✅ | |
| `getLaunchUrl()` — normal launch | App → **getLaunchUrl()** on normal launch → Expected: `null` | ✅ | ✅ | ✅ | |
| `getLaunchUrl()` — after deep link | Cold start via deep link → **getLaunchUrl()** → Expected: `{ url: "scheme://…" }` on first call; `null` on second call | ✅ | ✅ | ✅ | |
| `getAppLanguage()` | App → **getAppLanguage()** → Expected: `{ value: "<lang>" }` — two-letter BCP 47 language code from OS locale (e.g. `"en"`, `"cs"`, `"de"`) | ✅ | ✅ | ✅ | |
| `minimizeApp()` | App → **minimizeApp()** → Expected: window minimises to Dock / taskbar | ✅ | ✅ | ✅ | |
| `exitApp()` | App → **exitApp()** → Expected: application exits completely | ✅ | ✅ | ✅ | |
| `appStateChange` event | App → **enable Events** → switch to another app → Expected: `{ isActive: false }` event; switch back → `{ isActive: true }` | ✅ | ✅ | ✅ | |
| `resume` event | Enable Events → focus app after blur → Expected: `resume` event | ✅ | ✅ | ✅ | |
| `pause` event | Enable Events → click away (blur window) → Expected: `pause` event | ✅ | ✅ | ✅ | |
| `appUrlOpen` event | Enable Events → trigger deep link while app running → Expected: `appUrlOpen` event with `{ url }` | ✅ | ✅ | ✅ | Requires `app.deepLinkingScheme` in config |
| `backButton` event (no-op) | Enable Events → Expected: listener attached without error; no `backButton` events fire naturally on desktop | ✅ | ✅ | ✅ | Desktop no-op — meaningful on Android only |

### Action Sheet — Playground: **Action sheet tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `showActions()` — normal buttons | Action sheet → add buttons → **showActions()** → click a button → Expected: native dialog appears; `{ index: N }` returned matching clicked button | ✅ | ✅ | ✅ | |
| `showActions()` — cancel role | Include a button with role `cancel` → **showActions()** → Expected: cancel button rendered distinctly; selecting it returns its index | ✅ | ✅ | ✅ | |
| `showActions()` — destructive role | Include a button with role `destructive` → Expected: button styled destructively (red); returns its index | ✅ | ✅ | ✅ | |
| Dismiss (Escape / click outside) | **showActions()** → press Escape or click outside → Expected: `{ index: <cancelIndex> }` or `{ index: -1 }` | ✅ | ✅ | ✅ | |

### App Launcher — Playground: **App launcher tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `canOpenUrl(url)` — registered scheme | App launcher → enter URL with a scheme matching `deepLinkingScheme` or `appLauncherSchemes` → **canOpenUrl()** → Expected: `{ value: true }` | ✅ | ✅ | ✅ | Requires `deepLinkingScheme` or `appLauncherSchemes` in config |
| `canOpenUrl(url)` — unknown scheme | Enter URL with unregistered scheme → **canOpenUrl()** → Expected: `{ value: false }` | ✅ | ✅ | ✅ | |
| `canOpenUrl(url)` — unsafe scheme | Enter `javascript:alert(1)` → **canOpenUrl()** → Expected: `{ value: false }` (unsafe scheme rejected) | ✅ | ✅ | ✅ | |
| `openUrl(url)` | Enter URL with registered scheme → **openUrl()** → Expected: URL delivered to registered handler; `{ completed: true }` returned | ✅ | ✅ | ✅ | |

### Browser — Playground: **Browser tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `open(url)` | Browser → enter URL → **open()** → Expected: URL opens in system default browser via `shell.openExternal` | ✅ | ✅ | ✅ | |
| `close()` | Browser → **close()** → Expected: returns without error (no-op on desktop — system browser cannot be programmatically closed) | ✅ | ✅ | ✅ | |

### Clipboard — Playground: **Clipboard tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `write({ string })` | Clipboard → enter text → **write string** → **read string** → Expected: returned value matches written text | ✅ | ✅ | ✅ | |
| Cross-app paste after write | After write → paste in external text editor → Expected: written text appears | ✅ | ✅ | ✅ | |
| `write({ url })` / `read url` | Clipboard → **write URL text** → **read URL text** → Expected: URL string round-trips correctly | ✅ | ✅ | ✅ | |
| `write({ image })` | Clipboard → enter image data URL → **write image** → Expected: no error | ✅ | ✅ | ✅ | |
| `read()` — image | After writing image → **read image** → Expected: `{ image: "<data URL>" }` with image content | ✅ | ✅ | ✅ | Image paste to native apps varies by OS |

### Device — Playground: **Device tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `getInfo()` | Device → **getInfo()** → Expected: `{ name, model, platform: 'electron', operatingSystem, osVersion, manufacturer, isVirtual, memUsed, webViewVersion }` populated | ✅ | ✅ | ✅ | |
| `getId()` | Device → **getId()** → Expected: stable UUID string; same value on repeated calls and across app restarts | ✅ | ✅ | ✅ | |
| `getLanguageCode()` | Device → **getLanguageCode()** → Expected: two-letter code (e.g. `"en"`) from OS locale | ✅ | ✅ | ✅ | |
| `getLanguageTag()` | Device → **getLanguageTag()** → Expected: full BCP 47 tag (e.g. `"en-US"`) | ✅ | ✅ | ✅ | |
| `getBatteryInfo()` | Device → **getBatteryInfo()** → Expected: `{ batteryLevel, isCharging }` — desktop may return partial data or defaults | — | — | — | Not applicable on desktop — no battery API available |

### Dialog — Playground: **Dialog tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `alert(message)` | Dialog → **alert()** → Expected: native alert; clicking OK resolves promise | ✅ | ✅ | ✅ | |
| `confirm(message)` — OK | Dialog → **confirm()** → click OK → Expected: `{ value: true }` | ✅ | ✅ | ✅ | |
| `confirm(message)` — Cancel | Dialog → **confirm()** → click Cancel → Expected: `{ value: false }` | ✅ | ✅ | ✅ | |
| `prompt(message)` | Dialog → **prompt()** → Expected: documented no-op result (`{ value: '', cancelled: true }` or similar) | ✅ | ✅ | ✅ | `prompt()` is unsupported in Electron's dialog API — documented no-op |

### File Transfer — Playground: **File transfer tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `downloadFile(url, path)` | File transfer → enter URL + absolute destination path → **downloadFile()** → Expected: file saved at path; `{ path }` returned | ✅ | ✅ | ✅ | |
| `downloadFile` — progress events | Download a large file → Expected: `progress` events with `{ bytes, contentLength, completed }` during transfer | ✅ | ✅ | ✅ | |
| `uploadFile(url, options)` | Enter endpoint URL + local file path → **uploadFile()** → Expected: file POSTed; response metadata returned | ✅ | ✅ | ✅ | Requires a test endpoint that accepts uploads |
| Path limits | Remove `capacitorPlugins.filesystem.allowAnyPath` → transfer a file outside Documents, Downloads, app data and temp → Expected: rejected before any request | ✅ unit test | 🧪 | 🧪 | |

### File Viewer — Playground: **File viewer tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `openDocumentFromLocalPath(path)` | File viewer → enter absolute path of a file in Documents or Downloads → **openDocumentFromLocalPath()** → Expected: file opens in OS default app (e.g. PDF → Preview / Acrobat); a file elsewhere → error naming `plugins.fileViewer.allowedDirectories` | 🧪 | 🧪 | 🧪 | Uses `shell.openPath` |
| `openDocumentFromUrl(url)` | Enter HTTP URL → **openDocumentFromUrl()** → Expected: opens in the browser; a `file://` URL behaves like `openDocumentFromLocalPath` | 🧪 | 🧪 | 🧪 | |
| `openDocumentFromResources(fileName)` | Enter bundled resource name → **openDocumentFromResources()** → Expected: bundled file opened in default app | 🧪 | 🧪 | 🧪 | |
| Preview aliases | `previewFileFromLocalPath` / `previewFileFromUrl` → Expected: identical behaviour to corresponding `openDocument*` methods | 🧪 | 🧪 | 🧪 | Aliases — same implementation |

### Filesystem — Playground: **Filesystem tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `writeFile()` | Filesystem → enter path + content → **writeFile()** → `readFile()` → Expected: content round-trips correctly | ✅ | ✅ | ✅ | |
| `writeFile()` — recursive | Enter nested path not yet created → enable recursive → **writeFile()** → Expected: parent directories auto-created | ✅ | ✅ | ✅ | |
| `appendFile()` | Write file → **appendFile()** with additional content → `readFile()` → Expected: both strings concatenated | ✅ | ✅ | ✅ | |
| `readFile()` — existing | **readFile()** on written file → Expected: content returned as string or base64 | ✅ | ✅ | ✅ | |
| `readFile()` — nonexistent | **readFile()** on missing path → Expected: error / rejection (not silent) | ✅ | ✅ | ✅ | |
| `stat()` | Filesystem → **stat()** on existing file → Expected: `{ type: 'file', size, mtime, uri }` | ✅ | ✅ | ✅ | |
| `getUri()` | Filesystem → **getUri()** → Expected: absolute `file://` URI for the path + directory combination | ✅ | ✅ | ✅ | |
| `deleteFile()` | Create file → **deleteFile()** → `stat()` → Expected: stat throws / rejects (file gone) | ✅ | ✅ | ✅ | |
| `mkdir()` | Enter directory path → **mkdir()** → `readdir()` → Expected: directory appears in listing | ✅ | ✅ | ✅ | |
| `mkdir()` — recursive | Enter nested path → enable recursive → **mkdir()** → Expected: all intermediate directories created | ✅ | ✅ | ✅ | |
| `readdir()` | Create files in directory → **readdir()** → Expected: array of file/dir entries | ✅ | ✅ | ✅ | |
| `rmdir()` — recursive | Create directory with files → enable recursive → **rmdir()** → Expected: directory and all contents removed; an empty path → error, nothing deleted | ✅ | ✅ | ✅ | Refusal of the whole directory: unit tests only |
| `rename()` | Create file → **rename()** to new path → Expected: file at new path; original path gone | ✅ | ✅ | ✅ | |
| `copy()` | Create file → **copy()** to new path → Expected: both original and copy exist with identical content | ✅ | ✅ | ✅ | |
| Directory: `DOCUMENTS` | Select DOCUMENTS → write/read → Expected: file in system Documents folder | ✅ | ✅ | ✅ | |
| Directory: `DATA` (userData) | Select DATA → Expected: file in Electron `userData` directory | ✅ | ✅ | ✅ | |
| Directory: `LIBRARY` | Select LIBRARY → Expected: file in Application Support / Library directory | ✅ | ✅ | ✅ | |
| Directory: `CACHE` | Select CACHE → Expected: file in system cache directory | ✅ | ✅ | ✅ | |
| Directory: `EXTERNAL` / `EXTERNAL_STORAGE` | Select EXTERNAL → Expected: file in Documents (mapped on desktop) | ✅ | ✅ | ✅ | |
| Directory: absolute path | Select `(absolute path)` → enter full path in path field → Expected: operates on the exact absolute path without any directory prefix | ✅ | ✅ | ✅ | Desktop-only escape hatch; use only for trusted paths from app UI/native dialogs |

### In-App Browser — Playground: **In-app browser tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `openInWebView()` — basic | IAB → enter URL → **openInWebView()** → Expected: new BrowserWindow opens and loads URL | ✅ | ✅ | ✅ | |
| Window width / height | Set width + height → **openInWebView()** → Expected: window opens at specified dimensions | ✅ | ✅ | ✅ | |
| Window minWidth / minHeight | Set min dimensions → resize window below min → Expected: window resists going below minimum | ✅ | ✅ | ✅ | |
| `title` option | Set window title → **openInWebView()** → Expected: title bar shows custom title | ✅ | ✅ | ✅ | |
| `alwaysOnTop` | Enable → **openInWebView()** → Expected: window stays above all other windows | ✅ | ✅ | ✅ | |
| `modal` | Enable → **openInWebView()** → Expected: window is modal to parent (blocks interaction with parent window) | ✅ | ✅ | ✅ | |
| `resizable: false` | Disable resizable → **openInWebView()** → Expected: window cannot be resized by dragging | ✅ | ✅ | ✅ | |
| `fullscreenable: false` | Disable → Expected: fullscreen button greyed out / absent | ✅ | ✅ | ✅ | |
| `closable: false` | Disable → Expected: close button greyed out / absent (macOS) | ✅ | ⚠️ | ✅ | macOS: traffic-light close greyed out · Windows: `closable: false` blokuje zavření okna i přes `close()` z panelu i programaticky — okno nelze zavřít žádným způsobem |
| `movable: false` | Disable → Expected: window cannot be dragged to a new position | ✅ | ✅ | ✅ | |
| `titleBarStyle: 'hidden'` | Select hidden → **openInWebView()** → Expected: no visible title bar; content extends to top edge | ✅ | — | — | macOS only |
| `titleBarStyle: 'hiddenInset'` | Select hiddenInset → Expected: traffic-light buttons inset over content; no title bar background | ✅ | — | — | macOS only |
| `backgroundColor` | Set hex colour → Expected: window background shows colour while page loads | ✅ | ✅ | ✅ | |
| `opacity` | Set opacity (e.g. `0.5`) → Expected: window semi-transparent | ✅ | ✅ | ✅ | |
| Session `partition` | Enter custom partition string → **openInWebView()** → Expected: window uses isolated session (cookies/storage separate from main) | ✅ | ✅ | ✅ | |
| Permission default deny | Open a page in `openInWebView()` that requests camera/microphone without `electron.permissions.allowed` → Expected: permission request is denied; no OS/browser grant persists through a custom partition | 🧪 | 🧪 | 🧪 | Security guard for embedded web content |
| Permission allowlist | Open the same page with `electron.permissions.allowed: ['media']` → Expected: media permission may be granted by Electron/OS; unlisted permissions are still denied | 🧪 | 🧪 | 🧪 | Use narrow per-call allowlists |
| Session `clearCache` | Enable clearCache → **openInWebView()** → Expected: session cache cleared on open | ✅ | ✅ | ✅ | |
| Session `clearStorage` | Enable clearStorage → Expected: session storage cleared on open | ✅ | ✅ | ✅ | |
| Custom user agent | Enter UA string → **openInWebView()** → verify in Network tab of IAB DevTools → Expected: requests carry custom UA | ✅ | ✅ | ✅ | |
| Toolbar shown | Enable showToolbar → Expected: toolbar visible in IAB window | ✅ | ✅ | ✅ | |
| Toolbar hidden | Disable showToolbar → Expected: no toolbar | ✅ | ✅ | ✅ | |
| URL label in toolbar | Toggle showURL → Expected: URL shown / hidden in toolbar | ✅ | ✅ | ✅ | |
| Navigation buttons | Toggle showNavigationButtons → Expected: back/forward buttons visible / hidden | ✅ | ✅ | ✅ | |
| Toolbar position bottom | Enable toolbarBottom → Expected: toolbar rendered at bottom of window | ✅ | ✅ | ✅ | |
| `openExternalLinksInSystemBrowser` | Enable option → open page with external links → click link → Expected: opens in system browser, not inside IAB | ✅ | ✅ | ✅ | |
| `browserClosed` event | Open IAB → close window manually → Expected: `browserClosed` event logged | ✅ | ✅ | ✅ | |
| `browserPageLoaded` event | Open URL → Expected: `browserPageLoaded` fires when page finishes loading | ✅ | ✅ | ✅ | |
| `browserPageNavigationCompleted` event | Open URL → navigate to another page inside IAB → Expected: event with new URL | ✅ | ✅ | ✅ | |
| `close()` | Open IAB → **close()** → Expected: IAB window closes | ✅ | ✅ | ✅ | |
| `removeAllListeners()` | Open IAB → **removeAllListeners()** → close window → Expected: no events logged | ✅ | ✅ | ✅ | |
| `openInSystemBrowser(url)` | IAB → **openInSystemBrowser()** → Expected: URL opens in system default browser | ✅ | ✅ | ✅ | Uses `shell.openExternal` |
| `openInExternalBrowser(url)` | IAB → **openInExternalBrowser()** → Expected: same as system browser | ✅ | ✅ | ✅ | |
| Window menu bar | IAB → Expected: option to disable native window menu bar | ✅ | ⚠️ | ✅ | Windows: nelze vypnout menu bar přes dostupné parametry `openInWebView()` |

### Local Notifications — Playground: **Notifications tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `checkPermissions()` | Notifications → **checkPermissions()** → Expected: `{ display: 'granted' \| 'denied' \| 'prompt' }` | ✅ | ✅ | 🧪 | Unsigned builds may show `denied` on macOS |
| `requestPermissions()` | When not yet granted → **requestPermissions()** → Expected: OS permission dialog; returns `granted` or `denied` | ✅ | ✅ | ✅ | |
| `areEnabled()` | Notifications → **areEnabled()** → Expected: `{ value: true }` if system notifications are on for the app | ✅ | ✅ | ✅ | |
| `schedule()` — immediate | Fill payload (title, body) → **schedule() now** → Expected: notification shown immediately in OS notification centre | ✅ | ✅ | ✅ | |
| `schedule()` — delayed (at) | Set delay (e.g. 3000 ms) → **schedule at +Nms** → wait → Expected: notification appears after delay | ✅ | ✅ | ✅ | |
| `schedule()` — repeating | **schedule(every: second, count: 5, repeats: true)** → Expected: notification fires approximately 5 times at 5-second intervals | ✅ | ✅ | ✅ | |
| `schedule()` — silent flag | Enable silent → schedule → Expected: notification shown without sound | ✅ | ✅ | ✅ | |
| `schedule()` — extra payload | Set extra JSON → schedule → `localNotificationReceived` event → Expected: `notification.extra` matches set JSON | ✅ | ✅ | ✅ | |
| `localNotificationReceived` event | Enable Events → schedule notification → Expected: event fired with full notification data | ✅ | ✅ | ✅ | |
| `localNotificationActionPerformed` event | Click the notification → Expected: event fired with `notification` + `actionId` | ✅ | ✅ | ✅ | |
| `getPending()` | Schedule delayed notification → **getPending()** before it fires → Expected: array contains pending item | ✅ | ✅ | ✅ | |
| `cancel(id)` | Schedule delayed → getPending → **cancel(id)** → Expected: notification not shown; not in getPending() | ✅ | ✅ | ✅ | |
| `getDeliveredNotifications()` | After notification shown → **getDeliveredNotifications()** → Expected: array contains delivered item | ✅ | ✅ | ✅ | |
| `removeDeliveredNotifications(id)` | getDeliveredNotifications → pick id → **removeDeliveredNotifications** → Expected: item removed from OS notification centre | ✅ | ✅ | ✅ | |
| `removeAllDeliveredNotifications()` | After multiple delivered → **removeAllDelivered()** → Expected: notification centre cleared | ✅ | ✅ | ✅ | |
| `registerActionTypes()` | **registerActionTypes()** → **schedule() - now** with the same action type ID → Expected: buttons **Mark as read** and **Open**, plus a reply field on macOS and Windows; each fires `localNotificationActionPerformed` with its `actionId`, the reply also with `inputValue` | ✅ | 🧪 | 🧪 | macOS needs a signed build |
| Channel APIs (Android only) | `createChannel` / `listChannels` / `deleteChannel` | — | — | — | **Android only** — throws or no-ops on desktop |
| Exact notification settings (Android only) | `checkExactNotificationSetting` / `changeExactNotificationSetting` | — | — | — | **Android 13+ only** — throws or no-ops on desktop |

### Network — Playground: **Network tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `getStatus()` | Network → **getStatus()** → Expected: `{ connected: true, connectionType: 'none' \| 'unknown' }` | ✅ | ✅ | 🧪 | `connectionType` does not distinguish ethernet/wifi on desktop |
| `networkStatusChange` — disconnect | Network → **enable listener** → disable network adapter → Expected: `{ connected: false, … }` event | ✅ | ✅ | ✅ | |
| `networkStatusChange` — reconnect | Re-enable adapter → Expected: `{ connected: true, … }` event | ✅ | ✅ | ✅ | |
| Toggle listener off | Network → **disable listener** → disconnect → Expected: no new events logged | ✅ | ✅ | ✅ | |

### Preferences — Playground: **Preferences tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `set(key, value)` | Preferences → enter key + value → **set()** → Expected: no error | ✅ | ✅ | ✅ | |
| `get(key)` existing | After `set()` → **get(same key)** → Expected: returns stored value | ✅ | ✅ | ✅ | |
| `get(key)` nonexistent | **get()** on unknown key → Expected: `{ value: null }` | ✅ | ✅ | ✅ | |
| `remove(key)` | After `set()` → **remove(key)** → `get(key)` → Expected: `{ value: null }` | ✅ | ✅ | ✅ | |
| `clear()` | Store multiple keys → **clear()** → `keys()` → Expected: empty array | ✅ | ✅ | ✅ | |
| `keys()` | After storing N entries → **keys()** → Expected: array with all key names | ✅ | ✅ | ✅ | |
| Persistence across restarts | `set(key, value)` → quit & relaunch → `get(key)` → Expected: value still present | ✅ | ✅ | ✅ | Native preferences use CapacitorStorage/{appId}/preferences.json under userData. |
| `capacitorPlugins.preferences: false` mode | Disable native preferences, store a value, quit and relaunch with the same profile and protocol origin. Read back the same value from the web fallback. | ✅ | 🧪 | 🧪 | Retest Windows and Linux with a fixed origin. A new port gives localStorage a different origin. |

### Privacy Screen — Playground: **Privacy tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `enable()` | Privacy → **enable()** → Expected: no error; `isEnabled()` returns `true` | ✅ | ✅ | 🧪 | Advisory — actual capture prevention depends on OS / window manager |
| `isEnabled()` after enable | Privacy → **isEnabled()** → Expected: `true` | ✅ | ✅ | 🧪 | |
| `disable()` | After `enable()` → **disable()** → `isEnabled()` → Expected: `false` | ✅ | ✅ | 🧪 | |
| Actual capture prevention | `enable()` → attempt screen capture (Screenshot tool / OBS) → Expected: window content blacked out or excluded from capture | ✅ | ✅ | 🧪 | Advisory on macOS / Linux; more reliable on Windows |

### Toast — Playground: **Toast tab**

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `show()` — short duration | Toast → **show(short)** → Expected: OS notification-style toast appears briefly then auto-dismisses | ✅ | ✅ | ✅ | |
| `show()` — long duration | Toast → **show(long)** → Expected: toast visible for longer period | ✅ | ✅ | ✅ | |
| `show()` — position top | Toast → **show(position: top)** → Expected: toast anchored at top of screen | ✅ | ✅ | ✅ | Position mapping depends on OS notification system |
| `show()` — position center | **show(position: center)** → Expected: toast at centre | ✅ | ✅ | ✅ | |
| `show()` — position bottom | **show(position: bottom)** → Expected: toast at bottom | ✅ | ✅ | ✅ | |

---

## Configuration & Infrastructure

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| Splash screen — image | Set `ui.splashScreen.imageSource` → launch app → Expected: splash image displayed while app loads | ✅ | ✅ | 🧪 | |
| Splash screen — backgroundColor | Set `ui.splashScreen.backgroundColor` (hex) → launch → Expected: background colour fills area behind / around splash image | ✅ | ✅ | 🧪 | |
| Splash screen — minDisplayTime | Set `ui.splashScreen.minDisplayTime: 2000` → launch → Expected: splash visible for at least 2 seconds even if app loads faster | ✅ | ✅ | 🧪 | |
| Window state persistence — size | Set `app.persistWindowState: true` → resize window → quit → relaunch → Expected: window reopens at same size | ✅ | ❌ | 🧪 | Windows: not working |
| Window state persistence — position | Resize and move → quit → relaunch → Expected: window reopens at same screen position | ✅ | ❌ | 🧪 | Windows: not working |
| App icon — installer | Provide `icon.png` (1024 × 1024) → build → Expected: `.icns` used on macOS, `.ico` on Windows, `.png` on Linux in installer and app bundle | 🧪 | 🧪 | 🧪 | |
| App icon — runtime Dock / taskbar | Launch app → Expected: custom icon shown in Dock (macOS) / taskbar (Windows) | 🧪 | 🧪 | 🧪 | |
| Tray icon — runtime | Configure `ui.trayMenu` with icon path → launch → Expected: icon appears in system tray / menu bar | 🧪 | 🧪 | 🧪 | |
| Project-root asset paths | Use a project-root path in `electron.config.ts` (e.g. `assets/icon.png`) → `open` → Expected: runtime loads it | ✅ | 🧪 | 🧪 | |
| Plugin settings read | Declare `configSections` in a plugin and set its section in `capacitor.config.ts` → `sync` → build → Expected: the packaged plugin reads it from `capacitor.config.json` | ✅ | ✅ | 🧪 | |
| `capacitorPlugins.preferences: false` | Disable native preferences and check that `@capacitor/preferences` writes to `localStorage` without creating the native preferences file. | ✅ | 🧪 | 🧪 | Verified in a packaged app with a fresh profile. |
| App protocol handler compatibility | Set `app.loadMode: 'protocol'` and leave `app.protocol.handler` unset → Expected: app serves through the default `buffer` handler; set `handler: 'handle'` only when validating Electron's newer protocol API for your target build | ✅ | 🧪 | 🧪 | Loaded with the default buffer handler and the explicit handle option on Electron 45.8.3. |
| CSP — string | Set `security.csp: "default-src 'self'"` → load page → Expected: CSP applied; external resource loads blocked | ✅ | ✅ | 🧪 | |
| CSP — object | Set CSP as `{ "default-src": ["'self'"] }` → Expected: auto-assembled CSP string applied | ✅ | ✅ | 🧪 | |
| CSP — false (disabled) | Set `security.csp: false` → Expected: no CSP header; external resources load freely | ✅ | ✅ | 🧪 | Dev only — not recommended for production |
| CSP — protocol mode direct header | Set `app.loadMode: 'protocol'` and `security.csp: "default-src 'self'"` → load `capacitor-electron://localhost/index.html` and a missing asset in Network panel → Expected: both app and error responses include `Content-Security-Policy` | ✅ | 🧪 | 🧪 | Both handlers supplied CSP on 200 and 404 before webRequest changes. With the usual listener, handle returned two identical policies. |
| Single instance lock | Set `app.singleInstance: true` → launch second instance → Expected: second instance exits; first window gains focus | ✅ | ✅ | 🧪 | Required for Windows deep linking |
| `loadMode: 'server'` | Set `app.loadMode: 'server'` → launch → verify URL in DevTools → Expected: app served from `http://127.0.0.1:<port>` instead of `file://` | ✅ | 🧪 | 🧪 | Confirmed the loopback URL in a packaged app. No devices attached. |
| `loadMode: 'file'` IPC trust | In a packaged file-mode build, navigate the main window to a local HTML file outside `resources/app/` → Expected: privileged IPC from that file is rejected; app files under `resources/app/` remain trusted | 🧪 | 🧪 | 🧪 | Security guard: local files are not automatically trusted |
| Vite dev URL | Set `dev.url` in config → `open` → Expected: Electron loads from that URL | ✅ | ✅ | 🧪 | |
| Electron hot-restart on main change | `open` → edit `electron/dist/main.cjs` → save → Expected: Electron main process restarts; window reloads | ✅ | ✅ | ✅ | Verified with edits to main.ts on Ubuntu and Windows ARM64 |
| Renderer reload on preload change | `open` → edit `electron/dist/preload.cjs` → save → Expected: renderer reloads automatically | ✅ | ✅ | ✅ | Verified the new preload value in the same window on Ubuntu and Windows ARM64 |
| `window.Electron` bridge | Launch → DevTools console → `window.Electron` → Expected: object with all bridge methods present | ✅ | ✅ | 🧪 | |
| `window._CapElectron` bridge | Launch → DevTools → `window._CapElectron` → Expected: internal Capacitor IPC bridge object present | ✅ | ✅ | 🧪 | |
| Sandbox compatibility | Set `webPreferences.sandbox: true` → launch → Expected: all `window.Electron` bridge functions still work via `contextBridge` | 🧪 | 🧪 | 🧪 | |
| electron-builder — macOS `.dmg` | Build for mac → Expected: `.dmg` mounts; drag to Applications; launches; no Gatekeeper block | 🧪 | — | — | Code signing required for Gatekeeper |
| electron-builder — Windows NSIS | Build for win → Expected: `.exe` NSIS installer runs cleanly; app installs and launches | — | 🧪 | — | |
| electron-builder — Linux .deb | Install, launch with sandbox and update using the local feed | — | — | ✅ | Ubuntu ARM64 test app, see follow-up checks |
| electron-builder — optional AppImage | Launch on a system supporting sandboxed AppImages | — | — | 🧪 | |
| Production packaging smoke test | Packaged app → launch without dev server → Expected: `electron-init.js` loads; dialogs, filesystem, notifications work | ⚠️ | ⚠️ | 🧪 | Installer issues on macOS and Windows |

---

## Template: New Project

| Feature | Steps / Expected | macOS | win | lin | Notes |
|---------|-----------------|-------|-----|-----|-------|
| `electron/` generation | `npx cap-electron add` on fresh project → Expected: `electron/` created with `main.ts`, `preload.ts`, `user/`, `plugins/`, `capacitor-plugins/`, `package.json` | ✅ | ✅ | 🧪 | |
| `template-plugin` generation | Generate plugin template → Expected: plugin scaffold with correct structure, main/preload entry points, and exports | 🧪 | 🧪 | 🧪 | |
| System vs user files | Run `upgrade` → Expected: `main.ts`/`preload.ts` overwritten; `electron/user/` files fully preserved | ✅ | ✅ | 🧪 | |
| `capacitor-plugins/generated/` regeneration | Run `sync` → Expected: contents regenerated to match installed plugin list | ✅ | ✅ | 🧪 | |
| Hot reload in development | `open` → edit renderer source → Expected: changes reflected without manual restart | ✅ | 🧪 | 🧪 | |
| Production build & packaging | `npx cap-electron build` → launch packaged app → Expected: core features work in packaged build | ⚠️ | ⚠️ | 🧪 | Installer issues on both platforms |
