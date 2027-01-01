import { randomUUID } from 'node:crypto';
import { AxeBuilder } from '@axe-core/playwright';
import { regionHeader, type S3Input, type S3Operation, type S3Outputs } from '@awsome/shared';
import { expect, test as base, type Page } from '@playwright/test';

const api = 'http://localhost:3100';

type Output<Name extends S3Operation> = Name extends keyof S3Outputs ? S3Outputs[Name] : object;

export async function callS3<Name extends S3Operation>(
  operation: Name,
  input: S3Input<Name>,
  region = 'us-east-1',
): Promise<Output<Name>> {
  const response = await fetch(`${api}/api/s3/${operation}`, {
    method: 'POST',
    headers: { origin: api, [regionHeader]: region },
    body: JSON.stringify(input),
  });
  return (await response.json()) as Output<Name>;
}

export async function putFile(bucket: string, key: string, text = 'x') {
  const query = new URLSearchParams({ region: 'us-east-1', bucket, key });
  const response = await fetch(`${api}/api/s3/objects/upload?${query}`, {
    method: 'POST',
    headers: { origin: api, 'content-type': 'text/plain' },
    body: text,
  });
  expect(response.status).toBe(200);
}

async function removeBucket(Bucket: string, region: string) {
  for (;;) {
    const { Versions = [], DeleteMarkers = [] } = await callS3(
      'ListObjectVersions',
      { Bucket },
      region,
    );
    const Objects = [...Versions, ...DeleteMarkers].map(({ Key, VersionId }) => ({
      Key: Key!,
      ...(VersionId && { VersionId }),
    }));
    if (!Objects.length) break;
    await callS3('DeleteObjects', { Bucket, Delete: { Objects: Objects.slice(0, 1000) } }, region);
  }
  await callS3('DeleteBucket', { Bucket }, region);
}

/** `bucketName` is unique for each test, and its bucket is removed even when the test fails. */
export const test = base.extend<{ bucketName: string; bucket: string }>({
  // eslint-disable-next-line no-empty-pattern
  bucketName: async ({}, use) => {
    const name = `awsome-e2e-${randomUUID()}`;
    await use(name);
    const { Buckets = [] } = await callS3('ListBuckets', { Prefix: name });
    for (const { Name, BucketRegion } of Buckets) await removeBucket(Name!, BucketRegion!);
  },
  /** The same, already created in us-east-1. */
  bucket: async ({ bucketName }, use) => {
    await callS3('CreateBucket', { Bucket: bucketName });
    await use(bucketName);
  },
});

export async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const problems = violations.flatMap(({ id, nodes }) =>
    nodes.map(({ target, failureSummary }) => `${id}: ${String(target)} ${failureSummary}`),
  );
  expect(problems).toEqual([]);
}

export const row = (page: Page, name: string) => page.getByRole('row', { name: new RegExp(name) });
