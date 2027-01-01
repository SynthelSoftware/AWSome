import { z } from './zod.ts';
import { tagSet } from './tags.ts';

const fifoName = /^[\w-]{1,75}\.fifo$/;
const QueueName = z
  .string()
  .min(1, 'Enter a name for the queue.')
  .max(80, 'The name must be at most 80 characters.')
  .refine(
    (name) => /^[\w-]+$/.test(name) || fifoName.test(name),
    'The name can contain only letters, numbers, hyphens and underscores.',
  );
const QueueUrl = z.url('Choose a queue.');
/** SQS takes every attribute as text. */
const whole = (what: string, min: number, max: number, unit: string) =>
  z
    .string()
    .refine(
      (text) => /^\d+$/.test(text) && Number(text) >= min && Number(text) <= max,
      `The ${what} must be between ${min.toLocaleString('en-US')} and ${max.toLocaleString('en-US')} ${unit}.`,
    );
const flag = z.enum(['true', 'false']);
/** An empty text removes the policy. */
const json = (what: string) =>
  z.string().refine((text) => {
    try {
      return text === '' || typeof JSON.parse(text) === 'object';
    } catch {
      return false;
    }
  }, `The ${what} must be valid JSON.`);

const Attributes = z
  .strictObject({
    VisibilityTimeout: whole('visibility timeout', 0, 43_200, 'seconds'),
    MessageRetentionPeriod: whole('message retention period', 60, 1_209_600, 'seconds'),
    DelaySeconds: whole('delivery delay', 0, 900, 'seconds'),
    MaximumMessageSize: whole('maximum message size', 1024, 1_048_576, 'bytes'),
    ReceiveMessageWaitTimeSeconds: whole('receive message wait time', 0, 20, 'seconds'),
    SqsManagedSseEnabled: flag,
    FifoQueue: z.literal('true'),
    ContentBasedDeduplication: flag,
    Policy: json('access policy'),
    RedrivePolicy: json('redrive policy'),
  })
  .partial();
const MessageAttributes = z
  .record(
    z.string().regex(/^[\w.-]{1,256}$/, 'Enter a name for the attribute.'),
    z.strictObject({
      DataType: z.enum(['String', 'Number']),
      StringValue: z.string().min(1, 'Enter a value for the attribute.'),
    }),
  )
  .refine((all) => Object.keys(all).length <= 10, 'A message can have at most 10 attributes.');
const group = z
  .string()
  .min(1, 'Enter a message group ID.')
  .max(128, 'The ID must be at most 128 characters.');

export const sqsTags = tagSet(50);
export const sqsInputs = {
  ListQueues: z.strictObject({
    QueueNamePrefix: z.string().min(1).max(80).optional(),
    MaxResults: z.int().min(1).max(1000).optional(),
    NextToken: z.string().min(1).optional(),
  }),
  GetQueueAttributes: z.strictObject({ QueueUrl, AttributeNames: z.tuple([z.literal('All')]) }),
  CreateQueue: z
    .strictObject({
      QueueName,
      Attributes,
      tags: z.record(z.string(), z.string()).optional(),
    })
    .refine(({ QueueName: name, Attributes: { FifoQueue } }) => !FifoQueue || fifoName.test(name), {
      message: 'The name of a FIFO queue must end with .fifo.',
      path: ['QueueName'],
    }),
  SetQueueAttributes: z.strictObject({ QueueUrl, Attributes }),
  DeleteQueue: z.strictObject({ QueueUrl }),
  PurgeQueue: z.strictObject({ QueueUrl }),
  ListQueueTags: z.strictObject({ QueueUrl }),
  TagQueue: z.strictObject({ QueueUrl, Tags: z.record(z.string(), z.string()) }),
  UntagQueue: z.strictObject({ QueueUrl, TagKeys: z.array(z.string()).min(1) }),
  SendMessage: z.strictObject({
    QueueUrl,
    MessageBody: z.string().min(1, 'Enter a message body.'),
    DelaySeconds: z
      .int('Enter a delay.')
      .min(0)
      .max(900, 'The delay must be between 0 and 900 seconds.')
      .optional(),
    MessageAttributes: MessageAttributes.optional(),
    MessageGroupId: group.optional(),
    MessageDeduplicationId: z.string().min(1).max(128).optional(),
  }),
  ReceiveMessage: z.strictObject({
    QueueUrl,
    MaxNumberOfMessages: z.int().min(1).max(10),
    WaitTimeSeconds: z.int().min(0).max(5),
    VisibilityTimeout: z.int().min(0).max(43_200).optional(),
    MessageAttributeNames: z.tuple([z.literal('All')]),
    MessageSystemAttributeNames: z.tuple([z.literal('All')]),
  }),
  DeleteMessage: z.strictObject({ QueueUrl, ReceiptHandle: z.string().min(1) }),
};
export type QueueAttributes = z.infer<typeof Attributes>;
export type SqsInput<Name extends keyof typeof sqsInputs> = z.input<(typeof sqsInputs)[Name]>;

export interface SqsMessage {
  MessageId: string;
  ReceiptHandle: string;
  Body: string;
  Attributes?: Record<string, string>;
  MessageAttributes?: Record<string, { DataType: string; StringValue?: string }>;
}
export interface SqsOutputs {
  ListQueues: { QueueUrls?: string[]; NextToken?: string };
  GetQueueAttributes: { Attributes?: Record<string, string> };
  CreateQueue: { QueueUrl: string };
  ListQueueTags: { Tags?: Record<string, string> };
  SendMessage: { MessageId: string };
  ReceiveMessage: { Messages?: SqsMessage[] };
}
