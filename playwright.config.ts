import { defineConfig } from '@playwright/test';

const server = (port: number, endpoint: string) => ({
  command: `node apps/server/src/main.ts --port ${port} --endpoint ${endpoint}`,
  url: `http://localhost:${port}/api/system/config`,
  reuseExistingServer: false,
  // Tests are not usage, whatever was chosen on this computer.
  env: { DO_NOT_TRACK: '1' },
});

// Needs "npm run build" and a running emulator. Uses installed Chrome, so nothing is downloaded.
export default defineConfig({
  // The emulator answers slowly while it starts containers for other tests.
  expect: { timeout: 10_000 },
  testDir: 'tests/e2e',
  fullyParallel: true,
  timeout: 40_000,
  forbidOnly: Boolean(process.env.CI),
  use: {
    baseURL: 'http://localhost:3100',
    channel: 'chrome',
    trace: 'retain-on-failure',
    // Otherwise every test would begin with the question for a name.
    storageState: {
      cookies: [],
      origins: [3100, 3101].map((port) => ({
        origin: `http://localhost:${port}`,
        localStorage: [{ name: 'userName', value: 'Tester' }],
      })),
    },
  },
  webServer: [
    server(3100, process.env.AWS_ENDPOINT_URL ?? 'http://localhost:4566'),
    // Nothing listens on port 1, so this one shows the offline state.
    server(3101, 'http://127.0.0.1:1'),
  ],
});
