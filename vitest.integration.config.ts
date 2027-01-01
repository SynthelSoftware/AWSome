import { defineConfig } from 'vitest/config';

// Needs a running emulator: docker compose up -d --wait
export default defineConfig({
  test: {
    include: ['apps/server/src/**/*.integration.test.ts', 'scripts/*.integration.test.ts'],
    // The emulator answers slowly while it starts containers.
    testTimeout: 20_000,
  },
});
