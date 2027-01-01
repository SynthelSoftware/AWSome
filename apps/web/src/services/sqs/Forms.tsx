import { tagList, tagRecord, type QueueAttributes } from '@awsome/shared';
import FormField from '@cloudscape-design/components/form-field';
import Header from '@cloudscape-design/components/header';
import Input from '@cloudscape-design/components/input';
import RadioGroup from '@cloudscape-design/components/radio-group';
import Select from '@cloudscape-design/components/select';
import { useState } from 'react';
import { JsonEditor } from '../../CodeEditor.tsx';
import { Check, SelectField, Stack, TextField, toNumber, useTags } from '../../fields.tsx';
import { KindEdit, TagsForm } from '../../kind.tsx';
import { Load } from '../../Load.tsx';
import { toDuration, toSeconds, unitSeconds, type Duration, type Unit } from './duration.ts';
import { isFifo, queues, redriveOf, sqs, useQueues, useQueueTags, type Queue } from './sqs.tsx';

const { command, Form } = sqs;
/** What AWS gives a new queue. */
const defaults = {
  VisibilityTimeout: '30',
  MessageRetentionPeriod: '345600',
  DelaySeconds: '0',
  MaximumMessageSize: '1048576',
  ReceiveMessageWaitTimeSeconds: '0',
  SqsManagedSseEnabled: 'true',
  ContentBasedDeduplication: 'false',
};
const pretty = (json: string | undefined) =>
  json ? JSON.stringify(JSON.parse(json), null, 2) : '';

interface DurationProps {
  title: string;
  constraint: string;
  value: Duration;
  onChange: (value: Duration) => void;
  error: string | undefined;
}
const DurationField = ({ title, constraint, value, onChange, error }: DurationProps) => (
  <FormField
    label={title}
    constraintText={constraint}
    errorText={error}
    secondaryControl={
      <Select
        options={Object.keys(unitSeconds).map((unit) => ({ value: unit }))}
        selectedOption={{ value: value.unit }}
        ariaLabel={`Unit of the ${title.toLowerCase()}`}
        onChange={({ detail }) => onChange({ ...value, unit: detail.selectedOption.value as Unit })}
      />
    }
  >
    <Input
      type="number"
      value={value.amount}
      onChange={({ detail }) => onChange({ ...value, amount: detail.value })}
    />
  </FormField>
);

export const CreateQueue = () => <QueueForm />;
export const EditQueue = () => (
  <KindEdit kind={queues}>
    {(queue, returnTo) => <QueueForm queue={queue} returnTo={returnTo} />}
  </KindEdit>
);
function QueueForm({ queue, returnTo = '/sqs/queues' }: { queue?: Queue; returnTo?: string }) {
  const before = { ...defaults, ...queue?.attributes };
  const oldRedrive = queue && redriveOf(queue);
  const [fifo, setFifo] = useState(queue ? isFifo(queue) : false);
  const [name, setName] = useState('');
  const [visibility, setVisibility] = useState(toDuration(Number(before.VisibilityTimeout)));
  const [retention, setRetention] = useState(toDuration(Number(before.MessageRetentionPeriod)));
  const [delay, setDelay] = useState(toDuration(Number(before.DelaySeconds)));
  const [size, setSize] = useState(String(Number(before.MaximumMessageSize) / 1024));
  const [wait, setWait] = useState(before.ReceiveMessageWaitTimeSeconds);
  const [encrypted, setEncrypted] = useState(before.SqsManagedSseEnabled === 'true');
  const [byContent, setByContent] = useState(before.ContentBasedDeduplication === 'true');
  const [policy, setPolicy] = useState(() => pretty(queue?.attributes.Policy));
  const [hasDeadLetters, setDeadLetters] = useState(oldRedrive !== undefined);
  const [deadLetterArn, setDeadLetterArn] = useState(oldRedrive?.arn ?? '');
  const [receives, setReceives] = useState(oldRedrive?.maxReceives ?? '10');
  const { tags, field: tagsField } = useTags();
  const all = useQueues();
  const others = (all.data ?? [])
    // AWS wants a dead-letter queue of the same type.
    .filter((other) => other.name !== queue?.name && isFifo(other) === fifo)
    .map((other) => ({ value: other.attributes.QueueArn!, label: other.name }));
  const maximum = toNumber(receives);
  const problem = !hasDeadLetters
    ? undefined
    : !deadLetterArn
      ? 'Choose a dead-letter queue.'
      : !Number.isInteger(maximum) || maximum < 1 || maximum > 1000
        ? 'The maximum receives must be between 1 and 1,000.'
        : undefined;
  const redrive = hasDeadLetters
    ? JSON.stringify({ deadLetterTargetArn: deadLetterArn, maxReceiveCount: maximum })
    : '';
  const usesKms = queue?.attributes.KmsMasterKeyId !== undefined;
  const attributes: QueueAttributes = {
    VisibilityTimeout: toSeconds(visibility),
    MessageRetentionPeriod: toSeconds(retention),
    DelaySeconds: toSeconds(delay),
    MaximumMessageSize: size.trim() ? String(Number(size) * 1024) : '',
    ReceiveMessageWaitTimeSeconds: wait,
    ...(!usesKms && { SqsManagedSseEnabled: encrypted ? 'true' : 'false' }),
    ...(fifo && { ContentBasedDeduplication: byContent ? 'true' : 'false' }),
    ...(fifo && !queue && { FifoQueue: 'true' as const }),
    // An empty text removes what was there. A new queue has nothing to remove.
    ...((policy.trim() || queue?.attributes.Policy) && { Policy: policy.trim() }),
    ...((redrive || oldRedrive) && { RedrivePolicy: redrive }),
  };
  return (
    <Form
      title={queue ? 'Edit queue' : 'Create queue'}
      {...(queue && { description: queue.name })}
      submitText={queue ? 'Save' : 'Create queue'}
      commands={
        problem ?? [
          queue
            ? command('SetQueueAttributes', { QueueUrl: queue.url, Attributes: attributes })
            : command('CreateQueue', {
                QueueName: name,
                Attributes: attributes,
                ...(tags.length && { tags: tagRecord(tags) }),
              }),
        ]
      }
      success={`Successfully ${queue ? 'edited' : 'created'} queue ${queue?.name ?? name}.`}
      returnTo={returnTo}
      resultPath={() => (queue ? returnTo : `/sqs/queues/${encodeURIComponent(name)}`)}
    >
      {(error, field) => {
        // The problem is always about one attribute, which its own words name.
        const about = (words: string) =>
          field === 'Attributes' && error?.includes(words) ? error : undefined;
        return (
          <Stack>
            {!queue && (
              <>
                <FormField label="Type" description="It cannot be changed later.">
                  <RadioGroup
                    value={fifo ? 'fifo' : 'standard'}
                    onChange={({ detail }) => {
                      const isNowFifo = detail.value === 'fifo';
                      setFifo(isNowFifo);
                      setName(name.replace(/\.fifo$/, '') + (isNowFifo ? '.fifo' : ''));
                      setDeadLetterArn('');
                    }}
                    items={[
                      {
                        value: 'standard',
                        label: 'Standard',
                        description: 'Delivers at least once, in about the order of sending.',
                      },
                      {
                        value: 'fifo',
                        label: 'FIFO',
                        description: 'Delivers exactly once and keeps the order.',
                      },
                    ]}
                  />
                </FormField>
                <TextField
                  title="Name"
                  value={name}
                  onChange={setName}
                  constraint="Up to 80 letters, numbers, hyphens and underscores. FIFO names end with .fifo."
                  error={field === 'QueueName' ? error : undefined}
                />
              </>
            )}
            <Header variant="h2">Configuration</Header>
            <DurationField
              title="Visibility timeout"
              constraint="Between 0 seconds and 12 hours."
              value={visibility}
              onChange={setVisibility}
              error={about('visibility')}
            />
            <DurationField
              title="Message retention period"
              constraint="Between 1 minute and 14 days."
              value={retention}
              onChange={setRetention}
              error={about('retention')}
            />
            <DurationField
              title="Delivery delay"
              constraint="Between 0 seconds and 15 minutes."
              value={delay}
              onChange={setDelay}
              error={about('delay')}
            />
            <TextField
              title="Maximum message size (KiB)"
              number
              value={size}
              onChange={setSize}
              constraint="Between 1 KiB and 1,024 KiB."
              error={about('size')}
            />
            <TextField
              title="Receive message wait time (seconds)"
              number
              value={wait}
              onChange={setWait}
              constraint="Between 0 and 20 seconds."
              error={about('wait')}
            />
            {fifo && (
              <Check
                checked={byContent}
                onChange={setByContent}
                description="Uses a hash of the body to recognize a message sent twice."
              >
                Content-based deduplication
              </Check>
            )}
            {!usesKms && (
              <Check checked={encrypted} onChange={setEncrypted}>
                Server-side encryption with an Amazon SQS key (SSE-SQS)
              </Check>
            )}
            <FormField
              label="Access policy - optional"
              description="Without one, only the account that owns the queue has access."
              errorText={about('policy')}
              stretch
            >
              <JsonEditor initialValue={policy} onChange={setPolicy} ariaLabel="Access policy" />
            </FormField>
            <Check
              checked={hasDeadLetters}
              onChange={setDeadLetters}
              description="Gets messages that were received too often without being deleted."
            >
              Dead-letter queue
            </Check>
            {hasDeadLetters && (
              <>
                <SelectField
                  title="Choose queue"
                  query={all}
                  options={
                    !deadLetterArn || others.some(({ value }) => value === deadLetterArn)
                      ? others
                      : [{ value: deadLetterArn, label: deadLetterArn }, ...others]
                  }
                  value={deadLetterArn}
                  onChange={setDeadLetterArn}
                  empty="No other queue of this type"
                  error={deadLetterArn ? undefined : problem && error}
                />
                <TextField
                  title="Maximum receives"
                  number
                  value={receives}
                  onChange={setReceives}
                  constraint="Between 1 and 1,000."
                  error={deadLetterArn ? problem && error : undefined}
                />
              </>
            )}
            {!queue && tagsField(field === 'tags' ? error : undefined)}
          </Stack>
        );
      }}
    </Form>
  );
}

export const QueueTags = () => (
  <KindEdit kind={queues}>
    {(queue, returnTo) => <QueueTagsForm queue={queue} returnTo={returnTo} />}
  </KindEdit>
);
function QueueTagsForm({ queue, returnTo }: { queue: Queue; returnTo: string }) {
  const runner = sqs.useRunner();
  const QueueUrl = queue.url;
  return (
    <Load query={useQueueTags(QueueUrl)} what="tags" fresh>
      {({ Tags }) => (
        <TagsForm
          runner={runner}
          name={queue.name}
          tags={tagList(Tags)}
          returnTo={returnTo}
          save={(changed, TagKeys) => [
            ...(TagKeys.length ? [command('UntagQueue', { QueueUrl, TagKeys })] : []),
            ...(changed.length
              ? [command('TagQueue', { QueueUrl, Tags: tagRecord(changed) })]
              : []),
          ]}
        />
      )}
    </Load>
  );
}
