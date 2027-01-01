import {
  protocols,
  snsInputs,
  type Protocol,
  type SnsOutputs,
  type Subscription,
} from '@awsome/shared';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { serviceApi } from '../../aws.tsx';
import { EditButton, tagsTab } from '../../Detail.tsx';
import { LinkButton } from '../../fields.tsx';
import { pathOf, type Kind } from '../../kind.tsx';
import { Load } from '../../Load.tsx';
import { PageLink } from '../../PageLink.tsx';
import { useRegion } from '../../preferences.ts';
import { ResourceTable } from '../../ResourceTable.tsx';
import { Settings } from '../../Settings.tsx';
import { State } from '../../State.tsx';

export const sns = serviceApi<SnsOutputs>()({
  service: 'sns',
  inputs: snsInputs,
  next: ['NextToken', 'NextToken'],
});

export interface Topic {
  arn: string;
  name: string;
  /** Only read for the page of one topic. */
  attributes?: Record<string, string>;
}
export const nameOfArn = (arn: string) => arn.split(':').at(-1)!;
export const isFifo = ({ name }: Topic) => name.endsWith('.fifo');
export const useTopics = () =>
  sns.useAll('ListTopics', {}, (page) =>
    page.Topics?.map(({ TopicArn: arn }): Topic => ({ arn, name: nameOfArn(arn) })),
  );
function useTopic(name: string): UseQueryResult<Topic | null> {
  const [region] = useRegion();
  return useQuery({
    queryKey: [...sns.key, region, 'topic', name],
    queryFn: async ({ signal }) => {
      const topics = await sns.all('ListTopics', region!, {}, (page) => page.Topics, signal);
      const arn = topics.find(({ TopicArn }) => nameOfArn(TopicArn) === name)?.TopicArn;
      if (!arn) return null;
      const input = { TopicArn: arn };
      const { Attributes = {} } = await sns.call('GetTopicAttributes', region!, input, signal);
      return { arn, name, attributes: Attributes };
    },
    enabled: region !== undefined,
  });
}

export const topics: Kind<Topic> = {
  path: '/sns/topics',
  title: 'Topics',
  description: 'A topic passes each message on to everyone who subscribed to it.',
  singular: 'topic',
  plural: 'topics',
  useRunner: sns.useRunner,
  useList: useTopics,
  useOne: useTopic,
  keyOf: ({ name }) => name,
  arn: ({ arn }) => arn,
  create: { href: '/sns/create-topic' },
  buttons: (one) =>
    one && <LinkButton href={`${pathOf(topics, one)}/publish`}>Publish message</LinkButton>,
  pages: [
    ['Edit', 'edit'],
    ['Manage tags', 'tags'],
  ],
  remove: ({ name, arn }) => [
    {
      ...sns.command('DeleteTopic', { TopicArn: arn }),
      text: `Delete topic ${name} and its subscriptions`,
    },
  ],
  columns: [
    { id: 'type', header: 'Type', cell: (item) => (isFifo(item) ? 'FIFO' : 'Standard') },
    { id: 'arn', header: 'ARN', cell: ({ arn }) => arn },
  ],
  summary: (item) => [
    { label: 'Name', value: item.name },
    { label: 'Display name', value: item.attributes?.DisplayName || '-' },
    { label: 'Type', value: isFifo(item) ? 'FIFO' : 'Standard' },
    { label: 'Topic owner', value: item.attributes?.Owner ?? '-' },
    ...(isFifo(item)
      ? [
          {
            label: 'Content-based message deduplication',
            value: item.attributes?.ContentBasedDeduplication === 'true' ? 'On' : 'Off',
          },
        ]
      : []),
  ],
  tabs: (item) => {
    const path = pathOf(topics, item);
    const { Policy } = item.attributes ?? {};
    return [
      { id: 'subscriptions', label: 'Subscriptions', content: <TopicSubscriptions topic={item} /> },
      {
        id: 'policy',
        label: 'Access policy',
        content: (
          <Settings title="Access policy" edit={`${path}/edit`} items={[]}>
            <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', margin: 0 }}>
              {Policy ? JSON.stringify(JSON.parse(Policy), null, 2) : '-'}
            </pre>
          </Settings>
        ),
      },
      { id: 'tags', label: 'Tags', content: <Tags arn={item.arn} path={path} /> },
    ];
  },
};
export const useTopicTags = (ResourceArn: string) =>
  sns.useCall('ListTagsForResource', { ResourceArn });
const Tags = ({ arn, path }: { arn: string; path: string }) => (
  <Load query={useTopicTags(arn)} what="tags">
    {({ Tags: tags = [] }) => tagsTab(tags, path).content}
  </Load>
);

/** AWS gives no ARN until the receiver confirms. */
const isConfirmed = ({ SubscriptionArn }: Subscription) => SubscriptionArn.startsWith('arn:');
/** "arn:aws:sns:us-east-1:000000000000:orders:7aa0…" ends with the ID. */
const subscriptionKey = (item: Subscription) =>
  isConfirmed(item)
    ? item.SubscriptionArn.split(':').slice(-2).join(':')
    : `pending:${nameOfArn(item.TopicArn)}:${item.Protocol}:${item.Endpoint}`;
const protocolName = (protocol: Protocol) => protocols[protocol]?.[0] ?? protocol;
const status = (item: Subscription) => (
  <State as={isConfirmed(item) ? 'available' : 'pending'}>
    {isConfirmed(item) ? 'Confirmed' : 'Pending confirmation'}
  </State>
);

function TopicSubscriptions({ topic }: { topic: Topic }) {
  const query = sns.useAll(
    'ListSubscriptionsByTopic',
    { TopicArn: topic.arn },
    (page) => page.Subscriptions,
  );
  return (
    <ResourceTable
      id="sns.topic.subscriptions"
      title="Subscriptions"
      singular="subscription"
      plural="subscriptions"
      query={query}
      keyOf={subscriptionKey}
      nameOf={({ Endpoint }) => Endpoint}
      actions={() => (
        <EditButton href={`/sns/create-subscription?topic=${encodeURIComponent(topic.name)}`}>
          Create subscription
        </EditButton>
      )}
      columns={[
        {
          id: 'endpoint',
          header: 'Endpoint',
          cell: (item) => <PageLink href={pathOf(subscriptions, item)}>{item.Endpoint}</PageLink>,
        },
        { id: 'status', header: 'Status', cell: status },
        { id: 'protocol', header: 'Protocol', cell: ({ Protocol: name }) => protocolName(name) },
      ]}
    />
  );
}

export const subscriptions: Kind<Subscription> = {
  path: '/sns/subscriptions',
  title: 'Subscriptions',
  description: 'A subscription sends the messages of one topic to one endpoint.',
  singular: 'subscription',
  plural: 'subscriptions',
  useRunner: sns.useRunner,
  useList: () => sns.useAll('ListSubscriptions', {}, (page) => page.Subscriptions),
  keyOf: subscriptionKey,
  nameOf: ({ Endpoint }) => Endpoint,
  arn: (item) => (isConfirmed(item) ? item.SubscriptionArn : undefined),
  create: { href: '/sns/create-subscription' },
  pages: [['Edit', 'edit']],
  whyNotDelete: (item) =>
    isConfirmed(item) ? undefined : 'A subscription can be deleted once it is confirmed.',
  remove: ({ SubscriptionArn, Endpoint, TopicArn }) => [
    {
      ...sns.command('Unsubscribe', { SubscriptionArn }),
      text: `Delete the subscription of ${Endpoint} to ${nameOfArn(TopicArn)}`,
    },
  ],
  columns: [
    { id: 'status', header: 'Status', cell: status },
    { id: 'protocol', header: 'Protocol', cell: ({ Protocol: name }) => protocolName(name) },
    {
      id: 'topic',
      header: 'Topic',
      cell: ({ TopicArn }) => (
        <PageLink href={`/sns/topics/${nameOfArn(TopicArn)}`}>{nameOfArn(TopicArn)}</PageLink>
      ),
    },
  ],
  summary: (item) => [
    { label: 'Endpoint', value: item.Endpoint },
    { label: 'Protocol', value: protocolName(item.Protocol) },
    { label: 'Status', value: status(item) },
    {
      label: 'Topic',
      value: (
        <PageLink href={`/sns/topics/${nameOfArn(item.TopicArn)}`}>
          {nameOfArn(item.TopicArn)}
        </PageLink>
      ),
    },
  ],
  tabs: (item) => [
    {
      id: 'settings',
      label: 'Settings',
      content: isConfirmed(item) ? <SubscriptionSettings item={item} /> : 'Not confirmed yet.',
    },
  ],
};
export const useSubscription = (SubscriptionArn: string) =>
  sns.useCall('GetSubscriptionAttributes', { SubscriptionArn });
/** Redrive policies are stored as text. */
export const deadLetterOf = (policy: string | undefined) =>
  policy ? (JSON.parse(policy) as { deadLetterTargetArn?: string }).deadLetterTargetArn : undefined;
const SubscriptionSettings = ({ item }: { item: Subscription }) => (
  <Load query={useSubscription(item.SubscriptionArn)} what="settings">
    {({ Attributes = {} }) => (
      <Settings
        title="Settings"
        edit={`${pathOf(subscriptions, item)}/edit`}
        items={[
          {
            label: 'Raw message delivery',
            value: Attributes.RawMessageDelivery === 'true' ? 'On' : 'Off',
          },
          { label: 'Dead-letter queue', value: deadLetterOf(Attributes.RedrivePolicy) ?? '-' },
          {
            label: 'Filter policy scope',
            value: !Attributes.FilterPolicy
              ? '-'
              : Attributes.FilterPolicyScope === 'MessageBody'
                ? 'Message body'
                : 'Message attributes',
          },
          { label: 'Filter policy', value: <code>{Attributes.FilterPolicy || '-'}</code> },
        ]}
      />
    )}
  </Load>
);
