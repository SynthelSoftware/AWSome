import { randomUUID } from 'node:crypto';
import { PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import {
  regionHeader,
  type ApiErrorBody,
  type Capabilities,
  type S3Input,
  type S3Operation,
  type S3Outputs,
} from '@awsome/shared';
import { afterEach, beforeAll, expect, test } from 'vitest';
import { createApp } from '../../../../apps/server/src/app.ts';
import { createClients } from '../../../../apps/server/src/aws.ts';
import { loadConfig } from '../../../../apps/server/src/config.ts';
import { verifiedVersion } from '../../../../apps/server/src/floci.ts';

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

type BucketPage = S3Outputs['ListBuckets'];
const list = async (input: object) =>
  (await call('ListBuckets', input)).body as BucketPage & Required<Pick<BucketPage, 'Buckets'>>;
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

/** Runs an operation that must succeed. */
async function ok<Name extends S3Operation>(name: Name, input: S3Input<Name>) {
  const { status, body } = await call(name, input);
  expect([status, body]).toEqual([200, expect.anything()]);
  return body as Name extends keyof S3Outputs ? S3Outputs[Name] : object;
}
async function code(name: S3Operation, input: object) {
  return errorCode((await call(name, input)).body);
}

test('creates a bucket with tags outside us-east-1', async () => {
  const Bucket = `awsome-test-${randomUUID()}`;
  created.push({ name: Bucket, region: 'ap-south-1' });
  const TagSet = [{ Key: 'team', Value: 'a b' }];
  const input = { Bucket, CreateBucketConfiguration: { Tags: TagSet } };
  expect((await call('CreateBucket', input, 'ap-south-1')).status).toBe(200);
  expect((await call('GetBucketTagging', { Bucket }, 'ap-south-1')).body).toMatchObject({ TagSet });
  expect((await list({ Prefix: Bucket })).Buckets[0]?.BucketRegion).toBe('ap-south-1');
});

test('reads and changes versioning, tags, encryption and public access', async () => {
  const Bucket = await createBucket();

  expect((await ok('GetBucketVersioning', { Bucket })).Status).toBeUndefined();
  for (const Status of ['Enabled', 'Suspended'] as const) {
    await ok('PutBucketVersioning', { Bucket, VersioningConfiguration: { Status } });
    expect((await ok('GetBucketVersioning', { Bucket })).Status).toBe(Status);
  }

  const TagSet = [{ Key: 'k', Value: '' }];
  await ok('PutBucketTagging', { Bucket, Tagging: { TagSet } });
  expect((await ok('GetBucketTagging', { Bucket })).TagSet).toEqual(TagSet);
  await ok('PutBucketTagging', { Bucket, Tagging: { TagSet: [] } });
  const cleared = (await call('GetBucketTagging', { Bucket })).body as { TagSet?: unknown[] };
  expect(cleared.TagSet ?? []).toEqual([]);

  const initial = (await ok('GetBucketEncryption', { Bucket })).ServerSideEncryptionConfiguration;
  expect(initial?.Rules?.[0]?.ApplyServerSideEncryptionByDefault.SSEAlgorithm).toBe('AES256');
  const rule = {
    ApplyServerSideEncryptionByDefault: {
      SSEAlgorithm: 'aws:kms' as const,
      KMSMasterKeyID: 'alias/x',
    },
    BucketKeyEnabled: true,
  };
  await ok('PutBucketEncryption', {
    Bucket,
    ServerSideEncryptionConfiguration: { Rules: [rule] },
  });
  expect(
    (await ok('GetBucketEncryption', { Bucket })).ServerSideEncryptionConfiguration?.Rules?.[0],
  ).toMatchObject(rule);

  const block = {
    BlockPublicAcls: true,
    IgnorePublicAcls: true,
    BlockPublicPolicy: true,
    RestrictPublicBuckets: true,
  };
  const access = async () =>
    (await ok('GetPublicAccessBlock', { Bucket })).PublicAccessBlockConfiguration;
  expect(await access()).toEqual(block);
  const open = { ...block, BlockPublicPolicy: false };
  await ok('PutPublicAccessBlock', { Bucket, PublicAccessBlockConfiguration: open });
  expect(await access()).toEqual(open);
});

test('reads, changes and removes the policy, CORS and lifecycle rules', async () => {
  const Bucket = await createBucket();
  const policyFor = (Principal: unknown) =>
    JSON.stringify({
      Version: '2012-10-17',
      Statement: [
        {
          Effect: 'Allow',
          Principal,
          Action: 's3:GetObject',
          Resource: `arn:aws:s3:::${Bucket}/*`,
        },
      ],
    });

  expect(await code('GetBucketPolicy', { Bucket })).toBe('NoSuchBucketPolicy');
  expect(await code('PutBucketPolicy', { Bucket, Policy: policyFor('*') })).toBe('AccessDenied');
  const Policy = policyFor({ AWS: 'arn:aws:iam::000000000000:root' });
  await ok('PutBucketPolicy', { Bucket, Policy });
  expect(JSON.parse((await ok('GetBucketPolicy', { Bucket })).Policy!)).toEqual(JSON.parse(Policy));
  await ok('DeleteBucketPolicy', { Bucket });
  expect(await code('GetBucketPolicy', { Bucket })).toBe('NoSuchBucketPolicy');

  expect(await code('GetBucketCors', { Bucket })).toBe('NoSuchCORSConfiguration');
  const CORSRules = [{ AllowedMethods: ['GET' as const], AllowedOrigins: ['*'], MaxAgeSeconds: 5 }];
  await ok('PutBucketCors', { Bucket, CORSConfiguration: { CORSRules } });
  expect((await ok('GetBucketCors', { Bucket })).CORSRules).toMatchObject(CORSRules);
  await ok('DeleteBucketCors', { Bucket });
  expect(await code('GetBucketCors', { Bucket })).toBe('NoSuchCORSConfiguration');

  const read = () => ok('GetBucketLifecycleConfiguration', { Bucket });
  expect(await code('GetBucketLifecycleConfiguration', { Bucket })).toBe(
    'NoSuchLifecycleConfiguration',
  );
  const Rules = [
    {
      ID: 'days',
      Status: 'Enabled' as const,
      Filter: { Prefix: 'logs/' },
      Expiration: { Days: 3 },
      Transitions: [{ Days: 1, StorageClass: 'GLACIER' as const }],
      NoncurrentVersionExpiration: { NoncurrentDays: 2 },
      AbortIncompleteMultipartUpload: { DaysAfterInitiation: 7 },
    },
    {
      ID: 'date',
      Status: 'Disabled' as const,
      Filter: {},
      Expiration: { Date: '2030-01-01T00:00:00.000Z' },
    },
  ];
  await ok('PutBucketLifecycleConfiguration', { Bucket, LifecycleConfiguration: { Rules } });
  const saved = (await read()).Rules!;
  expect(saved.map(({ ID }) => ID).sort()).toEqual(['date', 'days']);
  expect(saved.find(({ ID }) => ID === 'days')).toMatchObject(Rules[0]!);
  expect(saved.find(({ ID }) => ID === 'date')?.Expiration).toEqual(Rules[1]!.Expiration);
  // What was read must be accepted again, or editing would fail.
  await ok('PutBucketLifecycleConfiguration', { Bucket, LifecycleConfiguration: { Rules: saved } });
  await ok('DeleteBucketLifecycle', { Bucket });
  expect(await code('GetBucketLifecycleConfiguration', { Bucket })).toBe(
    'NoSuchLifecycleConfiguration',
  );
});
