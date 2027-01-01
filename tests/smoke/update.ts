// Updates a separate copy of AWSome through its API, as the Update button does, on any system.
// The emulator is left alone: the copy has its own Compose project, in which nothing runs.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { UpdateStatus } from '@awsome/shared';

// Tests are not usage, whatever was chosen on this computer.
process.env.DO_NOT_TRACK = '1';

const windows = process.platform === 'win32';
const folder = mkdtempSync(path.join(os.tmpdir(), 'awsome-update-'));
const inside = (name: string) => path.join(folder, name);
// Settings of the npm that runs this script must not reach the npm of the copy.
const env = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.toLowerCase().startsWith('npm_')),
);
const git = (cwd: string, ...args: string[]) =>
  execFileSync(
    'git',
    ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-C', cwd, ...args],
    { encoding: 'utf8', env },
  ).trim();

git('.', 'clone', '--quiet', '--bare', '.', inside('public.git'));
git(inside('public.git'), 'update-ref', 'refs/heads/main', git('.', 'rev-parse', 'HEAD'));
for (const name of ['installed', 'author']) {
  git(folder, 'clone', '--quiet', '--branch', 'main', inside('public.git'), name);
}
console.log('Installing the old version');
execFileSync('npm', ['ci'], { cwd: inside('installed'), env, shell: windows, stdio: 'ignore' });

const page = inside('author/apps/web/index.html');
const marker = '<meta name="release" content="new" />';
writeFileSync(page, readFileSync(page, 'utf8').replace('</head>', `${marker}</head>`));
git(inside('author'), 'commit', '--quiet', '--all', '--message', 'new');
git(inside('author'), 'push', '--quiet', 'origin', 'main');

const port = await freePort();
const url = `http://localhost:${port}`;
const server = spawn(process.execPath, ['apps/server/src/main.ts', '--port', String(port)], {
  cwd: inside('installed'),
  env,
  stdio: ['ignore', 'pipe', 'inherit'],
});
try {
  await once(server.stdout, 'data');
  const offered = (await (await fetch(`${url}/api/system/updates`)).json()) as { name: string }[];
  assert.ok(offered.some(({ name }) => name === 'AWSome'));

  console.log('Updating');
  await fetch(`${url}/api/system/update`, { method: 'POST', headers: { origin: url } });
  let last: UpdateStatus | undefined;
  await until(async () => {
    const status = (await (await fetch(`${url}/api/system/update`)).json()) as UpdateStatus;
    // A new server knows nothing about the update.
    if (status.state === 'idle') return true;
    last = status;
    assert.ok(status.state !== 'failed' || status.restarting, status.problem);
    return false;
  });
  assert.ok(last?.notes.includes('AWSome was updated.'));
  await until(async () => (await (await fetch(url)).text()).includes(marker));
  assert.equal(
    git(inside('installed'), 'rev-parse', 'HEAD'),
    git(inside('public.git'), 'rev-parse', 'main'),
  );
  console.log('Update test passed');
} finally {
  // The new version runs as a child, which Windows does not stop together with its parent.
  if (windows) execFileSync('taskkill', ['/pid', String(server.pid), '/T', '/F']);
  else {
    server.kill('SIGTERM');
    await once(server, 'exit');
  }
  rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
}
process.exit();

/** Repeats a check for up to eight minutes. While the server restarts, it does not answer. */
async function until(check: () => Promise<boolean>) {
  const end = Date.now() + 8 * 60_000;
  while (Date.now() < end) {
    try {
      if (await check()) return;
    } catch (error) {
      if (error instanceof assert.AssertionError) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  assert.fail('The update did not finish in time');
}

async function freePort(): Promise<number> {
  const probe = net.createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address() as net.AddressInfo;
  probe.close();
  await once(probe, 'close');
  return port;
}
