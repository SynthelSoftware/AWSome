import type { S3Input, S3Operation, S3Outputs } from '@awsome/shared';
import { useQuery } from '@tanstack/react-query';
import { useOutletContext } from 'react-router';
import { ApiFailure, callAws } from '../../api.ts';
import { useRegion } from '../../preferences.ts';

export interface Bucket {
  name: string;
  region: string;
  created: string;
}

export const bucketsKey = ['s3', 'buckets'];
export const bucketKey = (name: string) => ['s3', 'bucket', name];
export const bucketPath = (name: string) => `/s3/buckets/${encodeURIComponent(name)}`;

type Output<Name extends S3Operation> = Name extends keyof S3Outputs ? S3Outputs[Name] : object;

export function callS3<Name extends S3Operation>(
  operation: Name,
  region: string,
  input: S3Input<Name>,
  signal?: AbortSignal,
): Promise<Output<Name>> {
  return callAws<Output<Name>>('s3', operation, region, input, signal);
}

/** Filtering and sorting cover the whole account, so this follows every page of results. */
export async function listBuckets(
  region: string,
  prefix?: string,
  signal?: AbortSignal,
): Promise<Bucket[]> {
  const buckets: Bucket[] = [];
  let token: string | undefined;
  do {
    const page: S3Outputs['ListBuckets'] = await callS3(
      'ListBuckets',
      region,
      { ...(prefix && { Prefix: prefix }), ...(token && { ContinuationToken: token }) },
      signal,
    );
    for (const { Name, BucketRegion, CreationDate } of page.Buckets ?? []) {
      buckets.push({ name: Name ?? '', region: BucketRegion ?? '', created: CreationDate ?? '' });
    }
    token = page.ContinuationToken;
  } while (token);
  return buckets;
}

export async function findBucket(region: string, name: string, signal?: AbortSignal) {
  const matches = await listBuckets(region, name, signal);
  return matches.find((bucket) => bucket.name === name) ?? null;
}

export function useBuckets() {
  const [region] = useRegion();
  return useQuery({
    // The answer is the same from every region, so the region is not part of the key.
    queryKey: bucketsKey,
    queryFn: ({ signal }) => listBuckets(region!, undefined, signal),
    enabled: region !== undefined,
  });
}

/** The bucket this page belongs to, loaded by BucketLayout. */
export const useBucket = () => useOutletContext<Bucket>();

/** AWS reports a setting that was never configured as an error. These mean "not set". */
const notSetCodes = new Set([
  'NoSuchBucketPolicy',
  'NoSuchCORSConfiguration',
  'NoSuchLifecycleConfiguration',
  'NoSuchTagSet',
  'NoSuchPublicAccessBlockConfiguration',
  'ServerSideEncryptionConfigurationNotFoundError',
]);

export type SettingOperation = Extract<S3Operation, `GetBucket${string}` | 'GetPublicAccessBlock'>;

/** Loads one bucket setting. The data is null when it is not set. */
export function useSetting<Name extends SettingOperation>(operation: Name) {
  const { name, region } = useBucket();
  return useQuery<Output<Name> | null>({
    queryKey: [...bucketKey(name), operation],
    queryFn: async ({ signal }) => {
      try {
        return await callS3(operation, region, { Bucket: name } as S3Input<Name>, signal);
      } catch (error) {
        if (error instanceof ApiFailure && notSetCodes.has(error.details?.code ?? '')) return null;
        throw error;
      }
    },
  });
}
