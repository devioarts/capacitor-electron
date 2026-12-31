import type { CapacitorConfig } from '@capacitor/cli';

// Electron's own settings live in electron.config.ts.
const config: CapacitorConfig = {
  appId:   'com.devioarts.example.electron',
  appName: 'CapacitorJS Playground',
  webDir:  'dist',
};

export default config;
