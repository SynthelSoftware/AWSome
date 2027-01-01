// Starts AWSome from its source code.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { readConfig, startServer } from './serve.ts';
import { getConnectionStatus } from './floci.ts';
import { createTelemetry } from './telemetry.ts';
import { createUpdater } from './update.ts';

// Does not override variables that are already set.
if (existsSync('.env')) process.loadEnvFile('.env');

const config = readConfig(process.argv.slice(2));
if (config) {
  startServer(config, {
    webRoot: path.join(import.meta.dirname, '../../web/dist'),
    telemetry: createTelemetry({
      env: process.env,
      installedWith: 'source',
      readEmulator: () => getConnectionStatus(config.endpoint),
    }),
    createUpdater: ({ restart }) =>
      createUpdater({ development: process.env.AWSOME_DEVELOPMENT === '1', restart }),
  });
}
