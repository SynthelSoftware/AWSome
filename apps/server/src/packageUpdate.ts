import { execFile } from 'node:child_process';
import type { AvailableUpdate, UpdateStatus } from '@awsome/shared';
import { identity } from '@awsome/shared';
import type { Updater } from './update.ts';

const name = identity.packageName;
const checkEvery = 60 * 60_000;

/** The command that installs the newest version, judged by where this one is installed. */
export function updateCommand(location: string): { command: string[]; automatic: boolean } {
  const folder = location.replaceAll('\\', '/');
  const latest = `${name}@latest`;
  if (folder.includes('/_npx/')) return { command: ['npx', latest], automatic: false };
  if (folder.includes('/dlx')) return { command: ['pnpm', 'dlx', latest], automatic: false };
  if (folder.includes('/bunx-')) return { command: ['bunx', latest], automatic: false };
  if (folder.includes('/Cellar/')) {
    return { command: ['brew', 'upgrade', 'awsome'], automatic: true };
  }
  if (folder.includes('/.bun/')) return { command: ['bun', 'add', '-g', latest], automatic: true };
  if (/\/pnpm\//i.test(folder)) return { command: ['pnpm', 'add', '-g', latest], automatic: true };
  if (/\/yarn\//i.test(folder)) {
    return { command: ['yarn', 'global', 'add', latest], automatic: true };
  }
  return { command: ['npm', 'install', '-g', latest], automatic: true };
}

/** Whether version a is newer than b. A pre-release such as 1.0.0-beta is never offered. */
export function isNewer(a: string, b: string): boolean {
  if (!/^\d+\.\d+\.\d+$/.test(a)) return false;
  const [left, right] = [a, b].map((version) => version.split(/[.-]/).map(Number));
  for (const index of [0, 1, 2]) {
    if (left![index] !== right![index]) return left![index]! > right![index]!;
  }
  return false;
}

interface Options {
  restart: () => void;
  location?: string;
  readLatest?: () => Promise<string>;
  run?: (command: string[]) => Promise<void>;
}

/** Updates an installed package, with the package manager that installed it. */
export function createPackageUpdater({
  restart,
  location = import.meta.dirname,
  readLatest = askRegistry,
  run = runManager,
}: Options): Updater {
  let status: UpdateStatus = { state: 'idle', notes: [] };
  let checked: { at: number; updates: Promise<AvailableUpdate[]> } | undefined;

  // Without internet nothing can be updated, so nothing is offered.
  const check = async (): Promise<AvailableUpdate[]> => {
    const version = await readLatest().catch(() => '');
    return isNewer(version, identity.version) ? [{ name: 'AWSome', version }] : [];
  };
  const update = async () => {
    const { command, automatic } = updateCommand(location);
    const text = command.join(' ');
    try {
      if (!automatic) throw new Error();
      await run(command);
      status = { state: 'done', notes: ['AWSome was updated.'], restarting: true };
      restart();
    } catch {
      const problem = `Stop AWSome in its terminal, then run: ${text}`;
      status = { state: 'failed', notes: [], problem, restarting: false };
    }
    checked = undefined;
  };

  return {
    status: () => status,
    available() {
      if (!checked || (status.state !== 'running' && Date.now() - checked.at > checkEvery)) {
        checked = { at: Date.now(), updates: check() };
      }
      return checked.updates;
    },
    start() {
      if (status.state !== 'running') {
        status = { state: 'running', step: 'Installing the newest version', notes: [] };
        void update();
      }
      return status;
    },
  };
}

async function askRegistry(): Promise<string> {
  const url = `https://registry.npmjs.org/${name.replace('/', '%2f')}/latest`;
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  const { version } = (await response.json()) as { version?: unknown };
  return typeof version === 'string' ? version : '';
}

/** Only fixed commands come here. */
function runManager([command, ...args]: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(
      command!,
      args,
      // On Windows package managers are scripts, which only a shell can start.
      { timeout: 10 * 60_000, shell: process.platform === 'win32' },
      (error, _stdout, stderr) => {
        if (!error) return resolve();
        console.error(`${[command, ...args].join(' ')} failed:\n${stderr || error.message}`);
        reject(error);
      },
    );
  });
}
