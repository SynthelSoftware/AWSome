// Installs the built package like a user does and starts it. Needs "npm run package" first.
// Usage: node tests/smoke/package.ts [npm|pnpm|yarn|bun] [--emulator]
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

// Tests are not usage, whatever was chosen on this computer.
process.env.DO_NOT_TRACK = '1';

const windows = process.platform === 'win32';
const manager = process.argv.find((arg) => /^(npm|pnpm|yarn|bun)$/.test(arg)) ?? 'npm';
const withEmulator = process.argv.includes('--emulator');
const folder = mkdtempSync(path.join(os.tmpdir(), 'awsome package '));
const env = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.toLowerCase().startsWith('npm_')),
);
const run = (command: string, args: string[], cwd: string) =>
  execFileSync(windows ? [command, ...args].join(' ') : command, windows ? [] : args, {
    cwd,
    env,
    shell: windows,
    encoding: 'utf8',
  });

const packed = readdirSync('dist').find((name) => name.endsWith('.tgz'))!;
// A short relative name, because the temporary folder has a space in its name on purpose.
copyFileSync(path.join('dist', packed), path.join(folder, 'awsome.tgz'));
writeFileSync(path.join(folder, 'package.json'), '{"name":"test","private":true}\n');
if (manager === 'npm') run('npm', ['install', './awsome.tgz'], folder);
else run('npx', ['--yes', manager, 'add', 'file:./awsome.tgz'], folder);

const binFolder = path.join(folder, 'node_modules', '.bin');
// On Windows, Bun creates a program where the others create a script.
const names = windows ? ['awsome.cmd', 'awsome.exe'] : ['awsome'];
const bin = names.map((name) => path.join(binFolder, name)).find((file) => existsSync(file));
assert.ok(bin, `The command is missing in: ${readdirSync(binFolder).join(', ')}`);
const probe = net.createServer().listen(0, '127.0.0.1');
await once(probe, 'listening');
const { port } = probe.address() as net.AddressInfo;
probe.close();
await once(probe, 'close');

const options = ['--no-open', '--port', String(port)];
// Nothing listens on port 1, so without the emulator the page shows that it is missing.
if (!withEmulator) options.push('--endpoint', 'http://127.0.0.1:1');
const server = spawn(windows ? `"${bin}"` : bin, options, {
  cwd: folder,
  env,
  shell: windows,
  stdio: ['ignore', 'pipe', 'inherit'],
});
let output = '';
server.stdout.setEncoding('utf8').on('data', (part: string) => (output += part));
const url = `http://localhost:${port}`;
try {
  const end = Date.now() + (withEmulator ? 10 * 60_000 : 30_000);
  while (!output.includes('is running at')) {
    assert.equal(server.exitCode, null, `It stopped early:\n${output}`);
    assert.ok(Date.now() < end, `It did not start:\n${output}`);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  const html = await (await fetch(url)).text();
  const script = /src="(\/assets\/[^"]+\.js)"/.exec(html)?.[1];
  assert.ok(script, 'The page must load the app');
  assert.equal((await fetch(url + script)).status, 200);
  const status = (await (await fetch(`${url}/api/system/status`)).json()) as { state: string };
  assert.equal(status.state, withEmulator ? 'connected' : 'unreachable');
  // Loads a part of the AWS SDK, which the package holds in separate files.
  const answer = await fetch(`${url}/api/s3/ListBuckets`, {
    method: 'POST',
    headers: { origin: url, 'x-awsome-region': 'us-east-1' },
    body: '{}',
  });
  const { error } = (await answer.json()) as { error?: { code: string } };
  assert.equal(error?.code, withEmulator ? undefined : 'ECONNREFUSED');
  console.log(`Package test passed with ${manager}${withEmulator ? ' and the emulator' : ''}`);
} finally {
  // Nothing is left to stop when it ended early, and the reason must stay visible.
  if (windows && server.exitCode === null)
    execFileSync('taskkill', ['/pid', String(server.pid), '/T', '/F']);
  if (!windows) server.kill('SIGTERM');
  if (server.exitCode === null && !windows) await once(server, 'exit');
  rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
}
process.exit();
