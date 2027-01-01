import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { serve } from '@hono/node-server';
import { identity } from '@awsome/shared';
import { createApp } from './app.ts';
import { ConfigError, loadConfig, usage, type Config } from './config.ts';
import type { Telemetry } from './telemetry.ts';
import type { Updater } from './update.ts';

const hostname = '127.0.0.1';

/** Explains a problem and returns undefined when there is nothing to start. */
export function readConfig(args: string[], help = usage): Config | undefined {
  try {
    const loaded = loadConfig(args, process.env);
    if (!loaded) console.log(help);
    return loaded;
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    console.error(`Configuration problem:\n${error.message}\n\nRun with --help for all options.`);
    process.exitCode = 1;
    return undefined;
  }
}

interface Options {
  /** The folder of the built web app. */
  webRoot: string;
  createUpdater: (options: { restart: () => void }) => Updater;
  telemetry: Telemetry;
  onReady?: (url: string) => void;
}

export function startServer(
  config: Config,
  { webRoot, createUpdater, telemetry, onReady }: Options,
) {
  for (const warning of config.warnings) console.warn(`Warning: ${warning}`);

  const hasWeb = existsSync(path.join(webRoot, 'index.html'));
  // Waits until the browser has read the result.
  const updater = createUpdater({ restart: () => setTimeout(replace, 3000) });
  const app = createApp(config, hasWeb ? webRoot : undefined, updater, telemetry);
  const server = serve({ fetch: app.fetch, hostname, port: config.port }, () => {
    console.log(`${identity.displayName} is running at http://localhost:${config.port}`);
    if (!hasWeb) console.log('Serving only the API. To add the web app, run: npm run build');
    console.log(`Emulator endpoint: ${config.endpoint.url.origin}`);
    telemetry.started(performance.now());
    onReady?.(`http://localhost:${config.port}`);
  });
  process.once('exit', telemetry.save);
  // Node ends requests after 5 minutes by default, which would cut off large uploads.
  if ('requestTimeout' in server) server.requestTimeout = 0;
  server.on('error', (error: NodeJS.ErrnoException) => {
    console.error(describeListenError(error, config.port));
    const codes = { EADDRINUSE: 'port-in-use', EACCES: 'port-denied' } as const;
    telemetry.failed(codes[error.code as keyof typeof codes] ?? 'listen-failed');
    process.exit(1);
  });
  const close = (done: () => void) => {
    server.close(done);
    if ('closeAllConnections' in server) server.closeAllConnections();
  };
  let stop = () => close(() => process.exit(0));
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => stop());

  /** Runs the new version as a child, so that it keeps this terminal and stops with it. */
  function replace() {
    close(() => {
      console.log('Restarting with the new version');
      // Homebrew may have replaced Node.js too.
      const node = existsSync(process.execPath) ? process.execPath : 'node';
      const next = spawn(node, process.argv.slice(1), { stdio: 'inherit' });
      stop = () => next.kill('SIGTERM');
      next.once('exit', (code) => process.exit(code ?? 0));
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
