import { defineConfig, devices } from '@playwright/test';

/**
 * E2E: 웹판(빌드 결과를 vite preview로) + 데스크톱(Electron, 빌드 결과).
 * 먼저 `pnpm build`를 돌린다. 리눅스에서 데스크톱 테스트는 xvfb-run 아래에서 돈다.
 */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { trace: 'off', screenshot: 'only-on-failure' },
  projects: [
    {
      name: 'web',
      testDir: 'e2e/web',
      use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:4173/' },
    },
    {
      name: 'web-phone',
      testDir: 'e2e/web',
      grep: /@phone/,
      use: { ...devices['Pixel 7'], baseURL: 'http://localhost:4173/' },
    },
    { name: 'desktop', testDir: 'e2e/desktop' },
  ],
  webServer: {
    command: 'pnpm --filter @uma/web preview',
    url: 'http://localhost:4173/',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
