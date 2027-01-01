import type {} from '@devioarts/capacitor-electron';
import type { ElectronConfig } from '@devioarts/electron';

const config: ElectronConfig = {
  appId: 'com.devioarts.example.electron',
  appName: 'CapacitorJS Playground',

  dev: {
    // E2E tests run their own dev server on another port.
    url: process.env['DAE_DEV_URL'] ?? 'http://localhost:5173',
    // E2E tests launch the app with NODE_ENV=test.
    openDevTools: process.env['NODE_ENV'] !== 'test',
  },

  app: {
    loadMode: 'protocol',
    protocol: { scheme: 'capacitor-electron' },
    distDir: 'dist',
    singleInstance: true,
    deepLinkingScheme: 'capelectron',
    appLauncherSchemes: ['capelectron'],
  },

  browserWindow: {
    width: 1200,
    height: 800,
    center: true,
    icon: 'public/assets/icon.png',
  },

  security: {
    csp: false,
    // Lets the Session page exercise setProxy()/setUserAgent().
    allowSessionOverrides: true,
    // Lets the Capture page list screens and windows.
    allowedPermissions: ['display-capture'],
  },

  // Lets the Filesystem and File transfer pages use absolute paths.
  capacitorPlugins: { filesystem: { allowAnyPath: true } },

  // Lets the File viewer page open local files from these folders.
  plugins: { fileViewer: { allowedDirectories: ['documents', 'downloads'] } },

  ui: {
    splashScreen: {
      image: 'public/assets/splash.svg',
      width: 400,
      height: 280,
      backgroundColor: 'transparent',
      minDisplayTime: 1200,
    },
    appMenu: { enabled: true, editMenu: false, viewMenu: true },
    contextMenu: { enabled: true },
    dockMenu: { enabled: true },
    trayMenu: {
      enabled: process.env['NODE_ENV'] !== 'test',
      icon: 'public/assets/tray.png',
      tooltip: 'cap-electron playground',
      minimizeToTray: false,
    },
  },
};

export default config;
