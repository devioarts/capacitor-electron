import type { Configuration } from 'electron-builder';

// appId/productName come from electron.config.ts (cap-electron build passes them through).
const config: Configuration = {
  directories: {
    output: 'release',
  },
  files: [
    'dist/**/*',
    // Plugins read their capacitor.config sections from this file at runtime.
    { from: 'electron', to: '.', filter: ['capacitor.config.json'] },
    'dist-electron/**/*',
    'public/assets/**/*',
  ],
  protocols: {
    name: 'CapacitorJS Playground',
    schemes: ['capelectron'],
  },
  mac: {
    target: ['dmg', 'zip'],
    icon: 'public/assets/icon.png',
    extendInfo: { NSUserNotificationAlertStyle: 'alert' },
  },
  win: {
    target: ['nsis'],
    icon: 'public/assets/icon.png',
  },
  linux: {
    target: ['deb'],
    icon: 'public/assets/icon.png',
  },
};

export default config;
