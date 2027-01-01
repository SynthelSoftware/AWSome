import { sqsInputs, type SqsMessage } from '@awsome/shared';
import Alert from '@cloudscape-design/components/alert';
import Box from '@cloudscape-design/components/box';
import Button from '@cloudscape-design/components/button';
import Container from '@cloudscape-design/components/container';
import FormField from '@cloudscape-design/components/form-field';
import Header from '@cloudscape-design/components/header';
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs';
import Modal from '@cloudscape-design/components/modal';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Textarea from '@cloudscape-design/components/textarea';
import { useMutation, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';
import { CliCommand } from '../../CliCommand.tsx';
import { ErrorAlert } from '../../ErrorAlert.tsx';
import { Stack, TextField, toNumber } from '../../fields.tsx';
import { flashSuccess } from '../../flash.tsx';
import { formatBytes, formatDate } from '../../format.ts';
import { KindEdit } from '../../kind.tsx';
import { useMessageAttributes } from '../../MessageAttributes.tsx';
import { ResourceTable } from '../../ResourceTable.tsx';
import { isFifo, queues, sqs, type Queue } from './sqs.tsx';

export const Messages = () => (
  <KindEdit kind={queues}>
    {(queue) => (
      <Stack key={queue.url}>
        <Header variant="h1" description={`Queue ${queue.name}`}>
          Send and receive messages
        </Header>
        <Send queue={queue} />
        <Receive queue={queue} />
      </Stack>
    )}
  </KindEdit>
);

function Send({ queue }: { queue: Queue }) {
  const { region, key } = sqs.useRunner();
  const queryClient = useQueryClient();
  const fifo = isFifo(queue);
  const [body, setBody] = useState('');
  const [group, setGroup] = useState('');
  const [deduplication, setDeduplication] = useState('');
  const [delay, setDelay] = useState(queue.attributes.DelaySeconds ?? '0');
  const [submitted, setSubmitted] = useState(false);
  const { attributes, repeated, field } = useMessageAttributes();
  const input = {
    QueueUrl: queue.url,
    MessageBody: body,
    ...(Object.keys(attributes).length && { MessageAttributes: attributes }),
    // FIFO queues have one delay for all messages.
    ...(fifo
      ? { MessageGroupId: group, ...(deduplication && { MessageDeduplicationId: deduplication }) }
      : { DelaySeconds: toNumber(delay) }),
  };
  const issue = sqsInputs.SendMessage.safeParse(input).error?.issues[0];
  const needsId =
    fifo && queue.attributes.ContentBasedDeduplication !== 'true' && !deduplication
      ? 'Enter a deduplication ID, because content-based deduplication is off.'
      : undefined;
  const problem = repeated ? 'Attribute names must be unique.' : (issue?.message ?? needsId);
  const about = (name: string) =>
    submitted && issue?.path[0] === name ? issue.message : undefined;
  const send = useMutation({
    mutationFn: () => sqs.call('SendMessage', region, input),
    onSuccess: () => {
      flashSuccess('Your message has been sent and is ready to be received.');
      setSubmitted(false);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        setSubmitted(true);
        if (!problem && !send.isPending) send.mutate();
      }}
    >
      <Container
        header={
          <Header
            variant="h2"
            actions={
              <Button variant="primary" loading={send.isPending}>
                Send message
              </Button>
            }
          >
            Send message
          </Header>
        }
      >
        <SpaceBetween size="m">
          {send.isError && <ErrorAlert header="The message was not sent" error={send.error} />}
          <FormField label="Message body" errorText={about('MessageBody')} stretch>
            <Textarea
              value={body}
              rows={5}
              spellcheck={false}
              onChange={({ detail }) => setBody(detail.value)}
            />
          </FormField>
          {fifo ? (
            <>
              <TextField
                title="Message group ID"
                value={group}
                onChange={setGroup}
                constraint="Messages of one group are received in order."
                error={about('MessageGroupId')}
              />
              <TextField
                title="Message deduplication ID"
                value={deduplication}
                onChange={setDeduplication}
                error={submitted ? needsId : undefined}
              />
            </>
          ) : (
            <TextField
              title="Delivery delay (seconds)"
              number
              value={delay}
              onChange={setDelay}
              constraint="Between 0 and 900."
              error={about('DelaySeconds')}
            />
          )}
          {field(
            submitted && repeated ? 'Attribute names must be unique.' : about('MessageAttributes'),
          )}
          {!problem && (
            <CliCommand
              service="sqs"
              region={region}
              commands={[{ operation: 'SendMessage', input }]}
            />
          )}
        </SpaceBetween>
      </Container>
    </form>
  );
}

/** AWS's console also stops at this number unless it is changed. */
const mostMessages = 10;

function Receive({ queue }: { queue: Queue }) {
  const { region, key } = sqs.useRunner();
  const queryClient = useQueryClient();
  const [messages, setMessages] = useState<SqsMessage[]>([]);
  const [open, setOpen] = useState<SqsMessage>();
  const poll = useMutation({
    mutationFn: async () => {
      const found = new Map<string, SqsMessage>();
      // One answer may hold only some of the messages, so it asks until there are no more.
      while (found.size < mostMessages) {
        const { Messages: some = [] } = await sqs.call('ReceiveMessage', region, {
          QueueUrl: queue.url,
          MaxNumberOfMessages: mostMessages - found.size,
          WaitTimeSeconds: 1,
          MessageAttributeNames: ['All'],
          MessageSystemAttributeNames: ['All'],
        });
        const known = found.size;
        for (const message of some) found.set(message.MessageId, message);
        if (found.size === known) break;
      }
      return [...found.values()];
    },
    onSuccess: setMessages,
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
  const list = { data: messages, isFetching: poll.isPending, isPending: false, error: null };
  return (
    <SpaceBetween size="m">
      {poll.isError && <ErrorAlert header="No messages were received" error={poll.error} />}
      <ResourceTable<SqsMessage>
        id="sqs.messages"
        title="Receive messages"
        description={`Messages available: ${queue.attributes.ApproximateNumberOfMessages ?? 0}. A received message stays hidden from others until its visibility timeout ends.`}
        singular="message"
        plural="messages"
        query={
          { ...list, isError: false, refetch: () => poll.mutate() } as unknown as UseQueryResult<
            SqsMessage[]
          >
        }
        unsorted
        selection="multi"
        keyOf={({ MessageId }) => MessageId}
        nameOf={({ MessageId, Body }) => `${MessageId} ${Body}`}
        actions={(selected) => (
          <>
            <Button
              disabled={selected.length !== 1}
              onClick={() => setOpen(selected[0])}
              formAction="none"
            >
              View details
            </Button>
            <sqs.Confirm
              button="Delete"
              disabled={!selected.length}
              title="Delete messages?"
              commands={selected.map(({ ReceiptHandle }) =>
                sqs.command('DeleteMessage', { QueueUrl: queue.url, ReceiptHandle }),
              )}
              success="Successfully deleted."
              onDone={() => setMessages(messages.filter((one) => !selected.includes(one)))}
            >
              {selected.length === 1 ? 'The message is' : `${selected.length} messages are`} removed
              from the queue. This cannot be undone.
            </sqs.Confirm>
            <Button variant="primary" loading={poll.isPending} onClick={() => poll.mutate()}>
              Poll for messages
            </Button>
          </>
        )}
        columns={[
          { id: 'id', header: 'ID', cell: ({ MessageId }) => MessageId },
          {
            id: 'sent',
            header: 'Sent',
            cell: ({ Attributes }) => formatDate(Number(Attributes?.SentTimestamp)),
          },
          {
            id: 'size',
            header: 'Size',
            cell: ({ Body }) => formatBytes(new TextEncoder().encode(Body).length),
          },
          {
            id: 'count',
            header: 'Receive count',
            cell: ({ Attributes }) => Attributes?.ApproximateReceiveCount,
          },
          {
            id: 'body',
            header: 'Body',
            cell: ({ Body }) => (Body.length > 80 ? `${Body.slice(0, 80)}…` : Body),
          },
        ]}
      />
      {open && (
        <Modal
          visible
          size="large"
          header={`Message ${open.MessageId}`}
          closeAriaLabel="Close"
          onDismiss={() => setOpen(undefined)}
        >
          <SpaceBetween size="m">
            <FormField label="Body" stretch>
              <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', margin: 0 }}>
                {open.Body}
              </pre>
            </FormField>
            {open.MessageAttributes ? (
              <KeyValuePairs
                columns={2}
                items={Object.entries(open.MessageAttributes).map(([label, value]) => ({
                  label,
                  value: `${value.StringValue ?? '(binary)'} (${value.DataType})`,
                }))}
              />
            ) : (
              <Box color="text-body-secondary">No message attributes.</Box>
            )}
            {open.Attributes?.MessageGroupId && (
              <Alert>{`Message group ID: ${open.Attributes.MessageGroupId}`}</Alert>
            )}
          </SpaceBetween>
        </Modal>
      )}
    </SpaceBetween>
  );
}
