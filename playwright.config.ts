import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.PLAYTEST_URL ?? 'http://127.0.0.1:5187';
const browser = process.env.PLAYTEST_BROWSER === 'chromium' ? {} : { channel: 'msedge' };

export default defineConfig({
  testDir: './tests/playtest',
  use: { baseURL, ...browser, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Edge'], viewport: { width: 1280, height: 900 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
  ],
  ...(process.env.PLAYTEST_URL ? {} : { webServer: {
    command: 'npm run dev --workspace @ghostwake/web-client -- --port 5187',
    url: baseURL,
    reuseExistingServer: true,
  } }),
});