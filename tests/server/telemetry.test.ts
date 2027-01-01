import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { identity } from '@awsome/shared';
import { createApp } from '../../apps/server/src/app.ts';
import { trustEndpoint } from '../../apps/server/src/endpoint.ts';
import {
  createTelemetry,
  systemVersion,
  telemetryTarget,
} from '../../apps/server/src/telemetry.ts';

interface Sent {
  uuid: string;
  event: string;
  distinct_id: string;
  timestamp: string;
  properties: Record<string, unknown>;
}
let folder: string;
let posthog: http.Server;
let env: NodeJS.ProcessEnv;
let answer: number;
let batches: { path: string; text: string; batch: Sent[] }[];

beforeEach(async () => {
  folder = mkdtempSync(path.join(os.tmpdir(), 'awsome-telemetry-'));
  answer = 200;
  batches = [];
  posthog = http.createServer(async (request, response) => {
    let text = '';
    for await (const part of request.setEncoding('utf8')) text += part;
    batches.push({ path: request.url!, text, ...(JSON.parse(text) as { batch: Sent[] }) });
    response.writeHead(answer).end();
  });
  await new Promise<void>((resolve) => posthog.listen(0, '127.0.0.1', resolve));
  const { port } = posthog.address() as AddressInfo;
  env = { AWSOME_POSTHOG_HOST: `http://127.0.0.1:${port}`, AWSOME_POSTHOG_KEY: 'phc_test' };
});
afterEach(() => {
  vi.restoreAllMocks();
  posthog.close();
  rmSync(folder, { recursive: true, force: true });
});

const file = () => path.join(folder, 'telemetry.json');
const create = () =>
  createTelemetry({
    env,
    folder,
    installedWith: 'npm',
    readEmulator: async () => ({
      state: 'connected',
      backend: 'Floci',
      version: '2.8.0',
      serviceCount: 1,
    }),
    readVersion: async (command) => (command === 'npm' ? '11.5.0\n' : '28.1.0-rd\n'),
  });
/** One that has agreed, with nothing sent yet. */
const agree = () => {
  const telemetry = create();
  telemetry.setEnabled(true);
  return telemetry;
};
const sent = (name: string) =>
  batches.flatMap(({ batch }) => batch).filter(({ event }) => event === name);

test('collects, stores and sends nothing before an answer', async () => {
  const telemetry = create();
  telemetry.used('s3', 'ListBuckets', 5);
  telemetry.failed('docker-missing');
  telemetry.started(400);
  telemetry.save();
  await telemetry.flush();
  expect(telemetry.status()).toEqual({ available: true, enabled: false, decided: false });
  expect(batches).toEqual([]);
  expect(existsSync(file())).toBe(false);
});

test('remembers a no, and sends nothing', async () => {
  create().setEnabled(false);
  const telemetry = create();
  telemetry.used('s3', 'ListBuckets', 5);
  await telemetry.flush();
  expect(telemetry.status()).toEqual({ available: true, enabled: false, decided: true });
  expect(batches).toEqual([]);
  expect(readFileSync(file(), 'utf8')).toBe('{"enabled":false}\n');
});

test('asks users of 0.2.0, who were only told', async () => {
  agree();
  writeFileSync(file(), readFileSync(file(), 'utf8').replace('"agreed":true,', ''));
  batches = [];
  const telemetry = create();
  telemetry.started(400);
  await telemetry.flush();
  expect(telemetry.status()).toEqual({ available: true, enabled: false, decided: false });
  expect(batches).toEqual([]);
});

test('needs a key and a safe address, and respects DO_NOT_TRACK', () => {
  const at = (host: string, more = {}) =>
    telemetryTarget({ AWSOME_POSTHOG_KEY: 'phc_test', AWSOME_POSTHOG_HOST: host, ...more })?.url
      .href;
  expect(identity.posthog.host).toMatch(/^https:/);
  expect(at('https://eu.i.posthog.com')).toBe('https://eu.i.posthog.com/batch/');
  expect(at('http://eu.i.posthog.com')).toBe(undefined);
  expect(at('https://eu.i.posthog.com', { DO_NOT_TRACK: '1' })).toBe(undefined);
  expect(at('https://eu.i.posthog.com', { CI: 'true' })).toBe(undefined);
  expect(at('https://eu.i.posthog.com', { AWSOME_POSTHOG_KEY: '' })).toBe(undefined);
});

test('sends counts without personal data', async () => {
  const telemetry = agree();
  telemetry.used('s3', 'ListBuckets', 5.4);
  telemetry.used('s3', 'ListBuckets', 7, 'NoSuchBucket');
  telemetry.used('s3', 'ListBuckets', 7, 'my secret: /Users/me/file');
  telemetry.failed('port-in-use');
  await telemetry.flush();
  await telemetry.flush();

  expect(batches).toHaveLength(1);
  expect(batches[0]!.path).toBe('/batch/');
  expect(sent('feature_used')).toMatchObject([
    { properties: { operation: 'ListBuckets', count: 3, failed: 2, duration_ms: 19 } },
  ]);
  expect(sent('operation_failed').map(({ properties }) => properties.code)).toEqual([
    'NoSuchBucket',
    'Other',
  ]);
  expect(sent('start_failed')).toMatchObject([{ properties: { code: 'port-in-use' } }]);
  expect(sent('app_active')).toMatchObject([
    {
      distinct_id: telemetry.status().installationId,
      properties: {
        $process_person_profile: false,
        $geoip_disable: true,
        sessions: 1,
        docker_state: 'running',
        docker_version: '28.1.0',
        emulator_state: 'connected',
        floci_version: '2.8.0',
        npm_version: '11.5.0',
      },
    },
  ]);
  for (const secret of [os.hostname(), os.userInfo().username, os.homedir(), 'secret']) {
    expect(batches[0]!.text).not.toContain(secret);
  }
});

test('repeats the same events after a failure, also over a restart', async () => {
  const telemetry = agree();
  telemetry.used('iam', 'ListUsers', 1);
  answer = 503;
  await telemetry.flush();
  answer = 200;
  const tries = batches.length;
  await create().flush();
  expect(batches).toHaveLength(tries + 1);
  expect(batches.at(-1)!.batch).toEqual(batches[0]!.batch);
  await create().flush();
  expect(batches).toHaveLength(tries + 1);
});

test('reports an update once', async () => {
  const telemetry = agree();
  telemetry.save();
  const content = readFileSync(file(), 'utf8');
  writeFileSync(file(), content.replace(`"version":"${identity.version}"`, '"version":"0.0.9"'));
  for (let i = 0; i < 2; i++) {
    const next = create();
    next.started(400);
    await next.flush();
  }
  expect(sent('app_updated')).toMatchObject([{ properties: { previous_version: '0.0.9' } }]);
  expect(sent('app_started')).toHaveLength(2);
});

test('turning it off forgets the ID and everything unsent', async () => {
  const telemetry = agree();
  const { installationId } = telemetry.status();
  await telemetry.flush();
  const before = batches.length;
  telemetry.used('iam', 'ListUsers', 1);
  telemetry.setEnabled(false);
  telemetry.used('iam', 'ListUsers', 1);
  telemetry.save();
  await telemetry.flush();
  expect(batches).toHaveLength(before);
  expect(readFileSync(file(), 'utf8')).toBe('{"enabled":false}\n');
  telemetry.setEnabled(true);
  expect(telemetry.status().installationId).not.toBe(installationId);
});

test('a damaged file counts as no answer', () => {
  writeFileSync(file(), '{"enabled":true}');
  expect(create().status().enabled).toBe(false);
});

test('the API changes the choice and counts operations without their contents', async () => {
  const telemetry = create();
  const config = {
    // Nothing listens on port 1, so the operation fails.
    endpoint: trustEndpoint('http://127.0.0.1:1'),
    region: 'us-east-1',
    credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
    maxUploadBytes: 10,
  };
  const app = createApp(config, undefined, undefined, telemetry);
  const send = (method: string, target: string, body: object, origin = 'http://localhost:3000') =>
    app.request(target, {
      method,
      headers: { host: 'localhost:3000', origin, 'x-awsome-region': 'us-east-1' },
      body: JSON.stringify(body),
    });
  const choice = '/api/system/telemetry';
  expect((await send('PUT', choice, { enabled: true }, 'https://evil.example')).status).toBe(403);
  expect((await send('PUT', choice, { enabled: 'yes' })).status).toBe(400);
  expect(telemetry.status().decided).toBe(false);
  for (const enabled of [false, true]) {
    expect(await (await send('PUT', choice, { enabled })).json()).toMatchObject({ enabled });
  }

  await send('POST', '/api/s3/HeadBucket', { Bucket: 'private-bucket' });
  await send('POST', '/api/s3/ListBuckets', {});
  await send('POST', '/api/s3/NotAnOperation', {});
  await send('POST', '/api/private-name/ListBuckets', {});
  await telemetry.flush();
  await telemetry.flush();
  const text = batches.map((batch) => batch.text).join();
  expect(text).not.toContain('private');
  expect(text).not.toContain('NotAnOperation');
  expect(sent('operation_failed')).toContainEqual(
    expect.objectContaining({
      properties: expect.objectContaining({ operation: 'ListBuckets', code: 'ECONNREFUSED' }),
    }),
  );
});

test('names system versions as people know them', () => {
  expect(systemVersion('darwin', '22.6.0')).toBe('13');
  expect(systemVersion('darwin', '25.1.0')).toBe('26');
  expect(systemVersion('win32', '10.0.26100')).toBe('10.0.26100');
  expect(systemVersion('linux', '6.8.0-49-generic')).toBe('6.8');
});
