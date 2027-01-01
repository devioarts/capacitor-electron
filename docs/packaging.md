# Packaging, signing and updates

```bash
npx cap-electron build
```

The command builds your web app with its `build` script, bundles the Electron sources into `dist-electron/` and creates installers in `release/`. Add `mac`, `win` or `linux` to choose the system.

| System | Default installer | Architectures |
|---|---|---|
| macOS | `.dmg` | x64, arm64 |
| Windows | `.exe` (NSIS) | x64, arm64 |
| Linux | `.deb` | x64, arm64 |

Build on the system you build for. electron-builder can create some installers on another system, but signing and native modules often need the real one.

Packaging is done by [electron-builder](https://www.electron.build/v26/docs/) 26. Everything in its documentation can go into `electron-builder.config.ts`. The examples below show only the parts to change, so merge them into the existing `mac`, `win` and `linux` sections.

## Before the first build

1. Install `electron-builder` in the project root: `npm install --save-dev electron-builder@^26.18.1`.
2. Set `version` in the root `package.json`. The installed app reports this version and the updater compares it.
3. Choose the final `appId` and `appName`. Changing them in a released app [separates it from its data](configuration.md#app-data-folder).
4. Replace `assets/icon.png`, at least 512×512 px. See [Icons](icons.md).
5. For Linux, add `homepage` and an author with an email address to the root `package.json`:

```json
{
  "homepage": "https://example.com",
  "author": { "name": "Example", "email": "support@example.com" }
}
```

## What is in the package

- The web build from `app.distDir`, the bundled Electron sources and `assets/`. Add other folders to `files`. The copy in `electron/app/` isn't used.
- Every package in `dependencies` of the root `package.json`. Move build tools to `devDependencies` to keep the app small.

Files inside the packaged app are read-only. Write to the [app data folder](configuration.md#app-data-folder), for example with `Directory.Data`.

After packaging, the command checks that your page loads `electron-init.js`. If it fails with `Don't release this build`, follow [Troubleshooting](troubleshooting.md#dont-release-this-build).

## Signing

Without a signature, macOS and Windows warn users or refuse to open the downloaded app. electron-builder signs during the build when it finds a certificate.

> The signing steps below come from electron-builder's documentation. We have tested this package only with unsigned builds.

Never commit certificates or passwords. Pass them as environment variables.

### macOS

You need a *Developer ID Application* certificate from a paid Apple Developer account. electron-builder finds it in the Keychain, or takes it from `CSC_LINK` (file or base64) and `CSC_KEY_PASSWORD`.

Apple must also notarize the app. This happens during the build when one of these sets of variables is present:

| Method | Variables |
|---|---|
| API key, recommended | `APPLE_API_KEY`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER` |
| Apple ID | `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` |
| Saved in the Keychain | `APPLE_KEYCHAIN`, `APPLE_KEYCHAIN_PROFILE` |

Keep the same signing identity for all versions. Secure storage, updates and notification buttons depend on it.

To build without signing, for example for a test:

```bash
CSC_IDENTITY_AUTO_DISCOVERY=false npx cap-electron build mac
```

### Windows

With a certificate file, set `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD`. For Microsoft's cloud signing, set `win.azureSignOptions`. Certificates on a hardware token need their own setup, see [Windows code signing](https://www.electron.build/docs/features/code-signing/code-signing-win/); parts of that page describe electron-builder 27.

### Stopping unsigned releases

electron-builder finishes the build even when it finds no certificate. To make it fail instead:

```typescript
// electron-builder.config.ts
forceCodeSigning: true,
```

## Linux

The default `.deb` sets up the AppArmor profile that the Chromium sandbox needs on Ubuntu. Prefer it.

### AppImage

Add `'AppImage'` to `linux.target` and keep `appImage.executableArgs` set to `[]`. Otherwise its desktop entry always turns the sandbox off.

An AppImage has two limits:

- On systems that restrict user namespaces, such as Ubuntu 24.04, it runs without the sandbox and logs a warning. Offer the `.deb` there.
- It needs `libfuse.so.2`, which Ubuntu 26.04 doesn't install by default. Without it, the app doesn't start until the user installs the library or sets `APPIMAGE_EXTRACT_AND_RUN=1`.

### Changing the package type

An installed app updates only to its own package type. Keep publishing every type your users have.

To run the app in development on Ubuntu, see [Linux setup](../README.md#linux-setup).

## Updates

[Auto-updater](auto-updater.md) describes the configuration and the events. Packaging decides whether updates can work:

| System | Requirement |
|---|---|
| macOS | A signed app, and `mac.target: ['dmg', 'zip']`. The updater downloads the `.zip`; the default configuration builds only the `.dmg`. |
| Windows | The default NSIS installer |
| Linux | The same package type as the installed one. Installing a `.deb` asks for administrator rights. |

Upload all files from one build together, including the `latest*.yml` files. They list the versions and checksums of the installers.

## What has been tested

Packaged apps were started on macOS (Apple Silicon), Windows 11 ARM and Ubuntu 26.04 ARM. The Windows x64 installer was tested only on an ARM computer.

Not tested yet: signed builds, a physical x64 computer, x64 Linux packages, updates on macOS and from a public server, and Snap packages. Try these yourself before you depend on them.

## Before a release

1. Raise `version` in the root `package.json`.
2. Build, and install the result on a clean system.
3. Start the app twice and check that data from the first run is there.
4. Try every plugin you use.
5. Update from the previous release and check the data again.
