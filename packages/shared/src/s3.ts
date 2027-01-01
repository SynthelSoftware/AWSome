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

/** Looser than creation, so badly named buckets made by other tools can still be managed. */
const existingBucket = z
  .string()
  .min(1)
  .max(255)
  .regex(/^[\w.-]*\w[\w.-]*$/, 'Bucket name contains characters that are not allowed.');

export const objectKey = z
  .string()
  .min(1, 'Enter a name.')
  .refine(
    (key) => new TextEncoder().encode(key).length <= 1024,
    'The full key must be at most 1,024 bytes.',
  );
const versionId = z.string().min(1).max(1024);

const tag = z.strictObject({
  Key: z
    .string()
    .min(1, 'Every tag needs a key.')
    .max(128, 'A tag key must be at most 128 characters.')
    .refine((key) => !/^aws:/i.test(key), 'A tag key must not start with "aws:".'),
  Value: z.string().max(256, 'A tag value must be at most 256 characters.'),
});
const tagSet = (limit: number) =>
  z
    .array(tag)
    .max(limit, `At most ${limit} tags are allowed.`)
    .refine(
      (tags) => new Set(tags.map(({ Key }) => Key)).size === tags.length,
      'Tag keys must be unique.',
    );
export const bucketTags = tagSet(50);
export const objectTags = tagSet(10);

const days = z
  .int('Days must be a whole number.')
  .min(1, 'Days must be at least 1.')
  .max(2_147_483_647);
// JSON has no dates, so they arrive as text. The SDK needs real dates.
const date = z.iso.datetime({ offset: true }).transform((value) => new Date(value));
const storageClass = z.enum([
  'STANDARD_IA',
  'ONEZONE_IA',
  'INTELLIGENT_TIERING',
  'GLACIER_IR',
  'GLACIER',
  'DEEP_ARCHIVE',
]);
const size = z.int().min(0);

export const lifecycleRules = z
  .array(
    z
      .strictObject({
        ID: z.string().max(255, 'A rule name must be at most 255 characters.').optional(),
        Status: z.enum(['Enabled', 'Disabled']),
        Filter: z.strictObject({
          Prefix: z.string().max(1024).optional(),
          Tag: tag.optional(),
          ObjectSizeGreaterThan: size.optional(),
          ObjectSizeLessThan: size.optional(),
          And: z
            .strictObject({
              Prefix: z.string().max(1024).optional(),
              Tags: z.array(tag).optional(),
              ObjectSizeGreaterThan: size.optional(),
              ObjectSizeLessThan: size.optional(),
            })
            .optional(),
        }),
        Expiration: z
          .strictObject({
            Days: days.optional(),
            Date: date.optional(),
            ExpiredObjectDeleteMarker: z.boolean().optional(),
          })
          .optional(),
        Transitions: z
          .array(
            z.strictObject({
              Days: z.int().min(0).optional(),
              Date: date.optional(),
              StorageClass: storageClass,
            }),
          )
          .optional(),
        NoncurrentVersionExpiration: z
          .strictObject({
            NoncurrentDays: days,
            NewerNoncurrentVersions: z.int().min(1).max(100).optional(),
          })
          .optional(),
        NoncurrentVersionTransitions: z
          .array(
            z.strictObject({
              NoncurrentDays: z.int().min(0),
              NewerNoncurrentVersions: z.int().min(1).max(100).optional(),
              StorageClass: storageClass,
            }),
          )
          .optional(),
        AbortIncompleteMultipartUpload: z.strictObject({ DaysAfterInitiation: days }).optional(),
      })
      .refine(
        (rule) =>
          rule.Expiration ||
          rule.Transitions?.length ||
          rule.NoncurrentVersionExpiration ||
          rule.NoncurrentVersionTransitions?.length ||
          rule.AbortIncompleteMultipartUpload,
        'Choose at least one action for the rule.',
      ),
  )
  .min(1)
  .max(1000)
  .refine((rules) => {
    const ids = rules.flatMap(({ ID }) => ID ?? []);
    return new Set(ids).size === ids.length;
  }, 'Rule names must be unique.');

export const corsRules = z
  .array(
    z.strictObject({
      ID: z.string().max(255).optional(),
      AllowedMethods: z.array(z.enum(['GET', 'PUT', 'POST', 'DELETE', 'HEAD'])).min(1),
      AllowedOrigins: z.array(z.string().min(1)).min(1),
      AllowedHeaders: z.array(z.string().min(1)).optional(),
      ExposeHeaders: z.array(z.string().min(1)).optional(),
      MaxAgeSeconds: z.int().min(0).optional(),
    }),
  )
  .min(1)
  .max(100);

/** Checks only the outer shape. The emulator judges the statements themselves. */
export const bucketPolicy = z
  .string()
  .refine(
    (text) => new TextEncoder().encode(text).length <= 20 * 1024,
    'A bucket policy must be at most 20 KB.',
  )
  .refine((text) => {
    try {
      const policy: unknown = JSON.parse(text);
      return typeof policy === 'object' && policy !== null && 'Statement' in policy;
    } catch {
      return false;
    }
  }, 'The policy must be a JSON object with a Statement.');

const bucketOnly = z.strictObject({ Bucket: existingBucket });
const maxKeys = z.int().min(1).max(1000).default(1000);

export const s3Inputs = {
  ListBuckets: z.strictObject({
    // Always sent: without a page size the emulator leaves out each bucket's region.
    MaxBuckets: z.int().min(1).max(10_000).default(1000),
    ContinuationToken: z.string().min(1).optional(),
    Prefix: z.string().min(1).optional(),
  }),
  CreateBucket: z.strictObject({
    Bucket: bucketName,
    CreateBucketConfiguration: z.strictObject({ Tags: bucketTags }).optional(),
  }),
  DeleteBucket: bucketOnly,

  ListObjectsV2: z.strictObject({
    Bucket: existingBucket,
    Prefix: z.string().max(1024).optional(),
    Delimiter: z.literal('/').optional(),
    MaxKeys: maxKeys,
    ContinuationToken: z.string().min(1).optional(),
  }),
  ListObjectVersions: z.strictObject({
    Bucket: existingBucket,
    Prefix: z.string().max(1024).optional(),
    Delimiter: z.literal('/').optional(),
    MaxKeys: maxKeys,
    KeyMarker: z.string().optional(),
    VersionIdMarker: z.string().optional(),
  }),
  HeadObject: z.strictObject({
    Bucket: existingBucket,
    Key: objectKey,
    VersionId: versionId.optional(),
  }),
  /** Creates an empty folder object. Files go through the streaming upload route. */
  PutObject: z.strictObject({
    Bucket: existingBucket,
    Key: objectKey.refine((key) => key.endsWith('/'), 'A folder key must end with "/".'),
  }),
  DeleteObjects: z.strictObject({
    Bucket: existingBucket,
    Delete: z.strictObject({
      Objects: z
        .array(z.strictObject({ Key: z.string().min(1), VersionId: versionId.optional() }))
        .min(1)
        .max(1000),
    }),
  }),
  GetObjectTagging: z.strictObject({ Bucket: existingBucket, Key: objectKey }),
  PutObjectTagging: z.strictObject({
    Bucket: existingBucket,
    Key: objectKey,
    Tagging: z.strictObject({ TagSet: objectTags }),
  }),

  GetBucketVersioning: bucketOnly,
  PutBucketVersioning: z.strictObject({
    Bucket: existingBucket,
    VersioningConfiguration: z.strictObject({ Status: z.enum(['Enabled', 'Suspended']) }),
  }),
  GetBucketTagging: bucketOnly,
  PutBucketTagging: z.strictObject({
    Bucket: existingBucket,
    Tagging: z.strictObject({ TagSet: bucketTags }),
  }),
  GetBucketEncryption: bucketOnly,
  PutBucketEncryption: z.strictObject({
    Bucket: existingBucket,
    ServerSideEncryptionConfiguration: z.strictObject({
      Rules: z
        .array(
          z.strictObject({
            ApplyServerSideEncryptionByDefault: z.strictObject({
              SSEAlgorithm: z.enum(['AES256', 'aws:kms', 'aws:kms:dsse']),
              KMSMasterKeyID: z.string().min(1).max(2048).optional(),
            }),
            BucketKeyEnabled: z.boolean().optional(),
            BlockedEncryptionTypes: z
              .strictObject({ EncryptionType: z.array(z.enum(['NONE', 'SSE-C'])) })
              .optional(),
          }),
        )
        .length(1),
    }),
  }),
  GetPublicAccessBlock: bucketOnly,
  PutPublicAccessBlock: z.strictObject({
    Bucket: existingBucket,
    PublicAccessBlockConfiguration: z.strictObject({
      BlockPublicAcls: z.boolean(),
      IgnorePublicAcls: z.boolean(),
      BlockPublicPolicy: z.boolean(),
      RestrictPublicBuckets: z.boolean(),
    }),
  }),
  GetBucketPolicy: bucketOnly,
  PutBucketPolicy: z.strictObject({ Bucket: existingBucket, Policy: bucketPolicy }),
  DeleteBucketPolicy: bucketOnly,
  GetBucketCors: bucketOnly,
  PutBucketCors: z.strictObject({
    Bucket: existingBucket,
    CORSConfiguration: z.strictObject({ CORSRules: corsRules }),
  }),
  DeleteBucketCors: bucketOnly,
  GetBucketLifecycleConfiguration: bucketOnly,
  PutBucketLifecycleConfiguration: z.strictObject({
    Bucket: existingBucket,
    LifecycleConfiguration: z.strictObject({ Rules: lifecycleRules }),
  }),
  DeleteBucketLifecycle: bucketOnly,
};

/** Query string of the upload and download routes. */
export const objectAddress = s3Inputs.HeadObject;

export type S3Operation = keyof typeof s3Inputs;
/** What the browser sends, before defaults and dates are filled in. */
export type S3Input<Name extends S3Operation> = z.input<(typeof s3Inputs)[Name]>;
export type Tag = z.infer<typeof tag>;
export type LifecycleRule = z.input<typeof lifecycleRules>[number];
export type CorsRule = z.input<typeof corsRules>[number];
export type EncryptionRule =
  S3Input<'PutBucketEncryption'>['ServerSideEncryptionConfiguration']['Rules'][number];
export type PublicAccessBlock = S3Input<'PutPublicAccessBlock'>['PublicAccessBlockConfiguration'];

interface Listed {
  Key?: string;
  LastModified?: string;
  ETag?: string;
  Size?: number;
  StorageClass?: string;
}

/** The parts of each answer the console uses. Dates are ISO strings, as they arrive over JSON. */
export interface S3Outputs {
  ListBuckets: {
    Buckets?: { Name?: string; CreationDate?: string; BucketRegion?: string }[];
    ContinuationToken?: string;
  };
  ListObjectsV2: {
    Contents?: Listed[];
    CommonPrefixes?: { Prefix?: string }[];
    NextContinuationToken?: string;
  };
  ListObjectVersions: {
    Versions?: (Listed & { VersionId?: string; IsLatest?: boolean })[];
    DeleteMarkers?: {
      Key?: string;
      VersionId?: string;
      IsLatest?: boolean;
      LastModified?: string;
    }[];
    CommonPrefixes?: { Prefix?: string }[];
    IsTruncated?: boolean;
    NextKeyMarker?: string;
    NextVersionIdMarker?: string;
  };
  HeadObject: {
    ContentLength?: number;
    ContentType?: string;
    ETag?: string;
    LastModified?: string;
    ServerSideEncryption?: string;
    StorageClass?: string;
    VersionId?: string;
  };
  /** AWS answers 200 even when some keys could not be deleted. Always check `Errors`. */
  DeleteObjects: {
    Deleted?: { Key?: string; VersionId?: string }[];
    Errors?: { Key?: string; Code?: string; Message?: string }[];
  };
  GetObjectTagging: { TagSet?: Tag[] };
  GetBucketVersioning: { Status?: 'Enabled' | 'Suspended' };
  GetBucketTagging: { TagSet?: Tag[] };
  GetBucketEncryption: { ServerSideEncryptionConfiguration?: { Rules?: EncryptionRule[] } };
  GetPublicAccessBlock: { PublicAccessBlockConfiguration?: Partial<PublicAccessBlock> };
  GetBucketPolicy: { Policy?: string };
  GetBucketCors: { CORSRules?: CorsRule[] };
  GetBucketLifecycleConfiguration: { Rules?: LifecycleRule[] };
}
