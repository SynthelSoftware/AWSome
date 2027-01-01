import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'vite';
import { ConfigError, loadConfig, usage } from '../apps/server/src/config.ts';

const webPort = 5173;
const args = process.argv.slice(2);

if (existsSync('.env')) process.loadEnvFile('.env');

try {
  const config = loadConfig(args, process.env);
  if (config) await start(config.port);
  else console.log(usage);
} catch (error) {
  // Vite reports a busy port as a plain error that already names the port.
  const known =
    error instanceof ConfigError || (error instanceof Error && /Port \d+/.test(error.message));
  if (!known) throw error;
  console.error(error.message);
  if (!(error instanceof ConfigError)) {
    console.error(`Stop the program using port ${webPort}, then run this again.`);
  }
  process.exitCode = 1;
}

async function start(apiPort: number) {
  const web = await createServer({
    root: 'apps/web',
    server: {
      port: webPort,
      strictPort: true,
      // Keeps the browser's Host header, which the API compares with Origin.
      proxy: { '/api': { target: `http://127.0.0.1:${apiPort}`, changeOrigin: false } },
    },
  });
  try {
    await web.listen();
  } catch (error) {
    // Open file watchers would otherwise keep this process alive.
    await web.close();
    throw error;
  }

  const api = spawn(process.execPath, ['--watch', 'apps/server/src/main.ts', ...args], {
    stdio: 'inherit',
    env: { ...process.env, AWSOME_DEVELOPMENT: '1' },
  });
  web.printUrls();

  const stop = () => {
    api.kill();
    void web.close().then(() => process.exit());
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  api.once('exit', stop);
}
