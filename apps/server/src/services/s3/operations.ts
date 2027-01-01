import * as s3 from '@aws-sdk/client-s3';
import { s3Inputs, type S3Operation } from '@awsome/shared';
import type { z } from 'zod';
import { defineOperation, type CallContext, type Operation } from '../../operation.ts';

const timeoutMs = 15_000;

interface Options {
  paginated?: boolean;
  note?: string;
}

function define<Name extends S3Operation>(
  name: Name,
  kind: Operation['kind'],
  send: (
    client: s3.S3Client,
    input: z.output<(typeof s3Inputs)[Name]>,
    options: { abortSignal: AbortSignal },
    context: CallContext,
  ) => Promise<object>,
  { paginated = false, note }: Options = {},
): Operation {
  return defineOperation<z.output<(typeof s3Inputs)[Name]>>({
    kind,
    // Listed here only when s3.integration.test.ts proves it. Keep docs/SUPPORT_MATRIX.md in step.
    status: 'supported',
    paginated,
    ...(note && { note }),
    timeoutMs,
    input: s3Inputs[name] as unknown as z.ZodType<z.output<(typeof s3Inputs)[Name]>>,
    run: (input, context) =>
      send(context.clients.s3(context.region), input, { abortSignal: context.signal }, context),
  });
}

export const s3Operations: Record<S3Operation, Operation> = {
  ListBuckets: define('ListBuckets', 'read', (c, i, o) => c.send(new s3.ListBucketsCommand(i), o), {
    paginated: true,
  }),
  CreateBucket: define(
    'CreateBucket',
    'write',
    (c, { Bucket, CreateBucketConfiguration: config }, o, { region }) => {
      // us-east-1 is the default and must not be named.
      const location =
        region === 'us-east-1' ? {} : { LocationConstraint: region as s3.BucketLocationConstraint };
      const CreateBucketConfiguration = { ...config, ...location };
      const needed = Object.keys(CreateBucketConfiguration).length > 0;
      return c.send(
        new s3.CreateBucketCommand({ Bucket, ...(needed && { CreateBucketConfiguration }) }),
        o,
      );
    },
    { note: 'Floci accepts bucket names that AWS refuses. AWSome checks names itself.' },
  ),
  DeleteBucket: define('DeleteBucket', 'write', (c, i, o) =>
    c.send(new s3.DeleteBucketCommand(i), o),
  ),

  ListObjectsV2: define(
    'ListObjectsV2',
    'read',
    (c, i, o) => c.send(new s3.ListObjectsV2Command(i), o),
    { paginated: true },
  ),
  ListObjectVersions: define(
    'ListObjectVersions',
    'read',
    (c, i, o) => c.send(new s3.ListObjectVersionsCommand(i), o),
    { paginated: true },
  ),
  HeadObject: define('HeadObject', 'read', (c, i, o) => c.send(new s3.HeadObjectCommand(i), o)),
  PutObject: define('PutObject', 'write', (c, i, o) =>
    c.send(new s3.PutObjectCommand({ ...i, Body: '' }), o),
  ),
  DeleteObjects: define('DeleteObjects', 'write', (c, i, o) =>
    c.send(new s3.DeleteObjectsCommand(i), o),
  ),
  GetObjectTagging: define('GetObjectTagging', 'read', (c, i, o) =>
    c.send(new s3.GetObjectTaggingCommand(i), o),
  ),
  PutObjectTagging: define('PutObjectTagging', 'write', (c, i, o) =>
    c.send(new s3.PutObjectTaggingCommand(i), o),
  ),

  GetBucketVersioning: define('GetBucketVersioning', 'read', (c, i, o) =>
    c.send(new s3.GetBucketVersioningCommand(i), o),
  ),
  PutBucketVersioning: define('PutBucketVersioning', 'write', (c, i, o) =>
    c.send(new s3.PutBucketVersioningCommand(i), o),
  ),
  GetBucketTagging: define('GetBucketTagging', 'read', (c, i, o) =>
    c.send(new s3.GetBucketTaggingCommand(i), o),
  ),
  PutBucketTagging: define('PutBucketTagging', 'write', (c, i, o) =>
    c.send(new s3.PutBucketTaggingCommand(i), o),
  ),
  GetBucketEncryption: define('GetBucketEncryption', 'read', (c, i, o) =>
    c.send(new s3.GetBucketEncryptionCommand(i), o),
  ),
  PutBucketEncryption: define(
    'PutBucketEncryption',
    'write',
    (c, i, o) => c.send(new s3.PutBucketEncryptionCommand(i), o),
    { note: 'Floci does not check that the KMS key exists.' },
  ),
  GetPublicAccessBlock: define('GetPublicAccessBlock', 'read', (c, i, o) =>
    c.send(new s3.GetPublicAccessBlockCommand(i), o),
  ),
  PutPublicAccessBlock: define('PutPublicAccessBlock', 'write', (c, i, o) =>
    c.send(new s3.PutPublicAccessBlockCommand(i), o),
  ),
  GetBucketPolicy: define('GetBucketPolicy', 'read', (c, i, o) =>
    c.send(new s3.GetBucketPolicyCommand(i), o),
  ),
  PutBucketPolicy: define('PutBucketPolicy', 'write', (c, i, o) =>
    c.send(new s3.PutBucketPolicyCommand(i), o),
  ),
  DeleteBucketPolicy: define('DeleteBucketPolicy', 'write', (c, i, o) =>
    c.send(new s3.DeleteBucketPolicyCommand(i), o),
  ),
  GetBucketCors: define('GetBucketCors', 'read', (c, i, o) =>
    c.send(new s3.GetBucketCorsCommand(i), o),
  ),
  PutBucketCors: define('PutBucketCors', 'write', (c, i, o) =>
    c.send(new s3.PutBucketCorsCommand(i), o),
  ),
  DeleteBucketCors: define('DeleteBucketCors', 'write', (c, i, o) =>
    c.send(new s3.DeleteBucketCorsCommand(i), o),
  ),
  GetBucketLifecycleConfiguration: define('GetBucketLifecycleConfiguration', 'read', (c, i, o) =>
    c.send(new s3.GetBucketLifecycleConfigurationCommand(i), o),
  ),
  PutBucketLifecycleConfiguration: define('PutBucketLifecycleConfiguration', 'write', (c, i, o) =>
    c.send(new s3.PutBucketLifecycleConfigurationCommand(i), o),
  ),
  DeleteBucketLifecycle: define('DeleteBucketLifecycle', 'write', (c, i, o) =>
    c.send(new s3.DeleteBucketLifecycleCommand(i), o),
  ),
};
