// End-to-end tests (step 5): the production build served by `vite preview`, on the fictional
// demo server only (server/demo.ts, never real data or a real database). Each test starts with empty browser storage
// and a fresh server.
import { defineConfig, devices } from '@playwright/test'

const PORT = 5183

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  fullyParallel: true,
  // Each test runs its own Chrome; the default (half the cores, 6 here) overloaded this machine.
  workers: 4,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    // The installed Chrome, so no browser download is needed. Playwright runs it with a fresh temporary profile.
    channel: 'chrome',
    locale: 'ar',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: { ...devices['Pixel 7'], channel: 'chrome' }, testIgnore: '*.desktop.e2e.ts' },
  ],
  webServer: {
    command: `node scripts/build-demo-index.ts && vite build && vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
