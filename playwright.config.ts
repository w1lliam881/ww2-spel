import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests run against `vite preview` (run `npm run build` first).
 * PW_CHROMIUM_PATH points at a preinstalled Chromium when the pinned Playwright version cannot find
 * its own browser (local sandbox); unset, Playwright uses its bundled browser (CI installs it).
 */
const PORT = 4173;
const chromiumPath = process.env.PW_CHROMIUM_PATH;
const executablePath = chromiumPath && existsSync(chromiumPath) ? chromiumPath : undefined;

export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: true,
  retries: 0,
  reporter: process.env.CI ? 'list' : 'line',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'off',
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: `npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
