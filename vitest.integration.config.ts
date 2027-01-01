import { defineConfig } from 'vitest/config';

// Needs a running emulator: docker compose up -d --wait
export default defineConfig({ test: { include: ['apps/server/src/**/*.integration.test.ts'] } });
