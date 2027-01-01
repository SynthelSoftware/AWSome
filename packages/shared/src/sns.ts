import { z } from './zod.ts';
import { tagSet, type Tag } from './tags.ts';

const fifoName = /^[\w-]{1,251}\.fifo$/;
const TopicArn = z.string().startsWith('arn:', 'Choose a topic.');
const SubscriptionArn = z.string().startsWith('arn:');
const ResourceArn = z.string().startsWith('arn:');
const NextToken = z.string().min(1).optional();
const flag = z.enum(['true', 'false']);
const isObject = (text: string) => {
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed);
  } catch {
    return false;
  }
};
const policy = (what: string) =>
  z.string().refine((text) => text === '' || isObject(text), `The ${what} must be a JSON object.`);
const DisplayName = z.string().max(100, 'The display name must be at most 100 characters.');

/** The protocols that can be chosen, with the name of their endpoint and an example. */
export const protocols = {
  sqs: ['Amazon SQS', 'arn:aws:sqs:us-east-1:000000000000:orders'],
  lambda: ['AWS Lambda', 'arn:aws:lambda:us-east-1:000000000000:function:orders'],
  http: ['HTTP', 'http://example.com/messages'],
  https: ['HTTPS', 'https://example.com/messages'],
  email: ['Email', 'person@example.com'],
  'email-json': ['Email-JSON', 'person@example.com'],
  sms: ['SMS', '+14155550100'],
  firehose: [
    'Amazon Data Firehose',
    'arn:aws:firehose:us-east-1:000000000000:deliverystream/orders',
  ],
} as const;
export type Protocol = keyof typeof protocols;
const endpoints: Record<Protocol, [RegExp, string]> = {
  sqs: [/^arn:[\w-]+:sqs:/, 'Choose a queue.'],
  lambda: [/^arn:[\w-]+:lambda:/, 'Choose a function.'],
  http: [/^http:\/\/\S+$/, 'Enter a URL that begins with http://.'],
  https: [/^https:\/\/\S+$/, 'Enter a URL that begins with https://.'],
  email: [/^\S+@\S+$/, 'Enter an email address.'],
  'email-json': [/^\S+@\S+$/, 'Enter an email address.'],
  sms: [/^\+\d{5,15}$/, 'Enter a phone number with its country code, such as +14155550100.'],
  firehose: [/^arn:[\w-]+:firehose:/, 'Enter the ARN of a delivery stream.'],
};

export const snsTags = tagSet(50);
export const snsInputs = {
  ListTopics: z.strictObject({ NextToken }),
  GetTopicAttributes: z.strictObject({ TopicArn }),
  CreateTopic: z
    .strictObject({
      Name: z
        .string()
        .min(1, 'Enter a name for the topic.')
        .max(256, 'The name must be at most 256 characters.')
        .refine(
          (name) => /^[\w-]+$/.test(name) || fifoName.test(name),
          'The name can contain only letters, numbers, hyphens and underscores.',
        ),
      Attributes: z
        .strictObject({
          DisplayName,
          FifoTopic: z.literal('true'),
          ContentBasedDeduplication: flag,
        })
        .partial(),
      Tags: snsTags.optional(),
    })
    .refine(({ Name, Attributes: { FifoTopic } }) => !FifoTopic || fifoName.test(Name), {
      message: 'The name of a FIFO topic must end with .fifo.',
      path: ['Name'],
    }),
  SetTopicAttributes: z
    .strictObject({
      TopicArn,
      AttributeName: z.enum(['DisplayName', 'Policy', 'ContentBasedDeduplication']),
      AttributeValue: z.string(),
    })
    .refine(
      ({ AttributeName, AttributeValue }) => AttributeName !== 'Policy' || isObject(AttributeValue),
      { message: 'The access policy must be a JSON object.', path: ['AttributeValue'] },
    ),
  DeleteTopic: z.strictObject({ TopicArn }),
  ListSubscriptions: z.strictObject({ NextToken }),
  ListSubscriptionsByTopic: z.strictObject({ TopicArn, NextToken }),
  GetSubscriptionAttributes: z.strictObject({ SubscriptionArn }),
  Subscribe: z
    .strictObject({
      TopicArn,
      Protocol: z.enum(Object.keys(protocols) as Protocol[], 'Choose a protocol.'),
      Endpoint: z.string(),
      ReturnSubscriptionArn: z.literal(true),
      Attributes: z
        .strictObject({
          RawMessageDelivery: flag,
          FilterPolicy: policy('filter policy'),
          FilterPolicyScope: z.enum(['MessageAttributes', 'MessageBody']),
        })
        .partial(),
    })
    .superRefine(({ Protocol, Endpoint }, context) => {
      const [pattern, message] = endpoints[Protocol] ?? [];
      if (pattern && !pattern.test(Endpoint)) {
        context.addIssue({ code: 'custom', message: message!, path: ['Endpoint'] });
      }
    }),
  SetSubscriptionAttributes: z.strictObject({
    SubscriptionArn,
    AttributeName: z.enum([
      'RawMessageDelivery',
      'FilterPolicy',
      'FilterPolicyScope',
      'RedrivePolicy',
    ]),
    AttributeValue: z.string(),
  }),
  Unsubscribe: z.strictObject({ SubscriptionArn }),
  Publish: z.strictObject({
    TopicArn,
    Subject: z.string().max(100, 'The subject must be at most 100 characters.').optional(),
    Message: z.string().min(1, 'Enter a message.').max(262_144, 'The message is too long.'),
    MessageAttributes: z
      .record(
        z.string().regex(/^[\w.-]{1,256}$/, 'Enter a name for the attribute.'),
        z.strictObject({
          DataType: z.enum(['String', 'Number']),
          StringValue: z.string().min(1, 'Enter a value for the attribute.'),
        }),
      )
      .optional(),
    MessageGroupId: z.string().min(1, 'Enter a message group ID.').max(128).optional(),
    MessageDeduplicationId: z.string().min(1).max(128).optional(),
  }),
  ListTagsForResource: z.strictObject({ ResourceArn }),
  TagResource: z.strictObject({ ResourceArn, Tags: snsTags }),
  UntagResource: z.strictObject({ ResourceArn, TagKeys: z.array(z.string()).min(1) }),
};
export type SnsInput<Name extends keyof typeof snsInputs> = z.input<(typeof snsInputs)[Name]>;

export interface Subscription {
  /** "PendingConfirmation" until someone confirms it. */
  SubscriptionArn: string;
  TopicArn: string;
  Protocol: Protocol;
  Endpoint: string;
}
interface Paged {
  NextToken?: string;
}
export interface SnsOutputs {
  ListTopics: Paged & { Topics?: { TopicArn: string }[] };
  GetTopicAttributes: { Attributes?: Record<string, string> };
  CreateTopic: { TopicArn: string };
  ListSubscriptions: Paged & { Subscriptions?: Subscription[] };
  ListSubscriptionsByTopic: Paged & { Subscriptions?: Subscription[] };
  GetSubscriptionAttributes: { Attributes?: Record<string, string> };
  Subscribe: { SubscriptionArn: string };
  Publish: { MessageId: string };
  ListTagsForResource: { Tags?: Tag[] };
}
