import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import net from 'node:net';
import type { SystemConfig } from '@awsome/shared';
import { ConfigError, loadConfig, type Config } from '../apps/server/src/config.ts';
import { getConnectionStatus } from '../apps/server/src/floci.ts';

interface Problem {
  what: string;
  why: string;
  fix: string;
}

let failures = 0;
const pass = (text: string) => console.log(`OK    ${text}`);
const skip = (text: string) => console.log(`SKIP  ${text}`);
function fail({ what, why, fix }: Problem) {
  failures++;
  console.log(`FAIL  ${what}\n      Why:  ${why}\n      Fix:  ${fix}`);
}

const byPlatform = (fixes: { darwin: string; win32: string; linux: string }) =>
  process.platform === 'darwin' || process.platform === 'win32'
    ? fixes[process.platform]
    : fixes.linux;

pass(`Node.js ${process.versions.node}`);
checkNpm();
const config = checkConfig();
if (checkDocker()) checkContainer();
else skip('Floci container: needs a working Docker engine');
if (config) {
  await checkEmulator(config);
  await checkPort(config.port, 'the local server', 'Choose another port with --port or PORT');
}
await checkPort(5173, 'npm run dev', 'Stop the other program');

console.log(failures ? `\n${failures} problem(s) found.` : '\nEverything is ready.');
process.exitCode = failures ? 1 : 0;

function checkNpm() {
  // On Windows npm is a script, which only a shell can start. The command is a fixed string.
  const npm = spawnSync('npm --version', { shell: true, encoding: 'utf8' });
  if (npm.status === 0) return pass(`npm ${npm.stdout.trim()}`);
  fail({
    what: 'npm was not found',
    why: 'It installs the dependencies and runs every project command.',
    fix: 'Reinstall Node.js from https://nodejs.org, which includes npm.',
  });
}

function checkConfig(): Config | undefined {
  try {
    if (existsSync('.env')) process.loadEnvFile('.env');
    const loaded = loadConfig(process.argv.slice(2), process.env);
    pass('Configuration is valid');
    for (const warning of loaded?.warnings ?? []) console.log(`WARN  ${warning}`);
    return loaded;
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    fail({
      what: `Configuration: ${error.message}`,
      why: 'The server refuses to start with this setting.',
      fix: 'Correct it in .env, your environment or the command. See .env.example.',
    });
    return undefined;
  }
}

function checkDocker(): boolean {
  const docker = spawnSync('docker', ['info', '--format', '{{.ServerVersion}} {{.OSType}}'], {
    encoding: 'utf8',
    timeout: 15_000,
  });
  if (docker.error && 'code' in docker.error && docker.error.code === 'ENOENT') {
    fail({
      what: 'The docker command was not found',
      why: 'Floci, the emulator, runs in a container.',
      fix: byPlatform({
        darwin: 'Install Docker Desktop, or Colima with: brew install colima docker docker-compose',
        win32: 'Install Docker Desktop.',
        linux:
          'Install Docker Engine with the Compose plugin: https://docs.docker.com/engine/install',
      }),
    });
    return false;
  }
  if (docker.status !== 0) {
    fail({
      what: 'The Docker engine is not answering',
      why: 'The emulator container cannot start without it.',
      fix: byPlatform({
        darwin: 'Start it: run "colima start", or open Docker Desktop.',
        win32: 'Open Docker Desktop and wait until it is running.',
        linux:
          'Run: sudo systemctl start docker. If it is already running, your user may lack permission to use it.',
      }),
    });
    return false;
  }
  const [version, osType] = docker.stdout.trim().split(' ');
  if (osType !== 'linux') {
    fail({
      what: `The Docker engine runs ${osType} containers`,
      why: 'Floci is a Linux container.',
      fix: 'In Docker Desktop, choose "Switch to Linux containers".',
    });
    return false;
  }
  pass(`Docker engine ${version}`);
  return true;
}

function checkContainer() {
  const compose = spawnSync('docker', ['compose', 'ps', '--status', 'running', '--services'], {
    encoding: 'utf8',
    timeout: 15_000,
  });
  const running = compose.status === 0 ? compose.stdout.split(/\s+/) : [];
  if (running.includes('floci') && running.includes('guard')) {
    return pass('Floci and its guard are running');
  }
  if (running.includes('floci')) {
    return fail({
      what: 'The guard in front of Floci is not running',
      why: 'Port 4566 is reachable only through it.',
      fix: 'Run: docker compose up -d. If it stops again, move this project into your home folder: Docker may not be allowed to read others.',
    });
  }
  // Without the Compose plugin, docker itself reports an error here.
  const noCompose = spawnSync('docker', ['compose', 'version']).status !== 0;
  fail(
    noCompose
      ? {
          what: 'Docker Compose was not found',
          why: 'It starts Floci with the right settings.',
          fix: byPlatform({
            darwin: 'Run: brew install docker-compose, or install Docker Desktop.',
            win32: 'Update Docker Desktop, which includes Compose.',
            linux: 'Install the docker-compose-plugin package.',
          }),
        }
      : {
          what: 'The Floci container is not running',
          why: 'AWSome needs an emulator to manage. Ignore this if yours runs elsewhere.',
          fix: 'Run: docker compose up -d',
        },
  );
}

async function checkEmulator({ endpoint }: Config) {
  const status = await getConnectionStatus(endpoint);
  if (status.state === 'connected') {
    return pass(`Connected to ${status.backend} ${status.version} at ${endpoint.url.origin}`);
  }
  fail({
    what: `No working emulator at ${endpoint.url.origin}: ${status.message}`,
    why: 'Every service page needs this connection.',
    fix: 'Start Floci with: docker compose up -d. If it runs elsewhere, set AWS_ENDPOINT_URL.',
  });
}

async function checkPort(port: number, usedBy: string, fix: string) {
  const error = await new Promise<NodeJS.ErrnoException | undefined>((resolve) => {
    // localhost, because the development server may listen on IPv6 only.
    const probe = net.createServer().once('error', resolve);
    probe.listen(port, port === 5173 ? 'localhost' : '127.0.0.1', () =>
      probe.close(() => resolve(undefined)),
    );
  });
  if (!error) return pass(`Port ${port} is free`);
  if (await isAwsome(port)) return pass(`Port ${port} is in use by AWSome itself`);
  fail({
    what: `Port ${port} is not available (${error.code})`,
    why: `It is needed by ${usedBy}.`,
    fix: `${fix}. To find what is using it, run: ${byPlatform({
      darwin: `lsof -nP -iTCP:${port} -sTCP:LISTEN`,
      win32: `netstat -ano | findstr :${port}`,
      linux: `ss -ltnp "sport = :${port}"`,
    })}`,
  });
}

async function isAwsome(port: number): Promise<boolean> {
  try {
    const response = await fetch(`http://localhost:${port}/api/system/config`, {
      signal: AbortSignal.timeout(2000),
      redirect: 'error',
    });
    return 'defaultRegion' in ((await response.json()) as SystemConfig);
  } catch {
    return false;
  }
}
