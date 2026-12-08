import { defineConfig } from 'playwright/test';

/**
 * Browser smoke test: `npm run test:e2e`. Boots the Vite dev server (the `__game` QA hook
 * exists only in dev builds) on a fixed loopback port and drives the offline client.
 * Needs Playwright's Chromium: `npx playwright install chromium` once (CI: cache
 * ~/.cache/ms-playwright keyed on the Playwright version).
 */
const PORT = 5417;
const BASE = `http://127.0.0.1:${PORT}/play/peoples-bitcoin/`;

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  reporter: 'list',
  outputDir: '../test-results/e2e',
  use: {
    baseURL: BASE,
    viewport: { width: 1280, height: 720 },
    trace: 'retain-on-failure',
    launchOptions: {
      // Software WebGL so the client renders headless on any machine.
      args: [
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
        '--mute-audio',
        // Nothing resolves except loopback, on top of the per-request guard in netguard.ts.
        '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1',
      ],
    },
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: {
    command: `npx vite --host 127.0.0.1 --port ${PORT} --strictPort`,
    cwd: '..',
    url: BASE,
    // Never attach to some other server that happens to hold the port.
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
