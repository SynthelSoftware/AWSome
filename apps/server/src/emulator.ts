import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { TrustedEndpoint } from './endpoint.ts';
import { getConnectionStatus } from './floci.ts';
import type { StartFailure } from './telemetry.ts';

// Docker may read only the home folder, and packages are often installed outside it.
const folder = path.join(os.homedir(), '.awsome');
// The project name is the one a source checkout gets, so that both use the same data.
const compose = [
  'compose',
  '--project-name',
  'awsome',
  '--file',
  path.join(folder, 'compose.yaml'),
];

/** Starts the emulator with Docker, unless another one is used. Says whether AWSome can start. */
export async function startEmulator(
  endpoint: TrustedEndpoint,
  onFailure: (code: StartFailure) => void,
): Promise<boolean> {
  if (endpoint.url.origin !== 'http://localhost:4566') return true;
  const isRunning = (await getConnectionStatus(endpoint)).state === 'connected';
  const problem = dockerProblem();
  if (problem) {
    if (isRunning) return true;
    console.error(problem.text);
    onFailure(problem.code);
    return false;
  }
  copyFiles();
  // Someone else's emulator is left alone. Our own may need the settings of a new version.
  const ours = spawnSync('docker', [...compose, 'ps', '--quiet', 'guard'], { encoding: 'utf8' });
  if (isRunning && !ours.stdout.trim()) return true;

  console.log('Starting the emulator. The first time, this downloads about 800 MB.');
  if (await docker('up', '--detach', '--wait')) return true;
  console.error(
    '\nThe emulator did not start. The lines above show the reason. If a port is in use, stop the program that uses it and try again.',
  );
  onFailure('emulator-failed');
  return false;
}

export async function stopEmulator(): Promise<boolean> {
  const problem = dockerProblem();
  if (problem) {
    console.error(problem.text);
    return false;
  }
  copyFiles();
  return docker('stop');
}

function copyFiles() {
  mkdirSync(folder, { recursive: true });
  for (const name of ['compose.yaml', 'guard.ts']) {
    copyFileSync(path.join(import.meta.dirname, name), path.join(folder, name));
  }
}

function docker(...args: string[]): Promise<boolean> {
  return new Promise((resolve) => {
    spawn('docker', [...compose, ...args], { stdio: 'inherit' })
      .on('error', () => resolve(false))
      .on('exit', (code) => resolve(code === 0));
  });
}

function dockerProblem(): { code: StartFailure; text: string } | undefined {
  const works = (...args: string[]) => spawnSync('docker', args, { timeout: 15_000 });
  const version = works('version');
  const install = {
    darwin: 'Install Docker Desktop, or run: brew install colima docker docker-compose',
    win32: 'Install Docker Desktop from https://docs.docker.com/desktop',
    linux: 'Install Docker Engine from https://docs.docker.com/engine/install',
  };
  const start = {
    darwin: 'Open Docker Desktop, or run: colima start',
    win32: 'Open Docker Desktop and wait until it is running.',
    linux:
      'Run: sudo systemctl start docker. If it is running, your user may not be allowed to use it.',
  };
  const system =
    process.platform === 'darwin' || process.platform === 'win32' ? process.platform : 'linux';
  if (version.error && 'code' in version.error && version.error.code === 'ENOENT') {
    return {
      code: 'docker-missing',
      text: `The emulator needs Docker, which was not found.\n${install[system]}\nThen run awsome again.`,
    };
  }
  if (version.status !== 0)
    return {
      code: 'docker-stopped',
      text: `Docker is not running.\n${start[system]}\nThen run awsome again.`,
    };
  if (works('compose', 'version').status !== 0) {
    return {
      code: 'compose-missing',
      text: `Docker Compose was not found.\n${system === 'darwin' ? 'Run: brew install docker-compose, and follow the note it prints about cliPluginsExtraDirs.' : 'Install the Docker Compose plugin.'}\nThen run awsome again.`,
    };
  }
  return undefined;
}
