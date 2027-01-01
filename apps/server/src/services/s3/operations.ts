import { CreateBucketCommand, DeleteBucketCommand, ListBucketsCommand } from '@aws-sdk/client-s3';
import { s3Inputs } from '@awsome/shared';
import { defineOperation, type Operation } from '../../operation.ts';

const timeoutMs = 15_000;

// Change a status only when s3.integration.test.ts proves it, and update docs/SUPPORT_MATRIX.md.
export const s3Operations: Record<string, Operation> = {
  ListBuckets: defineOperation({
    kind: 'read',
    status: 'supported',
    paginated: true,
    timeoutMs,
    input: s3Inputs.ListBuckets,
    run: (input, { clients, region, signal }) =>
      clients.s3(region).send(new ListBucketsCommand(input), { abortSignal: signal }),
  }),
  CreateBucket: defineOperation({
    kind: 'write',
    status: 'supported',
    paginated: false,
    note: 'Floci accepts bucket names that AWS refuses. AWSome checks names itself.',
    timeoutMs,
    input: s3Inputs.CreateBucket,
    // The SDK adds the location constraint from the client's region.
    run: (input, { clients, region, signal }) =>
      clients.s3(region).send(new CreateBucketCommand(input), { abortSignal: signal }),
  }),
  DeleteBucket: defineOperation({
    kind: 'write',
    status: 'supported',
    paginated: false,
    timeoutMs,
    input: s3Inputs.DeleteBucket,
    run: (input, { clients, region, signal }) =>
      clients.s3(region).send(new DeleteBucketCommand(input), { abortSignal: signal }),
  }),
};
