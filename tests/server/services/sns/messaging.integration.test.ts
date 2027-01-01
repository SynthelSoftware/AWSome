import {
  cloudwatchInputs,
  snsInputs,
  sqsInputs,
  type CloudwatchOutputs,
  type SnsOutputs,
  type SqsOutputs,
} from '@awsome/shared';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { CloudWatchClient, PutMetricDataCommand } from '@aws-sdk/client-cloudwatch';
import { expect, test } from 'vitest';
import { emulator, testClient, uniqueName, useCleanup } from '../testClient.ts';

const sqs = testClient<SqsOutputs>()('sqs', sqsInputs);
const sns = testClient<SnsOutputs>()('sns', snsInputs);
const cloudwatch = testClient<CloudwatchOutputs>()('cloudwatch', cloudwatchInputs);
const cleanup = useCleanup();

type Attributes = Parameters<typeof sqs.ok<'CreateQueue'>>[1]['Attributes'];
async function makeQueue(Attributes: Attributes = {}, QueueName = uniqueName()) {
  const { QueueUrl } = await sqs.ok('CreateQueue', { QueueName, Attributes, tags: { team: 'a' } });
  cleanup(() => sqs.ok('DeleteQueue', { QueueUrl }));
  return { QueueUrl, arn: (await read(QueueUrl)).QueueArn! };
}
const read = async (QueueUrl: string) =>
  (await sqs.ok('GetQueueAttributes', { QueueUrl, AttributeNames: ['All'] })).Attributes!;
const receive = async (QueueUrl: string) => {
  const { Messages = [] } = await sqs.ok('ReceiveMessage', {
    QueueUrl,
    MaxNumberOfMessages: 10,
    WaitTimeSeconds: 1,
    MessageAttributeNames: ['All'],
    MessageSystemAttributeNames: ['All'],
  });
  return Messages;
};
async function makeTopic(Attributes = {}, Name = uniqueName()) {
  const Tags = [{ Key: 'team', Value: 'a' }];
  const { TopicArn } = await sns.ok('CreateTopic', { Name, Attributes, Tags });
  cleanup(() => sns.ok('DeleteTopic', { TopicArn }));
  return TopicArn;
}

test('queues, their settings, messages and tags', async () => {
  const dead = await makeQueue();
  const { QueueUrl, arn } = await makeQueue({ VisibilityTimeout: '0', DelaySeconds: '0' });
  expect((await sqs.ok('ListQueues', { MaxResults: 1000 })).QueueUrls).toContain(QueueUrl);
  const wrong = await sqs.refusal('CreateQueue', {
    QueueName: uniqueName(),
    Attributes: { FifoQueue: 'true' },
  });
  expect(wrong.message).toContain('must end with .fifo');
  const Policy = JSON.stringify({ Version: '2012-10-17', Statement: [] });
  await sqs.ok('SetQueueAttributes', {
    QueueUrl,
    Attributes: {
      VisibilityTimeout: '45',
      MessageRetentionPeriod: '60',
      MaximumMessageSize: '2048',
      SqsManagedSseEnabled: 'false',
      Policy,
      RedrivePolicy: JSON.stringify({ deadLetterTargetArn: dead.arn, maxReceiveCount: 3 }),
    },
  });
  const changed = await read(QueueUrl);
  expect(changed).toMatchObject({
    QueueArn: arn,
    VisibilityTimeout: '45',
    MessageRetentionPeriod: '60',
    MaximumMessageSize: '2048',
    SqsManagedSseEnabled: 'false',
  });
  expect(JSON.parse(changed.RedrivePolicy!)).toMatchObject({ deadLetterTargetArn: dead.arn });
  await sqs.ok('SetQueueAttributes', { QueueUrl, Attributes: { Policy: '', RedrivePolicy: '' } });
  const cleared = await read(QueueUrl);
  expect([cleared.Policy || undefined, cleared.RedrivePolicy || undefined]).toEqual([
    undefined,
    undefined,
  ]);

  await sqs.ok('TagQueue', { QueueUrl, Tags: { stage: 'test' } });
  await sqs.ok('UntagQueue', { QueueUrl, TagKeys: ['team'] });
  expect((await sqs.ok('ListQueueTags', { QueueUrl })).Tags).toEqual({ stage: 'test' });

  await sqs.ok('SendMessage', {
    QueueUrl,
    MessageBody: 'héllo <b>',
    DelaySeconds: 0,
    MessageAttributes: { store: { DataType: 'String', StringValue: 'north' } },
  });
  const [message] = await receive(QueueUrl);
  expect(message).toMatchObject({
    Body: 'héllo <b>',
    MessageAttributes: { store: { StringValue: 'north' } },
    Attributes: { ApproximateReceiveCount: '1' },
  });
  // Hidden while the visibility timeout lasts.
  expect(await receive(QueueUrl)).toEqual([]);
  await sqs.ok('DeleteMessage', { QueueUrl, ReceiptHandle: message!.ReceiptHandle });
  await sqs.ok('SendMessage', { QueueUrl, MessageBody: 'again' });
  await sqs.ok('PurgeQueue', { QueueUrl });
  expect((await read(QueueUrl)).ApproximateNumberOfMessages).toBe('0');
});

test('FIFO queues keep the order and drop repeated messages', async () => {
  const { QueueUrl } = await makeQueue({ FifoQueue: 'true' }, `${uniqueName()}.fifo`);
  for (const MessageBody of ['1', '2', '2']) {
    await sqs.ok('SendMessage', {
      QueueUrl,
      MessageBody,
      MessageGroupId: 'g',
      MessageDeduplicationId: MessageBody,
    });
  }
  expect((await receive(QueueUrl)).map(({ Body }) => Body)).toEqual(['1', '2']);
});

test('a queue URL cannot send requests to another host', async () => {
  let requests = 0;
  const other = createServer((_, response) => {
    requests++;
    response.end('{}');
  });
  await new Promise<void>((resolve) => other.listen(0, '127.0.0.1', resolve));
  const { port } = other.address() as AddressInfo;
  try {
    await sqs.refusal('SendMessage', {
      QueueUrl: `http://127.0.0.1:${port}/000000000000/${uniqueName()}`,
      MessageBody: 'x',
    });
  } finally {
    other.close();
  }
  expect(requests).toBe(0);
});

test('topics pass on messages that match the filter', async () => {
  const queue = await makeQueue();
  const dead = await makeQueue();
  const TopicArn = await makeTopic({ DisplayName: 'Shop' });
  expect((await sns.ok('GetTopicAttributes', { TopicArn })).Attributes!.DisplayName).toBe('Shop');
  await sns.ok('SetTopicAttributes', {
    TopicArn,
    AttributeName: 'DisplayName',
    AttributeValue: 'Store',
  });
  expect((await sns.ok('GetTopicAttributes', { TopicArn })).Attributes!.DisplayName).toBe('Store');
  const subscription = {
    TopicArn,
    Protocol: 'sqs',
    Endpoint: queue.arn,
    ReturnSubscriptionArn: true,
  } as const;
  const wrong = await sns.refusal('Subscribe', {
    ...subscription,
    Protocol: 'https',
    Attributes: {},
  });
  expect(wrong.message).toContain('https://');
  const { SubscriptionArn } = await sns.ok('Subscribe', {
    ...subscription,
    Attributes: { RawMessageDelivery: 'true', FilterPolicy: '{"store":["north"]}' },
  });
  for (const list of [
    await sns.ok('ListSubscriptions', {}),
    await sns.ok('ListSubscriptionsByTopic', { TopicArn }),
  ]) {
    expect(list.Subscriptions!.map((one) => one.SubscriptionArn)).toContain(SubscriptionArn);
  }
  for (const store of ['south', 'north']) {
    await sns.ok('Publish', {
      TopicArn,
      Message: `for ${store}`,
      MessageAttributes: { store: { DataType: 'String', StringValue: store } },
    });
  }
  expect((await receive(queue.QueueUrl)).map(({ Body }) => Body)).toEqual(['for north']);

  const set = (AttributeName: 'RawMessageDelivery' | 'FilterPolicy' | 'RedrivePolicy', v: string) =>
    sns.ok('SetSubscriptionAttributes', { SubscriptionArn, AttributeName, AttributeValue: v });
  await set('RawMessageDelivery', 'false');
  await set('FilterPolicy', '{}');
  await set('RedrivePolicy', JSON.stringify({ deadLetterTargetArn: dead.arn }));
  const { Attributes } = await sns.ok('GetSubscriptionAttributes', { SubscriptionArn });
  expect(Attributes!.RedrivePolicy).toContain(dead.arn);
  await sns.ok('Publish', { TopicArn, Message: 'all', Subject: 'News' });
  const [wrapped] = await receive(queue.QueueUrl);
  expect(JSON.parse(wrapped!.Body)).toMatchObject({ Message: 'all', Subject: 'News' });

  const ResourceArn = TopicArn;
  await sns.ok('TagResource', { ResourceArn, Tags: [{ Key: 'stage', Value: 'test' }] });
  await sns.ok('UntagResource', { ResourceArn, TagKeys: ['team'] });
  expect((await sns.ok('ListTagsForResource', { ResourceArn })).Tags).toEqual([
    { Key: 'stage', Value: 'test' },
  ]);
  await sns.ok('Unsubscribe', { SubscriptionArn });
  expect((await sns.ok('ListSubscriptionsByTopic', { TopicArn })).Subscriptions ?? []).toEqual([]);
});

test('an alarm tells its topic', { timeout: 120_000 }, async () => {
  const queue = await makeQueue();
  const TopicArn = await makeTopic();
  await sns.ok('Subscribe', {
    TopicArn,
    Protocol: 'sqs',
    Endpoint: queue.arn,
    ReturnSubscriptionArn: true,
    Attributes: {},
  });
  const Namespace = uniqueName();
  await cloudwatch.ok('PutMetricAlarm', {
    AlarmName: Namespace,
    AlarmActions: [TopicArn],
    Namespace,
    MetricName: 'Errors',
    Statistic: 'Sum',
    Period: 60,
    EvaluationPeriods: 1,
    DatapointsToAlarm: 1,
    Threshold: 0,
    ComparisonOperator: 'GreaterThanThreshold',
    TreatMissingData: 'missing',
  });
  cleanup(() => cloudwatch.ok('DeleteAlarms', { AlarmNames: [Namespace] }));
  const client = new CloudWatchClient(emulator);
  const MetricData = [{ MetricName: 'Errors', Value: 1 }];
  await expect
    .poll(
      async () => {
        await client.send(new PutMetricDataCommand({ Namespace, MetricData }));
        return (await receive(queue.QueueUrl)).map(({ Body }) => Body).join();
      },
      { timeout: 100_000, interval: 4000 },
    )
    .toContain(Namespace);
});
