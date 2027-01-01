#!/usr/bin/env node
// The installed command: starts the emulator, then AWSome, and opens the browser.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { identity } from '@awsome/shared';
import { usage } from './config.ts';
import { startEmulator, stopEmulator } from './emulator.ts';
import { getConnectionStatus } from './floci.ts';
import { createPackageUpdater, updateCommand } from './packageUpdate.ts';
import { readConfig, startServer } from './serve.ts';
import { createTelemetry } from './telemetry.ts';

const help = `Usage: awsome [options]   Start the emulator and the console
       awsome stop        Stop the emulator. Its data stays.

${usage.replace('  --help ', '  --no-open                Do not open the browser\n  --version                Show the version\n  --help ')}`;

const given = process.argv.slice(2);
const args = given.filter((arg) => arg !== '--no-open');
if (args[0] === 'stop' && args.length === 1) {
  process.exitCode = (await stopEmulator()) ? 0 : 1;
} else if (args.includes('--version')) {
  console.log(identity.version);
} else {
  // A .env file is not read: the command may run in the folder of another project.
  const config = readConfig(args, help);
  const { command, automatic } = updateCommand(import.meta.dirname);
  const telemetry = createTelemetry({
    env: process.env,
    installedWith: !automatic
      ? 'one-time'
      : command[0] === 'brew'
        ? 'homebrew'
        : (command[0] as 'npm' | 'pnpm' | 'yarn' | 'bun'),
    readEmulator: async () => config && getConnectionStatus(config.endpoint),
  });
  if (!config && process.exitCode) telemetry.failed('config-invalid');
  if (config && (await startEmulator(config.endpoint, telemetry.failed))) {
    startServer(config, {
      webRoot: path.join(import.meta.dirname, 'web'),
      telemetry,
      createUpdater: createPackageUpdater,
      onReady: (url) => {
        console.log('Press Ctrl+C to stop. The emulator keeps running until "awsome stop".');
        if (given.length === args.length && !process.env.AWSOME_RESTARTED) openBrowser(url);
        // An update starts this command again, while the page is still open.
        process.env.AWSOME_RESTARTED = '1';
      },
    });
  } else if (config) process.exitCode = 1;
}

function openBrowser(url: string) {
  const [command, ...rest] =
    process.platform === 'darwin'
      ? ['open', url]
      : process.platform === 'win32'
        ? ['rundll32', 'url.dll,FileProtocolHandler', url]
        : ['xdg-open', url];
  // Without a browser, such as on a server, the address in the terminal is enough.
  spawn(command!, rest, { stdio: 'ignore', detached: true })
    .on('error', () => undefined)
    .unref();
}
