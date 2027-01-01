import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, test } from 'vitest';
import { regionHeader, type Capabilities } from '@awsome/shared';
import { createApp } from '../../apps/server/src/app.ts';
import { trustEndpoint } from '../../apps/server/src/endpoint.ts';

const servers: http.Server[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

const maxUploadBytes = 10;
const credentials = { accessKeyId: 'test', secretAccessKey: 'test' };
const app = appFor('http://localhost:4566');

function appFor(endpoint: string) {
  return createApp({
    endpoint: trustEndpoint(endpoint),
    region: 'eu-west-1',
    credentials,
    maxUploadBytes,
  });
}

function request(path: string, init: RequestInit & { headers?: Record<string, string> } = {}) {
  return app.request(path, { ...init, headers: { host: 'localhost:3000', ...init.headers } });
}

/** A stand-in program on the port. Real Floci behaviour is covered by integration tests. */
async function statusFrom(listener: http.RequestListener) {
  const server = http.createServer(listener);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return status(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
}

async function status(endpoint: string) {
  const response = await appFor(endpoint).request('/api/system/status', {
    headers: { host: 'localhost:3000' },
  });
  return response.json();
}

test('config exposes the endpoint and region but no credentials', async () => {
  const response = await request('/api/system/config');
  expect(await response.json()).toEqual({
    endpoint: 'http://localhost:4566',
    defaultRegion: 'eu-west-1',
    maxUploadBytes,
  });
});

test.each(['evil.test', 'localhost.evil.test:3000', '192.168.1.5:3000', ''])(
  'rejects Host %j',
  async (host) => {
    expect((await request('/api/system/config', { headers: { host } })).status).toBe(403);
  },
);

test.each(['localhost:3000', '127.0.0.1:3000', '[::1]:3000'])('accepts Host %s', async (host) => {
  expect((await request('/api/system/config', { headers: { host } })).status).toBe(200);
});

test.each<Record<string, string>>([
  { origin: 'https://evil.test' },
  { origin: 'null' },
  { origin: 'http://localhost:9999' },
  { 'sec-fetch-site': 'cross-site' },
])('rejects a read with %j', async (headers) => {
  expect((await request('/api/system/config', { headers })).status).toBe(403);
});

test('writes need a matching Origin', async () => {
  const write = (headers: Record<string, string>) =>
    request('/api/none', { method: 'POST', body: '{}', headers });
  expect((await write({})).status).toBe(403);
  expect((await write({ origin: 'https://evil.test' })).status).toBe(403);
  // 404 shows it passed the checks and reached routing.
  expect((await write({ origin: 'http://localhost:3000' })).status).toBe(404);
});

test('only requests that carry code may be larger than 1 MiB', async () => {
  const send = async (path: string, size: number) => {
    const headers = { origin: 'http://localhost:3000', 'content-length': String(size) };
    return (await request(path, { method: 'POST', body: 'x'.repeat(size), headers })).status;
  };
  const large = 2 * 1024 * 1024;
  expect(await send('/api/lambda/UpdateFunctionCode', large)).toBe(400);
  expect(await send('/api/lambda/UpdateFunctionCode', 16 * 1024 * 1024)).toBe(413);
  expect(await send('/api/lambda/UpdateFunctionConfiguration', large)).toBe(413);
});

test('rejects large bodies and uses one error format', async () => {
  const response = await request('/api/none', {
    method: 'POST',
    body: 'x'.repeat(1024 * 1024 + 1),
    headers: { origin: 'http://localhost:3000', 'content-length': String(1024 * 1024 + 1) },
  });
  expect(response.status).toBe(413);
  expect(await response.json()).toEqual({
    error: {
      code: 'RequestTooLarge',
      message: expect.any(String),
      requestId: expect.any(String),
      retryable: false,
    },
  });
});

test('reports a closed port as unreachable', async () => {
  expect(await status('http://127.0.0.1:1')).toMatchObject({
    state: 'unreachable',
    code: 'ECONNREFUSED',
  });
});

test('reports a silent program as a timeout', async () => {
  expect(await statusFrom(() => {})).toMatchObject({ state: 'unreachable', code: 'Timeout' });
});

test('does not call another program connected, or follow its redirects', async () => {
  expect(await statusFrom((_, response) => response.end('<h1>hi</h1>'))).toMatchObject({
    state: 'unhealthy',
  });
  expect(
    await statusFrom((_, response) =>
      response.writeHead(302, { location: 'http://169.254.169.254/' }).end(),
    ),
  ).toMatchObject({ state: 'unhealthy', message: expect.stringContaining('302') });
});

function callOperation(path: string, body: string, region = 'us-east-1', on = app) {
  return on.request(`/api/${path}`, {
    method: 'POST',
    body,
    headers: { host: 'localhost:3000', origin: 'http://localhost:3000', [regionHeader]: region },
  });
}

test.each([
  ['s3/GetObject', '{}', 'us-east-1', 404, 'UnknownOperation'],
  ['s3/constructor', '{}', 'us-east-1', 404, 'UnknownOperation'],
  ['__proto__/toString', '{}', 'us-east-1', 404, 'UnknownOperation'],
  ['s3/ListBuckets', '{}', 'moon-1', 400, 'InvalidRegion'],
  ['s3/CreateBucket', '{"Bucket":"Bad_Name"}', 'us-east-1', 400, 'ValidationError'],
  ['s3/CreateBucket', 'not json', 'us-east-1', 400, 'ValidationError'],
])('refuses %s %s in %s', async (path, body, region, status, code) => {
  const response = await callOperation(path, body, region);
  expect(response.status).toBe(status);
  expect(await response.json()).toMatchObject({ error: { code } });
});

test('reports an offline emulator without retrying', async () => {
  const response = await callOperation(
    's3/ListBuckets',
    '{}',
    'us-east-1',
    appFor('http://127.0.0.1:1'),
  );
  expect(response.status).toBe(502);
  expect(await response.json()).toMatchObject({
    error: { code: 'ECONNREFUSED', service: 's3', operation: 'ListBuckets', retryable: true },
  });
});

test('sends a write once, even when the emulator fails', async () => {
  let calls = 0;
  const server = http.createServer((_, response) => {
    calls++;
    response.writeHead(503).end();
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const response = await callOperation(
    's3/DeleteBucket',
    '{"Bucket":"abc"}',
    'us-east-1',
    appFor(endpoint),
  );
  expect(response.status).toBe(502);
  expect(calls).toBe(1);
});

test('capabilities work offline and leave out the running version', async () => {
  const response = await appFor('http://127.0.0.1:1').request('/api/system/capabilities', {
    headers: { host: 'localhost:3000' },
  });
  const { backend, services } = (await response.json()) as Capabilities;
  expect(backend).not.toHaveProperty('runningVersion');
  expect(services.s3?.DeleteBucket).toEqual({
    kind: 'write',
    status: 'supported',
    paginated: false,
  });
});

test.each([
  ['', 'x', 400, 'ValidationError'],
  ['?region=us-east-1&bucket=../x&key=k', 'x', 400, 'ValidationError'],
  ['?region=us-east-1&bucket=abc', 'x', 400, 'ValidationError'],
  ['?region=us-east-1&bucket=abc&key=k', 'x'.repeat(11), 413, 'EntityTooLarge'],
])('refuses upload %j', async (query, body, status, code) => {
  const response = await app.request(`/api/s3/objects/upload${query}`, {
    method: 'POST',
    body,
    headers: {
      host: 'localhost:3000',
      origin: 'http://localhost:3000',
      'content-length': String(body.length),
    },
  });
  expect(response.status).toBe(status);
  expect(await response.json()).toMatchObject({ error: { code } });
});

/** What GetFunctionCode answers when the emulator gives this link and serves this code. */
async function codeFrom(link: string, code: Buffer | string) {
  const paths: (string | undefined)[] = [];
  const server = http.createServer(({ url }, response) => {
    paths.push(url);
    if (!url?.includes('/functions/')) {
      // Written in two parts, so that no size is stated.
      response.write(code);
      return response.end();
    }
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify({ Configuration: {}, Code: { Location: link } }));
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const response = await appFor(`http://127.0.0.1:${port}`).request('/api/lambda/GetFunctionCode', {
    method: 'POST',
    headers: { host: 'localhost', origin: 'http://localhost', [regionHeader]: 'eu-west-1' },
    body: JSON.stringify({ FunctionName: 'f' }),
  });
  return { status: response.status, body: await response.json(), path: paths.at(-1) };
}

test.each(['http://x//127.0.0.1:1/code?a=1', 'http://x/\\127.0.0.1:1/code?a=1'])(
  'a code link never leads to another server: %s',
  async (link) => {
    const { body, path } = await codeFrom(link, 'zip');
    expect(body).toEqual({ zip: Buffer.from('zip').toString('base64') });
    expect(path).toBe('//127.0.0.1:1/code?a=1');
  },
);

test('code of an unstated size is read only up to the limit', async () => {
  expect((await codeFrom('http://x/code', Buffer.alloc(11 * 1024 * 1024))).status).toBe(502);
});
