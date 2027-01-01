import {
  protocols,
  type Protocol,
  type SnsInput,
  type SnsOutputs,
  type Subscription,
} from '@awsome/shared';
import FormField from '@cloudscape-design/components/form-field';
import RadioGroup from '@cloudscape-design/components/radio-group';
import Textarea from '@cloudscape-design/components/textarea';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { JsonEditor } from '../../CodeEditor.tsx';
import { Check, SelectField, Stack, TextField, useTags } from '../../fields.tsx';
import { KindEdit, TagsForm } from '../../kind.tsx';
import { Load } from '../../Load.tsx';
import { useMessageAttributes } from '../../MessageAttributes.tsx';
import { useFunctions, useQueueOptions } from '../targets.ts';
import {
  deadLetterOf,
  isFifo,
  nameOfArn,
  sns,
  subscriptions,
  topics,
  useSubscription,
  useTopics,
  useTopicTags,
  type Topic,
} from './sns.tsx';

const { command, Form } = sns;
const nothing = 'Nothing has changed.';
const pretty = (json: string | undefined) =>
  json ? JSON.stringify(JSON.parse(json), null, 2) : '';

export function CreateTopic() {
  const [fifo, setFifo] = useState(false);
  const [name, setName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [byContent, setByContent] = useState(false);
  const { tags, field: tagsField } = useTags();
  return (
    <Form
      title="Create topic"
      submitText="Create topic"
      commands={[
        command('CreateTopic', {
          Name: name,
          Attributes: {
            ...(displayName && { DisplayName: displayName }),
            ...(fifo && {
              FifoTopic: 'true' as const,
              ContentBasedDeduplication: byContent ? ('true' as const) : ('false' as const),
            }),
          },
          ...(tags.length && { Tags: tags }),
        }),
      ]}
      success={`Successfully created topic ${name}.`}
      returnTo="/sns/topics"
      resultPath={() => `/sns/topics/${name}`}
    >
      {(error, field) => (
        <Stack>
          <FormField label="Type" description="It cannot be changed later.">
            <RadioGroup
              value={fifo ? 'fifo' : 'standard'}
              onChange={({ detail }) => {
                const isNowFifo = detail.value === 'fifo';
                setFifo(isNowFifo);
                setName(name.replace(/\.fifo$/, '') + (isNowFifo ? '.fifo' : ''));
              }}
              items={[
                {
                  value: 'fifo',
                  label: 'FIFO (first-in, first-out)',
                  description: 'Keeps the order. Only SQS queues can subscribe.',
                },
                {
                  value: 'standard',
                  label: 'Standard',
                  description: 'Delivers at least once, in about the order of publishing.',
                },
              ]}
            />
          </FormField>
          <TextField
            title="Name"
            value={name}
            onChange={setName}
            constraint="Up to 256 letters, numbers, hyphens and underscores. FIFO names end with .fifo."
            error={field === 'Name' ? error : undefined}
          />
          <TextField
            title="Display name - optional"
            value={displayName}
            onChange={setDisplayName}
            constraint="The sender that text messages show. Up to 100 characters."
            error={field === 'Attributes' ? error : undefined}
          />
          {fifo && (
            <Check checked={byContent} onChange={setByContent}>
              Content-based message deduplication
            </Check>
          )}
          {tagsField(field === 'Tags' ? error : undefined)}
        </Stack>
      )}
    </Form>
  );
}

interface TopicProps {
  topic: Topic;
  returnTo: string;
}
export const EditTopic = () => (
  <KindEdit kind={topics}>
    {(topic, returnTo) => <TopicForm topic={topic} returnTo={returnTo} />}
  </KindEdit>
);
function TopicForm({ topic, returnTo }: TopicProps) {
  const before = {
    DisplayName: topic.attributes?.DisplayName ?? '',
    Policy: pretty(topic.attributes?.Policy),
    ContentBasedDeduplication: topic.attributes?.ContentBasedDeduplication ?? 'false',
  };
  const [now, setNow] = useState(before);
  const changed = (Object.keys(before) as (keyof typeof before)[]).filter(
    (name) => now[name] !== before[name],
  );
  return (
    <Form
      title="Edit topic"
      description={topic.name}
      commands={
        now.DisplayName.length > 100
          ? 'The display name must be at most 100 characters.'
          : changed.length
            ? changed.map((AttributeName) =>
                command('SetTopicAttributes', {
                  TopicArn: topic.arn,
                  AttributeName,
                  AttributeValue: now[AttributeName],
                }),
              )
            : nothing
      }
      success="Successfully edited the topic."
      returnTo={returnTo}
    >
      {(error) => (
        <Stack>
          <TextField
            title="Display name - optional"
            value={now.DisplayName}
            onChange={(DisplayName) => setNow({ ...now, DisplayName })}
            error={error?.includes('policy') ? undefined : error}
          />
          {isFifo(topic) && (
            <Check
              checked={now.ContentBasedDeduplication === 'true'}
              onChange={(on) => setNow({ ...now, ContentBasedDeduplication: String(on) })}
            >
              Content-based message deduplication
            </Check>
          )}
          <FormField
            label="Access policy"
            errorText={error?.includes('policy') ? error : undefined}
            stretch
          >
            <JsonEditor
              initialValue={now.Policy}
              onChange={(Policy) => setNow((old) => ({ ...old, Policy }))}
              ariaLabel="Access policy"
            />
          </FormField>
        </Stack>
      )}
    </Form>
  );
}

export const TopicTags = () => (
  <KindEdit kind={topics}>
    {(topic, returnTo) => <TopicTagsForm topic={topic} returnTo={returnTo} />}
  </KindEdit>
);
function TopicTagsForm({ topic, returnTo }: TopicProps) {
  const runner = sns.useRunner();
  const ResourceArn = topic.arn;
  return (
    <Load query={useTopicTags(ResourceArn)} what="tags" fresh>
      {({ Tags = [] }) => (
        <TagsForm
          runner={runner}
          name={topic.name}
          tags={Tags}
          returnTo={returnTo}
          save={(changed, TagKeys) => [
            ...(TagKeys.length ? [command('UntagResource', { ResourceArn, TagKeys })] : []),
            ...(changed.length ? [command('TagResource', { ResourceArn, Tags: changed })] : []),
          ]}
        />
      )}
    </Load>
  );
}

export const Publish = () => (
  <KindEdit kind={topics}>
    {(topic, returnTo) => <PublishForm topic={topic} returnTo={returnTo} />}
  </KindEdit>
);
function PublishForm({ topic, returnTo }: TopicProps) {
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [group, setGroup] = useState('');
  const [deduplication, setDeduplication] = useState('');
  const { attributes, repeated, field: attributesField } = useMessageAttributes();
  const fifo = isFifo(topic);
  const needsId = fifo && topic.attributes?.ContentBasedDeduplication !== 'true' && !deduplication;
  return (
    <Form
      title="Publish message"
      description={`To topic ${topic.name}`}
      submitText="Publish message"
      commands={
        repeated
          ? 'Attribute names must be unique.'
          : needsId && group && message
            ? 'Enter a deduplication ID, because content-based deduplication is off.'
            : [
                command('Publish', {
                  TopicArn: topic.arn,
                  ...(subject && { Subject: subject }),
                  Message: message,
                  ...(Object.keys(attributes).length && { MessageAttributes: attributes }),
                  ...(fifo && { MessageGroupId: group }),
                  ...(fifo && deduplication && { MessageDeduplicationId: deduplication }),
                }),
              ]
      }
      success={`Successfully published a message to topic ${topic.name}.`}
      returnTo={returnTo}
    >
      {(error, field) => (
        <Stack>
          <TextField
            title="Subject - optional"
            value={subject}
            onChange={setSubject}
            constraint="Up to 100 characters. Emails show it."
            error={field === 'Subject' ? error : undefined}
          />
          {fifo && (
            <>
              <TextField
                title="Message group ID"
                value={group}
                onChange={setGroup}
                error={field === 'MessageGroupId' ? error : undefined}
              />
              <TextField
                title="Message deduplication ID"
                value={deduplication}
                onChange={setDeduplication}
                error={error?.includes('deduplication') ? error : undefined}
              />
            </>
          )}
          <FormField
            label="Message body to send to the endpoint"
            errorText={field === 'Message' ? error : undefined}
            stretch
          >
            <Textarea
              value={message}
              rows={8}
              spellcheck={false}
              onChange={({ detail }) => setMessage(detail.value)}
            />
          </FormField>
          {attributesField(field === 'MessageAttributes' || repeated ? error : undefined)}
        </Stack>
      )}
    </Form>
  );
}

interface FilterProps {
  value: { policy: string; scope: 'MessageAttributes' | 'MessageBody' };
  onChange: (change: Partial<FilterProps['value']>) => void;
  error: string | undefined;
}
const FilterFields = ({ value, onChange, error }: FilterProps) => (
  <>
    <FormField
      label="Subscription filter policy - optional"
      description='Only messages that match are delivered, such as {"store": ["north"]}.'
      errorText={error}
      stretch
    >
      <JsonEditor
        initialValue={value.policy}
        onChange={(policy) => onChange({ policy })}
        ariaLabel="Subscription filter policy"
      />
    </FormField>
    <FormField label="Filter policy scope">
      <RadioGroup
        value={value.scope}
        onChange={({ detail }) =>
          onChange({ scope: detail.value as 'MessageAttributes' | 'MessageBody' })
        }
        items={[
          { value: 'MessageAttributes', label: 'Message attributes' },
          { value: 'MessageBody', label: 'Message body' },
        ]}
      />
    </FormField>
  </>
);
const rawProtocols: Protocol[] = ['sqs', 'http', 'https', 'firehose'];

export function CreateSubscription() {
  const wanted = useSearchParams()[0].get('topic');
  const all = useTopics();
  const [chosen, setTopic] = useState<string>();
  const topicArn = chosen ?? all.data?.find(({ name }) => name === wanted)?.arn ?? '';
  const [protocol, setProtocol] = useState<Protocol | ''>('');
  const [endpoint, setEndpoint] = useState('');
  const [raw, setRaw] = useState(false);
  const [filter, setFilter] = useState<FilterProps['value']>({
    policy: '',
    scope: 'MessageAttributes',
  });
  const queues = useQueueOptions(protocol === 'sqs');
  const functions = useFunctions(protocol === 'lambda');
  const source = { sqs: queues, lambda: functions }[protocol as string];
  const fifo = topicArn.endsWith('.fifo');
  return (
    <Form
      title="Create subscription"
      submitText="Create subscription"
      commands={
        protocol
          ? [
              command('Subscribe', {
                TopicArn: topicArn,
                Protocol: protocol,
                Endpoint: endpoint,
                ReturnSubscriptionArn: true,
                Attributes: {
                  ...(raw &&
                    rawProtocols.includes(protocol) && { RawMessageDelivery: 'true' as const }),
                  ...(filter.policy.trim() && {
                    FilterPolicy: filter.policy.trim(),
                    FilterPolicyScope: filter.scope,
                  }),
                },
              }),
            ]
          : 'Choose a protocol.'
      }
      success="Successfully created the subscription."
      returnTo="/sns/subscriptions"
      resultPath={(result) => {
        const { SubscriptionArn } = result as SnsOutputs['Subscribe'];
        const key = SubscriptionArn.split(':').slice(-2).join(':');
        return `/sns/subscriptions/${encodeURIComponent(key)}`;
      }}
    >
      {(error, field) => (
        <Stack>
          <SelectField
            title="Topic"
            query={all}
            options={(all.data ?? []).map(({ arn, name }) => ({ value: arn, label: name }))}
            value={topicArn}
            onChange={setTopic}
            empty="No topics"
            error={field === 'TopicArn' ? error : undefined}
          />
          <SelectField
            title="Protocol"
            options={(Object.keys(protocols) as Protocol[])
              .filter((value) => !fifo || value === 'sqs')
              .map((value) => ({ value, label: protocols[value][0] }))}
            value={protocol}
            onChange={(value) => {
              setProtocol(value);
              setEndpoint('');
            }}
            placeholder="Choose a protocol"
            error={protocol ? undefined : error}
          />
          {source ? (
            <SelectField
              title="Endpoint"
              query={source}
              options={source.options}
              value={endpoint}
              onChange={setEndpoint}
              error={field === 'Endpoint' ? error : undefined}
            />
          ) : (
            protocol && (
              <TextField
                title="Endpoint"
                value={endpoint}
                onChange={setEndpoint}
                placeholder={protocols[protocol][1]}
                error={field === 'Endpoint' ? error : undefined}
              />
            )
          )}
          {protocol && rawProtocols.includes(protocol) && (
            <Check
              checked={raw}
              onChange={setRaw}
              description="Delivers the message alone, without the JSON that SNS puts around it."
            >
              Enable raw message delivery
            </Check>
          )}
          <FilterFields
            value={filter}
            onChange={(change) => setFilter((old) => ({ ...old, ...change }))}
            error={field === 'Attributes' ? error : undefined}
          />
        </Stack>
      )}
    </Form>
  );
}

export const EditSubscription = () => (
  <KindEdit kind={subscriptions}>
    {(item, returnTo) =>
      item.SubscriptionArn.startsWith('arn:') ? (
        <SubscriptionLoader item={item} returnTo={returnTo} />
      ) : (
        'This subscription is not confirmed yet.'
      )
    }
  </KindEdit>
);
interface SubscriptionProps {
  item: Subscription;
  returnTo: string;
}
const SubscriptionLoader = ({ item, returnTo }: SubscriptionProps) => (
  <Load query={useSubscription(item.SubscriptionArn)} what="subscription" fresh>
    {({ Attributes = {} }) => (
      <SubscriptionForm item={item} returnTo={returnTo} attributes={Attributes} />
    )}
  </Load>
);
function isObject(text: string) {
  try {
    return typeof JSON.parse(text) === 'object';
  } catch {
    return false;
  }
}
type Change = Omit<SnsInput<'SetSubscriptionAttributes'>, 'SubscriptionArn'>;
function SubscriptionForm({
  item,
  returnTo,
  attributes,
}: SubscriptionProps & { attributes: Record<string, string> }) {
  const before = {
    raw: attributes.RawMessageDelivery === 'true',
    policy: pretty(attributes.FilterPolicy),
    scope:
      attributes.FilterPolicyScope === 'MessageBody'
        ? ('MessageBody' as const)
        : ('MessageAttributes' as const),
    deadLetter: deadLetterOf(attributes.RedrivePolicy) ?? '',
  };
  const [raw, setRaw] = useState(before.raw);
  const [filter, setFilter] = useState<FilterProps['value']>(before);
  const [deadLetter, setDeadLetter] = useState(before.deadLetter);
  const queues = useQueueOptions(true);
  const policy = filter.policy.trim();
  const isJson = policy === '' || isObject(policy);
  const changes: Change[] = [
    ...(raw !== before.raw
      ? [{ AttributeName: 'RawMessageDelivery' as const, AttributeValue: String(raw) }]
      : []),
    // The scope comes first, because the policy is checked against it.
    ...(policy && filter.scope !== before.scope
      ? [{ AttributeName: 'FilterPolicyScope' as const, AttributeValue: filter.scope }]
      : []),
    ...(policy !== before.policy
      ? [{ AttributeName: 'FilterPolicy' as const, AttributeValue: policy || '{}' }]
      : []),
    ...(deadLetter !== before.deadLetter
      ? [
          {
            AttributeName: 'RedrivePolicy' as const,
            AttributeValue: deadLetter ? JSON.stringify({ deadLetterTargetArn: deadLetter }) : '',
          },
        ]
      : []),
  ];
  return (
    <Form
      title="Edit subscription"
      description={`${item.Endpoint}, subscribed to ${nameOfArn(item.TopicArn)}`}
      commands={
        !isJson
          ? 'The filter policy must be a JSON object.'
          : changes.length
            ? changes.map((change) =>
                command('SetSubscriptionAttributes', {
                  SubscriptionArn: item.SubscriptionArn,
                  ...change,
                }),
              )
            : nothing
      }
      success="Successfully edited the subscription."
      returnTo={returnTo}
    >
      {(error) => (
        <Stack>
          {rawProtocols.includes(item.Protocol) && (
            <Check checked={raw} onChange={setRaw}>
              Enable raw message delivery
            </Check>
          )}
          <FilterFields
            value={filter}
            onChange={(change) => setFilter((old) => ({ ...old, ...change }))}
            error={error}
          />
          <SelectField
            title="Dead-letter queue - optional"
            description="Gets messages that could not be delivered."
            query={queues}
            options={[{ value: 'none', label: 'None' }, ...queues.options]}
            value={deadLetter || 'none'}
            onChange={(value: string) => setDeadLetter(value === 'none' ? '' : value)}
          />
        </Stack>
      )}
    </Form>
  );
}
