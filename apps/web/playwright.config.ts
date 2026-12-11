import { defineConfig, devices } from '@playwright/test';

const WEB_URL = process.env.E2E_WEB_URL ?? 'http://127.0.0.1:3000';
const GAME_SERVER_URL =
  process.env.NEXT_PUBLIC_GAME_SERVER_URL ?? 'http://127.0.0.1:4000';
const TEST_AUTH_SECRET =
  process.env.TEST_AUTH_SECRET ?? 'e2e-local-test-secret-0123456789';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  use: {
    baseURL: WEB_URL,
    trace: 'on-first-retry',
  },
  webServer: [
    {
      command: 'node ../game-server/dist/index.js',
      url: `${GAME_SERVER_URL}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        NODE_ENV: 'development',
        PORT: '4000',
        ENABLE_TEST_AUTH: 'true',
        TEST_AUTH_SECRET,
        CORS_ORIGIN: 'http://127.0.0.1:3000,http://localhost:3000',
      },
    },
    {
      command: 'pnpm exec next dev --port 3000 -H 127.0.0.1',
      url: WEB_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        NODE_ENV: 'development',
        ENABLE_TEST_AUTH: 'true',
        TEST_AUTH_SECRET,
        NEXT_PUBLIC_GAME_SERVER_URL: GAME_SERVER_URL,
      },
    },
  ],
  projects: [
    {
      name: 'chromium-desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'mobile-portrait',
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      },
    },
  ],
});
