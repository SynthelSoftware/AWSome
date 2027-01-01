import { defineConfig } from 'vitest/config';

// Needs a running emulator: docker compose up -d --wait
export default defineConfig({
  test: {
    include: ['tests/**/*.integration.test.ts'],
    // The emulator answers slowly while it starts containers.
    testTimeout: 20_000,
  },
});
