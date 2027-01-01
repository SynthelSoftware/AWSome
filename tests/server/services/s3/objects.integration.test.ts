import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Readable } from 'node:stream';
import { ListMultipartUploadsCommand } from '@aws-sdk/client-s3';
import { regionHeader, type S3Input, type S3Operation, type S3Outputs } from '@awsome/shared';
import { serve } from '@hono/node-server';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createApp } from '../../../../apps/server/src/app.ts';
import { createClients } from '../../../../apps/server/src/aws.ts';
import { loadConfig } from '../../../../apps/server/src/config.ts';

const config = { ...loadConfig([], process.env)!, maxUploadBytes: 400 * 1024 * 1024 };
const Bucket = `awsome-test-${randomUUID()}`;
const region = 'eu-west-1';
const clients = createClients(config);
// A real server, because streaming and cancelling depend on real connections.
const server = serve({ fetch: createApp(config).fetch, hostname: '127.0.0.1', port: 0 });
let origin = '';

async function call<Name extends S3Operation>(name: Name, input: S3Input<Name>) {
  const response = await fetch(`${origin}/api/s3/${name}`, {
    method: 'POST',
    headers: { origin, [regionHeader]: region },
    body: JSON.stringify(input),
  });
  const body = (await response.json()) as Name extends keyof S3Outputs ? S3Outputs[Name] : object;
  expect([response.status, body]).toEqual([200, expect.anything()]);
  return body;
}

const address = (key: string, versionId?: string) =>
  new URLSearchParams({ region, bucket: Bucket, key, ...(versionId && { versionId }) });
const upload = (key: string, body: BodyInit, type = 'text/plain') =>
  fetch(`${origin}/api/s3/objects/upload?${address(key)}`, {
    method: 'POST',
    headers: { origin, 'content-type': type },
    body,
  });
const download = (key: string, versionId?: string) =>
  fetch(`${origin}/api/s3/objects/download?${address(key, versionId)}`);

beforeAll(async () => {
  if (!server.listening) await once(server, 'listening');
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await call('CreateBucket', { Bucket });
  await call('PutBucketVersioning', { Bucket, VersioningConfiguration: { Status: 'Enabled' } });
});

afterAll(async () => {
  for (;;) {
    const { Versions = [], DeleteMarkers = [] } = await call('ListObjectVersions', { Bucket });
    const Objects = [...Versions, ...DeleteMarkers].map(({ Key, VersionId }) => ({
      Key: Key!,
      ...(VersionId && { VersionId }),
    }));
    if (!Objects.length) break;
    await call('DeleteObjects', { Bucket, Delete: { Objects: Objects.slice(0, 1000) } });
  }
  await call('DeleteBucket', { Bucket });
  server.close();
});

test('keeps names, types and content through upload and download', async () => {
  const key = `dir/ü &+%?#"'.txt`;
  expect((await upload(key, 'hello')).status).toBe(200);

  const response = await download(key);
  expect(await response.text()).toBe('hello');
  expect(response.headers.get('content-type')).toBe('text/plain');
  expect(response.headers.get('content-length')).toBe('5');
  expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  expect(response.headers.get('content-disposition')).toBe(
    `attachment; filename="_ &+_?#_'.txt"; filename*=UTF-8''%C3%BC%20%26%2B%25%3F%23%22%27.txt`,
  );
  expect(await call('HeadObject', { Bucket, Key: key })).toMatchObject({
    ContentLength: 5,
    ContentType: 'text/plain',
  });
  expect((await upload('empty.txt', '')).status).toBe(200);
  expect(await (await download('empty.txt')).text()).toBe('');
});

test('reports a missing object', async () => {
  const response = await download('missing');
  expect(response.status).toBe(404);
  expect(await response.json()).toMatchObject({ error: { code: 'NoSuchKey' } });
});

test('streams a large file without holding it in memory', { timeout: 60_000 }, async () => {
  const size = 300 * 1024 * 1024;
  const sent = createHash('sha256');
  const received = createHash('sha256');
  const before = process.memoryUsage().arrayBuffers;
  let peak = 0;
  const watch = () => (peak = Math.max(peak, process.memoryUsage().arrayBuffers - before));

  const request = http.request(`${origin}/api/s3/objects/upload?${address('large.bin')}`, {
    method: 'POST',
    headers: { origin, 'content-length': size },
  });
  function* chunks() {
    for (let sentBytes = 0; sentBytes < size; sentBytes += 1024 * 1024) {
      const chunk = Buffer.alloc(1024 * 1024, sentBytes / 1024 / 1024);
      sent.update(chunk);
      watch();
      yield chunk;
    }
  }
  Readable.from(chunks()).pipe(request);
  const [response] = (await once(request, 'response')) as [http.IncomingMessage];
  response.resume();
  expect(response.statusCode).toBe(200);

  const result = await download('large.bin');
  for await (const chunk of result.body!) {
    received.update(chunk);
    watch();
  }
  expect(received.digest('hex')).toBe(sent.digest('hex'));
  // Includes this test's own sending and receiving buffers.
  expect(peak).toBeLessThan(size / 2);
});

test('a cancelled upload leaves nothing behind', { timeout: 20_000 }, async () => {
  const request = http.request(`${origin}/api/s3/objects/upload?${address('cancelled.bin')}`, {
    method: 'POST',
    headers: { origin, 'content-length': 50 * 1024 * 1024 },
  });
  request.on('error', () => {});
  const parts = async () =>
    (await clients.s3(region).send(new ListMultipartUploadsCommand({ Bucket }))).Uploads ?? [];
  request.write(Buffer.alloc(20 * 1024 * 1024));
  await expect.poll(parts, { timeout: 5000 }).toHaveLength(1);
  request.destroy();
  await expect.poll(parts, { timeout: 5000 }).toHaveLength(0);
  const { Versions = [] } = await call('ListObjectVersions', { Bucket, Prefix: 'cancelled.bin' });
  expect(Versions).toEqual([]);
});

test('lists folders and files page by page', async () => {
  await call('PutObject', { Bucket, Key: 'list/folder/' });
  for (const name of ['a', 'b', 'folder/c']) await upload(`list/${name}`, name);
  const input = { Bucket, Prefix: 'list/', Delimiter: '/' as const, MaxKeys: 2 };
  const names: (string | undefined)[] = [];
  let token: string | undefined;
  do {
    const page = await call('ListObjectsV2', {
      ...input,
      ...(token && { ContinuationToken: token }),
    });
    names.push(...(page.Contents ?? []).map(({ Key }) => Key));
    names.push(...(page.CommonPrefixes ?? []).map(({ Prefix }) => Prefix));
    token = page.NextContinuationToken;
  } while (token);
  expect(names.sort()).toEqual(['list/a', 'list/b', 'list/folder/']);
});

test('keeps versions, tags them and deletes them one at a time', async () => {
  for (const text of ['one', 'two']) await upload('versioned.txt', text);
  const versions = () => call('ListObjectVersions', { Bucket, Prefix: 'versioned.txt' });
  const old = (await versions()).Versions!.find(({ IsLatest }) => !IsLatest)!.VersionId!;
  expect(await (await download('versioned.txt', old)).text()).toBe('one');

  const TagSet = [{ Key: 'q', Value: '1' }];
  await call('PutObjectTagging', { Bucket, Key: 'versioned.txt', Tagging: { TagSet } });
  expect((await call('GetObjectTagging', { Bucket, Key: 'versioned.txt' })).TagSet).toEqual(TagSet);

  await call('DeleteObjects', { Bucket, Delete: { Objects: [{ Key: 'versioned.txt' }] } });
  expect((await download('versioned.txt')).status).toBe(404);
  const marked = await versions();
  expect([marked.Versions?.length, marked.DeleteMarkers?.length]).toEqual([2, 1]);

  await call('DeleteObjects', {
    Bucket,
    Delete: { Objects: [{ Key: 'versioned.txt', VersionId: old }] },
  });
  expect((await versions()).Versions).toHaveLength(1);
});

test('the server survives a cancelled download', async () => {
  await upload('big.bin', new Uint8Array(30 * 1024 * 1024));
  const controller = new AbortController();
  const response = await fetch(`${origin}/api/s3/objects/download?${address('big.bin')}`, {
    signal: controller.signal,
  });
  await response.body!.getReader().read();
  controller.abort();
  expect((await download('big.bin')).status).toBe(200);
});
