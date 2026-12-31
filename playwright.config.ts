import { defineConfig } from '@playwright/test';

// Not Vite's default port, and never reused: another project's dev server may be running there.
const DEV_SERVER_URL = 'http://localhost:5183';
// Read by tests/e2e/app.spec.ts and playground/electron.config.ts.
process.env['DAE_DEV_URL'] = DEV_SERVER_URL;

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  timeout: 30_000,
  // Each test file gets its own Electron process.
  workers: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  webServer: {
    command: 'npm run dev -- --host localhost --port 5183',
    cwd: './playground',
    url: DEV_SERVER_URL,
    reuseExistingServer: false,
    timeout: 120_000,
  },
  use: {
    // Screenshot on failure for easier debugging.
    screenshot: 'only-on-failure',
  },
});
