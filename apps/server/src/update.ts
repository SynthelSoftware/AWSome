import { execFile } from 'node:child_process';
import path from 'node:path';
import type { UpdateStatus } from '@awsome/shared';

const root = path.join(import.meta.dirname, '../../..');
const minute = 60_000;

/** Runs a fixed command in AWSome's folder and gives what it prints. Nothing comes from a request. */
export type Run = (command: string, args: string[], timeoutMs: number) => Promise<string>;
const runHere: Run = (command, args, timeout) =>
  new Promise((resolve, reject) => {
    execFile(
      command,
      args,
      {
        cwd: root,
        timeout,
        maxBuffer: 50 * 1024 * 1024,
        // Without a terminal nobody could answer a question about a password.
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
        // On Windows npm is a script, which only a shell can start.
        shell: process.platform === 'win32' && command === 'npm',
      },
      (error, stdout, stderr) => {
        if (!error) return resolve(stdout.trim());
        // Only for the terminal: it may name private addresses.
        console.error(`${command} ${args.join(' ')} failed:\n${stderr || error.message}`);
        reject(error);
      },
    );
  });

interface Options {
  /** In development the code belongs to whoever is changing it, so only Floci is updated. */
  development: boolean;
  /** Starts the new version in place of this one. */
  restart: () => void;
  run?: Run;
}

/** An expected problem, with words for the user. */
class UpdateProblem extends Error {}

export function createUpdater({ development, restart, run = runHere }: Options) {
  let status: UpdateStatus = { state: 'idle', notes: [] };
  const step = (text: string) => (status = { ...status, step: text });
  const note = (text: string) => (status = { ...status, notes: [...status.notes, text] });
  const attempt = async (what: string, command: string, args: string[], minutes: number) => {
    try {
      return await run(command, args, minutes * minute);
    } catch {
      throw new UpdateProblem(`${what} The terminal that runs AWSome shows the reason.`);
    }
  };

  /** Says whether there was something new. */
  async function updateCode(): Promise<boolean> {
    step('Getting the newest AWSome');
    const git = (args: string[]) =>
      attempt('Git could not get the newest version.', 'git', args, 2);
    if (await git(['status', '--porcelain', '--untracked-files=no'])) {
      throw new UpdateProblem(
        'Files in the AWSome folder were changed. Commit or undo the changes, then update again.',
      );
    }
    const before = await git(['rev-parse', 'HEAD']);
    await git(['pull', '--ff-only']);
    const after = await git(['rev-parse', 'HEAD']);
    if (before === after) {
      note('AWSome is already the newest version.');
      return false;
    }
    try {
      step('Installing packages');
      await attempt('The packages could not be installed.', 'npm', ['ci'], 10);
      step('Building AWSome');
      await attempt('AWSome could not be built.', 'npm', ['run', 'build'], 5);
    } catch (error) {
      // Otherwise the next try would find nothing new and skip these steps.
      await git(['reset', '--keep', before]);
      throw error;
    }
    note('AWSome was updated.');
    return true;
  }

  async function updateFloci() {
    step('Updating Floci');
    const compose = (args: string[], minutes: number) =>
      attempt('Floci could not be updated.', 'docker', ['compose', ...args], minutes);
    if (!(await compose(['ps', '--quiet', 'floci'], 1))) {
      note('Floci was not updated, because it was not started with "docker compose up" here.');
      return;
    }
    await compose(['pull', '--quiet', 'floci'], 15);
    // Replaces the container only when the version or its settings changed. The volume stays.
    await compose(['up', '--detach', 'floci'], 5);
    note('Floci is the newest version that was tested with AWSome.');
  }

  async function update() {
    let changed = false;
    try {
      if (development) note('AWSome runs in development mode. Update its code with "git pull".');
      else changed = await updateCode();
      await updateFloci();
      status = { state: 'done', notes: status.notes, restarting: changed };
    } catch (error) {
      if (!(error instanceof UpdateProblem)) console.error(error);
      const problem = error instanceof UpdateProblem ? error.message : 'The update failed.';
      status = { state: 'failed', notes: status.notes, problem, restarting: changed };
    }
    if (changed) restart();
  }

  return {
    status: () => status,
    /** Does nothing while an update is already running. */
    start() {
      if (status.state !== 'running') {
        status = { state: 'running', notes: [] };
        void update();
      }
      return status;
    },
  };
}
export type Updater = ReturnType<typeof createUpdater>;
