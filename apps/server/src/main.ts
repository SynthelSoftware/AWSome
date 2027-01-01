import { existsSync } from 'node:fs';
import path from 'node:path';
import { serve } from '@hono/node-server';
import { identity } from '@awsome/shared';
import { createApp } from './app.ts';
import { ConfigError, loadConfig, usage, type Config } from './config.ts';

const hostname = '127.0.0.1';
const webRoot = path.join(import.meta.dirname, '../../web/dist');

// Does not override variables that are already set.
if (existsSync('.env')) process.loadEnvFile('.env');

const config = readConfig();
if (config) start(config);

function readConfig(): Config | undefined {
  try {
    const loaded = loadConfig(process.argv.slice(2), process.env);
    if (!loaded) console.log(usage);
    return loaded;
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    console.error(`Configuration problem:\n${error.message}\n\nRun with --help for all options.`);
    process.exitCode = 1;
    return undefined;
  }
}

function start(config: Config) {
  for (const warning of config.warnings) console.warn(`Warning: ${warning}`);

  const hasWeb = existsSync(path.join(webRoot, 'index.html'));
  const app = createApp(config, hasWeb ? webRoot : undefined);
  const server = serve({ fetch: app.fetch, hostname, port: config.port }, () => {
    console.log(`${identity.displayName} is running at http://localhost:${config.port}`);
    if (!hasWeb) console.log('Serving only the API. To add the web app, run: npm run build');
    console.log(`Emulator endpoint: ${config.endpoint.url.origin}`);
  });
  // Node ends requests after 5 minutes by default, which would cut off large uploads.
  if ('requestTimeout' in server) server.requestTimeout = 0;
  server.on('error', (error: NodeJS.ErrnoException) => {
    console.error(describeListenError(error, config.port));
    process.exit(1);
  });
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      server.close(() => process.exit(0));
      if ('closeAllConnections' in server) server.closeAllConnections();
    });
  }
}

function describeListenError(error: NodeJS.ErrnoException, port: number): string {
  if (error.code === 'EADDRINUSE') {
    return `Port ${port} is already in use. Stop the other program, or choose another port with --port ${port + 1}.`;
  }
  if (error.code === 'EACCES') {
    return `Your system does not allow listening on port ${port}. Choose one above 1023 with --port 3000.`;
  }
  return `Could not listen on port ${port}: ${error.message}`;
}
