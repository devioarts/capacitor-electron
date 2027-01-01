// Capacitor-only extensions to @devioarts/electron's own config types, added via
// declaration merging — electron.config.ts stays a plain @devioarts/electron
// ElectronConfig, just with these extra fields available. Applies to the whole
// TS program once any file imports from @devioarts/capacitor-electron/main (e.g.
// electron/main.ts), regardless of whether electron.config.ts itself imports anything
// from this package — ambient module augmentation is program-wide, not per-file.
import type {} from '@devioarts/electron';

declare module '@devioarts/electron' {
  interface ElectronAppProtocolConfig {
    /**
     * Which user-writable Capacitor file-route assets may be served by `Capacitor.convertFileSrc()`.
     * - `'passive'` serves only common image, media, and font extensions. Default.
     * - `'all'` serves any file under the mapped roots.
     * - `{ extensions: ['.pdf', '.svg'] }` serves only the listed extensions.
     */
    capacitorFileAccess?: 'passive' | 'all' | { extensions: string[] };
  }

  interface ElectronConfig {
    /**
     * Name of the folder with the user's data (`app.getPath('userData')`). Default: `appName`.
     * Changing it, or `appName` without it, makes the app start with empty storage.
     */
    userDataName?: string;
    /** Switches for built-in Capacitor plugin implementations. */
    capacitorPlugins?: {
      /** Native @capacitor/preferences implementation. Set false to use its web/localStorage fallback. Default: true. */
      preferences?: boolean;
      filesystem?: {
        /**
         * Lets @capacitor/filesystem calls without `directory` and @capacitor/file-transfer reach any
         * file the user can, not only those in the mapped directories. Needed for files picked in a system dialog. Default: false.
         */
        allowAnyPath?: boolean;
      };
    };
  }
}
