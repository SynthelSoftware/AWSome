import type { S3Input, S3Outputs } from '@awsome/shared';
import { callS3, type Bucket } from './buckets.ts';

export const objectsKey = (bucket: string) => ['s3', 'bucket', bucket, 'objects'];

type Target = S3Input<'DeleteObjects'>['Delete']['Objects'][number];

export function objectUrl(
  route: 'upload' | 'download',
  { name, region }: Bucket,
  key: string,
  versionId?: string,
): string {
  const query = new URLSearchParams({ region, bucket: name, key });
  if (versionId) query.set('versionId', versionId);
  return `/api/s3/objects/${route}?${query}`;
}

/** Checks the object first: a failed download would otherwise show nothing useful. */
export async function downloadObject(bucket: Bucket, key: string, versionId?: string) {
  await callS3('HeadObject', bucket.region, {
    Bucket: bucket.name,
    Key: key,
    ...(versionId && { VersionId: versionId }),
  });
  const link = document.createElement('a');
  link.href = objectUrl('download', bucket, key, versionId);
  link.download = '';
  link.click();
}

const withoutUndefined = ({ Key, VersionId }: { Key?: string; VersionId?: string }): Target => ({
  Key: Key ?? '',
  ...(VersionId && { VersionId }),
});

/** Deletes the given objects. Reports how many are gone after each request. */
export async function deleteObjects(
  { name, region }: Bucket,
  targets: Target[],
  onDeleted: (count: number) => void,
  signal: AbortSignal,
) {
  for (let start = 0; start < targets.length; start += 1000) {
    const Objects = targets.slice(start, start + 1000);
    const result: S3Outputs['DeleteObjects'] = await callS3(
      'DeleteObjects',
      region,
      { Bucket: name, Delete: { Objects } },
      signal,
    );
    const [first, ...others] = result.Errors ?? [];
    onDeleted(Objects.length - (first ? others.length + 1 : 0));
    if (first) {
      const more = others.length ? ` ${others.length} more could not be deleted either.` : '';
      throw new Error(`${first.Key}: ${first.Message ?? first.Code}.${more}`);
    }
  }
}

/**
 * Deletes everything under a prefix. Lists from the start each time, because what was listed
 * before is gone by then.
 */
export async function deleteUnder(
  bucket: Bucket,
  prefix: string,
  everyVersion: boolean,
  onDeleted: (count: number) => void,
  signal: AbortSignal,
) {
  const input = { Bucket: bucket.name, ...(prefix && { Prefix: prefix }) };
  for (;;) {
    let found: Target[];
    if (everyVersion) {
      const page = await callS3('ListObjectVersions', bucket.region, input, signal);
      found = [...(page.Versions ?? []), ...(page.DeleteMarkers ?? [])].map(withoutUndefined);
    } else {
      const page = await callS3('ListObjectsV2', bucket.region, input, signal);
      found = (page.Contents ?? []).map(({ Key }) => ({ Key: Key ?? '' }));
    }
    if (!found.length) return;
    await deleteObjects(bucket, found, onDeleted, signal);
  }
}
