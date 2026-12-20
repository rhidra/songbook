import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';

// CI runs WebKit with iPhone emulation (the target). Locally we fall back to the
// pre-installed Chromium with the same device metrics when WebKit isn't available.
const local = existsSync('/opt/pw-browsers/chromium') && !process.env.CI;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:4173', trace: 'off', serviceWorkers: 'block' },
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --host 127.0.0.1',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: true,
    timeout: 120_000,
  },
  projects: [
    local
      ? {
          name: 'iphone-chromium',
          use: { ...devices['iPhone 14'], defaultBrowserType: 'chromium', launchOptions: { executablePath: '/opt/pw-browsers/chromium' } },
        }
      : { name: 'iphone-webkit', use: { ...devices['iPhone 14'] } },
  ],
});
