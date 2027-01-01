import type { ListBucketsOutput } from '@awsome/shared';
import { useQuery } from '@tanstack/react-query';
import { callAws } from '../../api.ts';
import { useRegion } from '../../preferences.ts';

export interface Bucket {
  name: string;
  region: string;
  created: string;
}

export const bucketsKey = ['s3', 'buckets'];

/** Filtering and sorting cover the whole account, so this follows every page of results. */
export async function listBuckets(
  region: string,
  prefix?: string,
  signal?: AbortSignal,
): Promise<Bucket[]> {
  const buckets: Bucket[] = [];
  let token: string | undefined;
  do {
    const page: ListBucketsOutput = await callAws(
      's3',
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
