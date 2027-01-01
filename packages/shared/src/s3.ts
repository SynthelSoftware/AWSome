import { z } from 'zod';

// Zod would otherwise try eval, which the production content security policy blocks.
z.config({ jitless: true });

/** General purpose bucket naming rules. Floci does not enforce them, so this check matters. */
export const bucketName = z
  .string()
  .min(3, 'Bucket name must be at least 3 characters.')
  .max(63, 'Bucket name must be at most 63 characters.')
  .regex(
    /^[a-z0-9.-]*$/,
    'Bucket name can contain only lowercase letters, numbers, periods and hyphens.',
  )
  .regex(/^[a-z0-9].*[a-z0-9]$/, 'Bucket name must begin and end with a letter or number.')
  .refine((name) => !name.includes('..'), 'Bucket name must not contain two adjacent periods.')
  .refine(
    (name) => !/^\d+\.\d+\.\d+\.\d+$/.test(name),
    'Bucket name must not be formatted as an IP address.',
  )
  .refine(
    (name) => !/^(xn--|sthree-|amzn-s3-demo-)/.test(name),
    'Bucket name must not start with a reserved prefix.',
  )
  .refine(
    (name) => !/(-s3alias|--ol-s3|\.mrap|--x-s3|--table-s3|-an)$/.test(name),
    'Bucket name must not end with a reserved suffix.',
  );

export const s3Inputs = {
  ListBuckets: z.strictObject({
    // Always sent: without a page size the emulator leaves out each bucket's region.
    MaxBuckets: z.int().min(1).max(10_000).default(1000),
    ContinuationToken: z.string().min(1).optional(),
    Prefix: z.string().min(1).optional(),
  }),
  CreateBucket: z.strictObject({ Bucket: bucketName }),
  // Looser than creation, so a badly named bucket made by another tool can still be deleted.
  DeleteBucket: z.strictObject({
    Bucket: z
      .string()
      .min(1)
      .max(255)
      .regex(/^[\w.-]*\w[\w.-]*$/, 'Bucket name contains characters that are not allowed.'),
  }),
};

/** Shapes as they arrive over JSON, where dates are ISO strings. */
export interface ListBucketsOutput {
  Buckets?: { Name?: string; CreationDate?: string; BucketRegion?: string }[];
  ContinuationToken?: string;
}
