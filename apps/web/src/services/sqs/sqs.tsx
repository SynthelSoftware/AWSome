import {
  lambdaInputs,
  sqsInputs,
  tagList,
  type LambdaOutputs,
  type SqsOutputs,
} from '@awsome/shared';
import Box from '@cloudscape-design/components/box';
import { useQuery } from '@tanstack/react-query';
import { serviceApi } from '../../aws.tsx';
import { tagsTab } from '../../Detail.tsx';
import { LinkButton } from '../../fields.tsx';
import { formatBytes, formatDate } from '../../format.ts';
import { pathOf, type Kind } from '../../kind.tsx';
import { Load } from '../../Load.tsx';
import { useRegion } from '../../preferences.ts';
import { ResourceTable } from '../../ResourceTable.tsx';
import { Settings } from '../../Settings.tsx';
import { State } from '../../State.tsx';
import { durationText } from './duration.ts';

export const sqs = serviceApi<SqsOutputs>()({
  service: 'sqs',
  inputs: sqsInputs,
  next: ['NextToken', 'NextToken'],
});
// Importing the Lambda pages instead would load all of them.
const lambda = serviceApi<LambdaOutputs>()({
  service: 'lambda',
  inputs: lambdaInputs,
  next: ['NextMarker', 'Marker'],
});

export interface Queue {
  name: string;
  url: string;
  attributes: Record<string, string>;
}
/** The list gives only addresses, so the attributes of each queue are read too. */
export function useQueues() {
  const [region] = useRegion();
  return useQuery({
    queryKey: [...sqs.key, region, 'queues'],
    queryFn: async ({ signal }): Promise<Queue[]> => {
      const input = { MaxResults: 1000 };
      const urls = await sqs.all('ListQueues', region!, input, (page) => page.QueueUrls, signal);
      return Promise.all(
        urls.map(async (url) => {
          const { Attributes = {} } = await sqs.call(
            'GetQueueAttributes',
            region!,
            { QueueUrl: url, AttributeNames: ['All'] },
            signal,
          );
          return { url, name: url.split('/').at(-1)!, attributes: Attributes };
        }),
      );
    },
    enabled: region !== undefined,
  });
}
export const isFifo = ({ attributes }: Queue) => attributes.FifoQueue === 'true';
const count = (queue: Queue, suffix = '') =>
  Number(queue.attributes[`ApproximateNumberOfMessages${suffix}`] ?? 0);
/** The dead-letter queue of a queue. */
export function redriveOf({ attributes }: Queue) {
  if (!attributes.RedrivePolicy) return undefined;
  const { deadLetterTargetArn, maxReceiveCount } = JSON.parse(attributes.RedrivePolicy) as {
    deadLetterTargetArn: string;
    maxReceiveCount: number | string;
  };
  return { arn: deadLetterTargetArn, maxReceives: String(maxReceiveCount) };
}
const encryption = ({ attributes }: Queue) =>
  attributes.KmsMasterKeyId
    ? 'AWS Key Management Service key (SSE-KMS)'
    : attributes.SqsManagedSseEnabled === 'true'
      ? 'Amazon SQS key (SSE-SQS)'
      : 'Off';
const time = (seconds: string | undefined) => durationText(Number(seconds ?? 0));

export const queues: Kind<Queue> = {
  path: '/sqs/queues',
  title: 'Queues',
  description: 'A queue keeps messages until something receives and deletes them.',
  singular: 'queue',
  plural: 'queues',
  useRunner: sqs.useRunner,
  useList: useQueues,
  keyOf: ({ name }) => name,
  arn: ({ attributes }) => attributes.QueueArn,
  create: { href: '/sqs/create-queue' },
  buttons: (one) =>
    one && (
      <LinkButton href={`${pathOf(queues, one)}/messages`}>Send and receive messages</LinkButton>
    ),
  pages: [
    ['Edit', 'edit'],
    ['Manage tags', 'tags'],
  ],
  actions: (one) => [
    {
      text: 'Purge',
      disabled: !one,
      dialog: (onClose) => (
        <sqs.Confirm
          onClose={onClose}
          button="Purge"
          title="Purge queue?"
          commands={[sqs.command('PurgeQueue', { QueueUrl: one!.url })]}
          success={`Successfully purged queue ${one!.name}.`}
        >
          All messages in <b>{one!.name}</b> are deleted. This cannot be undone.
        </sqs.Confirm>
      ),
    },
  ],
  remove: ({ name, url }) => [
    {
      ...sqs.command('DeleteQueue', { QueueUrl: url }),
      text: `Delete queue ${name} with all its messages`,
    },
  ],
  columns: [
    { id: 'type', header: 'Type', cell: (item) => (isFifo(item) ? 'FIFO' : 'Standard') },
    {
      id: 'created',
      header: 'Created',
      cell: ({ attributes }) => formatDate(Number(attributes.CreatedTimestamp) * 1000),
    },
    { id: 'available', header: 'Messages available', cell: (item) => count(item) },
    { id: 'flight', header: 'Messages in flight', cell: (item) => count(item, 'NotVisible') },
    { id: 'encryption', header: 'Encryption', cell: encryption },
    {
      id: 'deduplication',
      header: 'Content-based deduplication',
      cell: (item) =>
        isFifo(item) ? (item.attributes.ContentBasedDeduplication === 'true' ? 'On' : 'Off') : '-',
    },
  ],
  summary: (item) => [
    { label: 'Type', value: isFifo(item) ? 'FIFO' : 'Standard' },
    { label: 'URL', value: item.url },
    { label: 'Encryption', value: encryption(item) },
    { label: 'Messages available', value: count(item) },
    { label: 'Messages in flight', value: count(item, 'NotVisible') },
    { label: 'Messages delayed', value: count(item, 'Delayed') },
    { label: 'Default visibility timeout', value: time(item.attributes.VisibilityTimeout) },
    { label: 'Message retention period', value: time(item.attributes.MessageRetentionPeriod) },
    { label: 'Delivery delay', value: time(item.attributes.DelaySeconds) },
    {
      label: 'Maximum message size',
      value: formatBytes(Number(item.attributes.MaximumMessageSize)),
    },
    {
      label: 'Receive message wait time',
      value: time(item.attributes.ReceiveMessageWaitTimeSeconds),
    },
    {
      label: 'Last updated',
      value: formatDate(Number(item.attributes.LastModifiedTimestamp) * 1000),
    },
  ],
  tabs: (item) => {
    const path = pathOf(queues, item);
    const redrive = redriveOf(item);
    const { Policy } = item.attributes;
    return [
      {
        id: 'dead-letter',
        label: 'Dead-letter queue',
        content: (
          <Settings
            title="Dead-letter queue"
            edit={`${path}/edit`}
            items={[
              { label: 'Queue', value: redrive?.arn ?? 'None' },
              { label: 'Maximum receives', value: redrive?.maxReceives ?? '-' },
            ]}
          />
        ),
      },
      {
        id: 'triggers',
        label: 'Lambda triggers',
        content: <Triggers arn={item.attributes.QueueArn ?? ''} />,
      },
      {
        id: 'policy',
        label: 'Access policy',
        content: (
          <Settings title="Access policy" edit={`${path}/edit`} items={[]}>
            {Policy ? (
              <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', margin: 0 }}>
                {JSON.stringify(JSON.parse(Policy), null, 2)}
              </pre>
            ) : (
              <Box color="text-body-secondary">
                Only the account that owns the queue has access.
              </Box>
            )}
          </Settings>
        ),
      },
      { id: 'tags', label: 'Tags', content: <Tags url={item.url} path={path} /> },
    ];
  },
};

export const useQueueTags = (QueueUrl: string) => sqs.useCall('ListQueueTags', { QueueUrl });
const Tags = ({ url, path }: { url: string; path: string }) => (
  <Load query={useQueueTags(url)} what="tags">
    {({ Tags: tags }) => tagsTab(tagList(tags), path).content}
  </Load>
);

function Triggers({ arn }: { arn: string }) {
  const query = lambda.useAll(
    'ListEventSourceMappings',
    { EventSourceArn: arn },
    (page) => page.EventSourceMappings,
  );
  const nameOf = (functionArn = '') => functionArn.split(':').at(-1)!;
  return (
    <ResourceTable
      id="sqs.triggers"
      title="Lambda triggers"
      description="Functions that receive the messages of this queue. Add them on the page of the function."
      singular="trigger"
      plural="triggers"
      query={query}
      keyOf={({ UUID }) => UUID}
      nameOf={({ FunctionArn }) => nameOf(FunctionArn)}
      columns={[
        { id: 'function', header: 'Function', cell: ({ FunctionArn }) => nameOf(FunctionArn) },
        { id: 'state', header: 'State', cell: ({ State: state }) => <State>{state ?? '-'}</State> },
      ]}
    />
  );
}
