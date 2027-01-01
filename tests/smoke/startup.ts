// Starts the production server the way a user does and checks that it answers. Needs no emulator.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';
import type { Capabilities } from '@awsome/shared';

// Tests are not usage, whatever was chosen on this computer.
process.env.DO_NOT_TRACK = '1';

const port = await freePort();
const url = `http://localhost:${port}`;
const server = spawn(process.execPath, ['apps/server/src/main.ts', '--port', String(port)], {
  stdio: ['ignore', 'pipe', 'inherit'],
});
const exited = once(server, 'exit') as Promise<[number | null]>;

try {
  await Promise.race([
    once(server.stdout, 'data'),
    exited.then(([code]) => assert.fail(`The server stopped early with code ${code}`)),
    new Promise((_, reject) => setTimeout(reject, 15_000, new Error('The server did not start'))),
  ]);

  const home = await fetch(url);
  const html = await home.text();
  assert.equal(home.status, 200);
  assert.match(html, /<div id="root">/, 'Run npm run build first');
  assert.match(home.headers.get('content-security-policy') ?? '', /default-src 'self'/);

  const script = /src="(\/assets\/[^"]+\.js)"/.exec(html)?.[1];
  assert.ok(script);
  const asset = await fetch(url + script);
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get('content-type') ?? '', /javascript/);

  assert.equal(await (await fetch(`${url}/settings`)).text(), html, 'Page links must load the app');
  assert.equal((await fetch(`${url}/assets/missing.js`)).status, 404);
  assert.equal((await fetch(`${url}/api/missing`)).status, 404);
  assert.equal((await fetch(`${url}/api/system/config`)).status, 200);
  const capabilities = await (await fetch(`${url}/api/system/capabilities`)).json();
  assert.ok('s3' in (capabilities as Capabilities).services);

  server.kill('SIGTERM');
  const [code] = await exited;
  // Windows ends the process directly, so it has no clean exit code to check.
  if (process.platform !== 'win32') assert.equal(code, 0, 'The server must stop cleanly');
  console.log('Smoke test passed');
} finally {
  server.kill('SIGKILL');
}
process.exit();

async function freePort(): Promise<number> {
  const probe = net.createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address() as net.AddressInfo;
  probe.close();
  await once(probe, 'close');
  return port;
}
