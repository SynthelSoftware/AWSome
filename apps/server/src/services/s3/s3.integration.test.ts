import { randomUUID } from 'node:crypto';
import { PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import {
  regionHeader,
  type ApiErrorBody,
  type Capabilities,
  type ListBucketsOutput,
} from '@awsome/shared';
import { afterEach, beforeAll, expect, test } from 'vitest';
import { createApp } from '../../app.ts';
import { createClients } from '../../aws.ts';
import { loadConfig } from '../../config.ts';
import { verifiedVersion } from '../../floci.ts';

const config = loadConfig([], process.env)!;
const app = createApp(config);
const clients = createClients(config);
const created: { name: string; region: string }[] = [];

async function call(operation: string, input: object, region = 'us-east-1') {
  const response = await app.request(`/api/s3/${operation}`, {
    method: 'POST',
    body: JSON.stringify(input),
    headers: {
      host: 'localhost:3000',
      origin: 'http://localhost:3000',
      [regionHeader]: region,
    },
  });
  return { status: response.status, body: (await response.json()) as unknown };
}

async function createBucket(region = 'us-east-1', prefix = `awsome-test-${randomUUID()}`) {
  created.push({ name: prefix, region });
  expect(await call('CreateBucket', { Bucket: prefix }, region)).toMatchObject({ status: 200 });
  return prefix;
}

const list = async (input: object) =>
  (await call('ListBuckets', input)).body as Required<Pick<ListBucketsOutput, 'Buckets'>> &
    ListBucketsOutput;
const errorCode = (body: unknown) => (body as ApiErrorBody).error.code;

beforeAll(async () => {
  const response = await app.request('/api/system/capabilities', {
    headers: { host: 'localhost:3000' },
  });
  // Support statuses only mean something for the version they were tested on.
  expect(((await response.json()) as Capabilities).backend.runningVersion).toBe(verifiedVersion);
});

afterEach(async () => {
  for (const { name, region } of created.splice(0)) {
    await call('DeleteBucket', { Bucket: name }, region);
  }
});

test('creates, lists and deletes a bucket in the selected region', async () => {
  for (const region of ['us-east-1', 'eu-west-1']) {
    const name = await createBucket(region);
    expect((await list({ Prefix: name })).Buckets).toEqual([
      { Name: name, BucketRegion: region, CreationDate: expect.stringMatching(/^\d{4}-.*Z$/) },
    ]);
    expect((await call('DeleteBucket', { Bucket: name }, region)).status).toBe(200);
    expect((await list({ Prefix: name })).Buckets ?? []).toEqual([]);
  }
});

test('lists buckets page by page', async () => {
  const prefix = `awsome-test-${randomUUID().slice(0, 8)}`;
  for (const suffix of ['a', 'b', 'c']) await createBucket('us-east-1', `${prefix}-${suffix}`);

  const first = await list({ Prefix: prefix, MaxBuckets: 2 });
  expect(first.Buckets.map(({ Name }) => Name)).toEqual([`${prefix}-a`, `${prefix}-b`]);
  const second = await list({
    Prefix: prefix,
    MaxBuckets: 2,
    ContinuationToken: first.ContinuationToken,
  });
  expect(second.Buckets.map(({ Name }) => Name)).toEqual([`${prefix}-c`]);
  expect(second.ContinuationToken).toBeUndefined();
});

test('refuses to delete a bucket that is not empty', async () => {
  const name = await createBucket();
  const object = { Bucket: name, Key: 'file.txt' };
  await clients.s3('us-east-1').send(new PutObjectCommand({ ...object, Body: 'x' }));
  try {
    const { status, body } = await call('DeleteBucket', { Bucket: name });
    expect(status).toBe(409);
    expect(body).toMatchObject({
      error: {
        code: 'BucketNotEmpty',
        service: 's3',
        operation: 'DeleteBucket',
        retryable: false,
        requestId: expect.any(String),
      },
    });
  } finally {
    await clients.s3('us-east-1').send(new DeleteObjectCommand(object));
  }
});

test('reports AWS errors', async () => {
  const name = await createBucket('eu-west-1');
  const duplicate = await call('CreateBucket', { Bucket: name }, 'eu-west-1');
  expect([duplicate.status, errorCode(duplicate.body)]).toEqual([409, 'BucketAlreadyOwnedByYou']);

  const wrongRegion = await call('DeleteBucket', { Bucket: name }, 'us-east-1');
  expect([wrongRegion.status, errorCode(wrongRegion.body)]).toEqual([502, 'PermanentRedirect']);

  const missing = await call('DeleteBucket', { Bucket: `awsome-test-${randomUUID()}` });
  expect([missing.status, errorCode(missing.body)]).toEqual([404, 'NoSuchBucket']);
});
