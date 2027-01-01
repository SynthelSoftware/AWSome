import {
  cloudformationInputs,
  type CloudformationOutputs,
  type Stack,
  type StackEvent,
  type Tag,
} from '@awsome/shared';
import Alert from '@cloudscape-design/components/alert';
import SpaceBetween from '@cloudscape-design/components/space-between';
import { serviceApi } from '../../aws.tsx';
import { LinkButton } from '../../fields.tsx';
import { formatDate } from '../../format.ts';
import { pathOf, type Kind } from '../../kind.tsx';
import { Load } from '../../Load.tsx';
import { ResourceTable } from '../../ResourceTable.tsx';
import { State } from '../../State.tsx';

export const cloudformation = serviceApi<CloudformationOutputs>()({
  service: 'cloudformation',
  inputs: cloudformationInputs,
  next: ['NextToken', 'NextToken'],
});
const isChanging = ({ StackStatus }: Stack) => StackStatus.endsWith('IN_PROGRESS');

export const stacks: Kind<Stack> = {
  path: '/cloudformation/stacks',
  title: 'Stacks',
  description: 'A stack is a group of resources that one template describes.',
  singular: 'stack',
  plural: 'stacks',
  useRunner: cloudformation.useRunner,
  useList: () =>
    cloudformation.useAll('DescribeStacks', {}, (page) => page.Stacks, {
      poll: (all) => all.some(isChanging),
    }),
  keyOf: ({ StackName }) => StackName,
  arn: ({ StackId }) => StackId,
  create: { href: '/cloudformation/create-stack' },
  buttons: (one) =>
    one && <LinkButton href={`${pathOf(stacks, one)}/update`}>Update stack</LinkButton>,
  actions: (one) => {
    const on = one?.EnableTerminationProtection === true;
    return [
      {
        text: on ? 'Deactivate termination protection' : 'Activate termination protection',
        disabled: !one,
        dialog: (onClose) => (
          <cloudformation.Confirm
            onClose={onClose}
            button={on ? 'Deactivate' : 'Activate'}
            title={`${on ? 'Deactivate' : 'Activate'} termination protection?`}
            commands={[
              cloudformation.command('UpdateTerminationProtection', {
                StackName: one!.StackName,
                EnableTerminationProtection: !on,
              }),
            ]}
            success={`Successfully ${on ? 'deactivated' : 'activated'} termination protection.`}
          >
            {on ? 'The stack can be deleted again.' : 'The stack cannot be deleted until then.'}
          </cloudformation.Confirm>
        ),
      },
    ];
  },
  whyNotDelete: ({ StackName, EnableTerminationProtection }) =>
    EnableTerminationProtection
      ? `Deactivate termination protection of ${StackName} first.`
      : undefined,
  remove: ({ StackName }) => [
    {
      ...cloudformation.command('DeleteStack', { StackName }),
      text: `Delete stack ${StackName} and the resources it made`,
    },
  ],
  columns: [
    { id: 'status', header: 'Status', cell: ({ StackStatus }) => <State>{StackStatus}</State> },
    {
      id: 'created',
      header: 'Created time',
      cell: ({ CreationTime }) => formatDate(CreationTime),
      sortingField: 'CreationTime',
    },
    { id: 'description', header: 'Description', cell: ({ Description }) => Description || '-' },
  ],
  summary: (item) => [
    { label: 'Stack status', value: <State>{item.StackStatus}</State> },
    { label: 'Status reason', value: item.StackStatusReason || '-' },
    { label: 'Description', value: item.Description || '-' },
    { label: 'Created time', value: formatDate(item.CreationTime) },
    { label: 'Updated time', value: formatDate(item.LastUpdatedTime) },
    {
      label: 'Termination protection',
      value: item.EnableTerminationProtection ? 'Activated' : 'Deactivated',
    },
  ],
  tabs: (item) => [
    { id: 'events', label: 'Events', content: <Events stack={item} /> },
    { id: 'resources', label: 'Resources', content: <Resources stack={item} /> },
    { id: 'outputs', label: 'Outputs', content: <Outputs stack={item} /> },
    { id: 'parameters', label: 'Parameters', content: <Parameters stack={item} /> },
    { id: 'template', label: 'Template', content: <Template name={item.StackName} /> },
    // Tags change with an update of the stack.
    {
      id: 'tags',
      label: 'Tags',
      content: <StackTags tags={item.Tags ?? []} />,
    },
  ],
};

const useEvents = (stack: Stack) =>
  cloudformation.useAll(
    'DescribeStackEvents',
    { StackName: stack.StackId },
    (page) => page.StackEvents,
    { poll: () => isChanging(stack) },
  );
function Events({ stack }: { stack: Stack }) {
  return (
    <ResourceTable<StackEvent>
      id="cloudformation.events"
      title="Events"
      singular="event"
      plural="events"
      query={useEvents(stack)}
      unsorted
      keyOf={({ EventId }) => EventId}
      nameOf={({ LogicalResourceId = '', ResourceStatusReason = '' }) =>
        `${LogicalResourceId} ${ResourceStatusReason}`
      }
      columns={[
        { id: 'time', header: 'Timestamp', cell: ({ Timestamp }) => formatDate(Timestamp) },
        { id: 'logical', header: 'Logical ID', cell: ({ LogicalResourceId }) => LogicalResourceId },
        {
          id: 'status',
          header: 'Status',
          cell: ({ ResourceStatus }) => <State>{ResourceStatus ?? '-'}</State>,
        },
        {
          id: 'reason',
          header: 'Status reason',
          cell: ({ ResourceStatusReason }) => ResourceStatusReason || '-',
        },
      ]}
    />
  );
}

function Resources({ stack }: { stack: Stack }) {
  const query = cloudformation.useAll(
    'ListStackResources',
    { StackName: stack.StackId },
    (page) => page.StackResourceSummaries,
    { poll: () => isChanging(stack) },
  );
  // The emulator reports these as complete and mentions the truth only in an event.
  const events = useEvents(stack).data ?? [];
  const missing = new Set(
    events
      .filter(({ ResourceStatusReason }) =>
        ResourceStatusReason?.includes('not supported by Floci'),
      )
      .map(({ LogicalResourceId }) => LogicalResourceId),
  );
  const notMade = (query.data ?? []).filter((one) => missing.has(one.LogicalResourceId));
  return (
    <SpaceBetween size="m">
      {notMade.length > 0 && (
        <Alert type="warning" header="Some resources do not exist">
          The emulator does not support their types and created nothing for them:{' '}
          {notMade
            .map(({ LogicalResourceId, ResourceType }) => `${LogicalResourceId} (${ResourceType})`)
            .join(', ')}
          .
        </Alert>
      )}
      <ResourceTable
        id="cloudformation.resources"
        title="Resources"
        singular="resource"
        plural="resources"
        query={query}
        keyOf={({ LogicalResourceId }) => LogicalResourceId}
        nameOf={({ LogicalResourceId }) => LogicalResourceId}
        columns={[
          {
            id: 'logical',
            header: 'Logical ID',
            cell: ({ LogicalResourceId }) => LogicalResourceId,
            sortingField: 'LogicalResourceId',
          },
          {
            id: 'physical',
            header: 'Physical ID',
            cell: (one) => (missing.has(one.LogicalResourceId) ? '-' : one.PhysicalResourceId),
          },
          {
            id: 'type',
            header: 'Type',
            cell: ({ ResourceType }) => ResourceType,
            sortingField: 'ResourceType',
          },
          {
            id: 'status',
            header: 'Status',
            cell: (one) =>
              missing.has(one.LogicalResourceId) ? (
                <State as="failed">Not created</State>
              ) : (
                <State>{one.ResourceStatus}</State>
              ),
          },
        ]}
      />
    </SpaceBetween>
  );
}

const ofStack = <Item,>(items: Item[] = []) =>
  ({ data: items, isPending: false, isError: false, isFetching: false, error: null }) as never;
const Outputs = ({ stack }: { stack: Stack }) => (
  <ResourceTable<NonNullable<Stack['Outputs']>[number]>
    id="cloudformation.outputs"
    title="Outputs"
    singular="output"
    plural="outputs"
    query={ofStack(stack.Outputs)}
    keyOf={({ OutputKey }) => OutputKey}
    nameOf={({ OutputKey }) => OutputKey}
    columns={[
      { id: 'key', header: 'Key', cell: ({ OutputKey }) => OutputKey },
      { id: 'value', header: 'Value', cell: ({ OutputValue }) => OutputValue },
      { id: 'description', header: 'Description', cell: ({ Description }) => Description || '-' },
      { id: 'export', header: 'Export name', cell: ({ ExportName }) => ExportName || '-' },
    ]}
  />
);
const Parameters = ({ stack }: { stack: Stack }) => (
  <ResourceTable<NonNullable<Stack['Parameters']>[number]>
    id="cloudformation.parameters"
    title="Parameters"
    singular="parameter"
    plural="parameters"
    query={ofStack(stack.Parameters)}
    keyOf={({ ParameterKey }) => ParameterKey}
    nameOf={({ ParameterKey }) => ParameterKey}
    columns={[
      { id: 'key', header: 'Key', cell: ({ ParameterKey }) => ParameterKey },
      { id: 'value', header: 'Value', cell: ({ ParameterValue }) => ParameterValue },
    ]}
  />
);

const StackTags = ({ tags }: { tags: Tag[] }) => (
  <ResourceTable<Tag>
    id="cloudformation.tags"
    title="Tags"
    singular="tag"
    plural="tags"
    query={ofStack(tags)}
    keyOf={({ Key }) => Key}
    nameOf={({ Key }) => Key}
    columns={[
      { id: 'key', header: 'Key', cell: ({ Key }) => Key },
      { id: 'value', header: 'Value', cell: ({ Value }) => Value },
    ]}
  />
);

export const useTemplate = (StackName: string) =>
  cloudformation.useCall('GetTemplate', { StackName });
export const languageOfTemplate = (text: string) =>
  text.trimStart().startsWith('{') ? ('json' as const) : ('text' as const);
const Template = ({ name }: { name: string }) => (
  <Load query={useTemplate(name)} what="template">
    {({ TemplateBody = '' }) => (
      <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{TemplateBody}</pre>
    )}
  </Load>
);
