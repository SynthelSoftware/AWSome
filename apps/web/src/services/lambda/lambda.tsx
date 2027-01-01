import {
  lambdaInputs,
  runtimes,
  tagList,
  type EventSourceMapping,
  type LambdaFunction,
  type LambdaOutputs,
} from '@awsome/shared';
import Table from '@cloudscape-design/components/table';
import Header from '@cloudscape-design/components/header';
import Container from '@cloudscape-design/components/container';
import { lazy, Suspense } from 'react';
import { serviceApi } from '../../aws.tsx';
import { EditButton, tagsTab } from '../../Detail.tsx';
import { formatBytes, formatDate } from '../../format.ts';
import { pathOf, type Kind } from '../../kind.tsx';
import { Load } from '../../Load.tsx';
import { PageLink } from '../../PageLink.tsx';
import { ResourceTable } from '../../ResourceTable.tsx';
import { Settings } from '../../Settings.tsx';
import { State } from '../../State.tsx';

const CodeTab = lazy(async () => ({ default: (await import('./CodeTabs.tsx')).CodeTab }));
const TestTab = lazy(async () => ({ default: (await import('./CodeTabs.tsx')).TestTab }));

export const lambda = serviceApi<LambdaOutputs>()({
  service: 'lambda',
  inputs: lambdaInputs,
  next: ['NextMarker', 'Marker'],
});

const changing = ({ State: state, LastUpdateStatus }: LambdaFunction) =>
  state === 'Pending' || LastUpdateStatus === 'InProgress';
const runtimeOf = ({ Runtime }: LambdaFunction) =>
  (Runtime && (runtimes[Runtime] ?? Runtime)) ?? '-';
const minutes = (seconds = 0) => `${Math.floor(seconds / 60)} min ${seconds % 60} sec`;
/** "arn:aws:iam::000000000000:role/service-role/web" */
const roleName = (arn: string) => arn.split('/').at(-1) ?? arn;

export const functions: Kind<LambdaFunction> = {
  path: '/lambda/functions',
  title: 'Functions',
  description: 'A function runs your code when something calls it.',
  singular: 'function',
  plural: 'functions',
  useRunner: lambda.useRunner,
  useList: () =>
    lambda.useAll('ListFunctions', {}, (page) => page.Functions, {
      poll: (all) => all.some(changing),
    }),
  keyOf: ({ FunctionName }) => FunctionName,
  arn: ({ FunctionArn }) => FunctionArn,
  create: { href: '/lambda/create-function' },
  pages: [
    ['Edit general configuration', 'edit'],
    ['Edit environment variables', 'environment'],
    ['Add trigger', 'add-trigger'],
    ['Manage tags', 'tags'],
  ],
  remove: ({ FunctionName }) => [
    {
      ...lambda.command('DeleteFunction', { FunctionName }),
      text: `Delete function ${FunctionName} with its code. Its log group and role stay.`,
    },
  ],
  columns: [
    { id: 'description', header: 'Description', cell: ({ Description }) => Description || '-' },
    { id: 'package', header: 'Package type', cell: ({ PackageType }) => PackageType ?? 'Zip' },
    { id: 'runtime', header: 'Runtime', cell: runtimeOf, sortingField: 'Runtime' },
    {
      id: 'modified',
      header: 'Last modified',
      cell: ({ LastModified }) => formatDate(LastModified),
      sortingField: 'LastModified',
    },
  ],
  summary: (item) => [
    { label: 'Runtime', value: runtimeOf(item) },
    { label: 'Handler', value: item.Handler ?? '-' },
    { label: 'Architecture', value: item.Architectures?.join(', ') ?? 'x86_64' },
    { label: 'State', value: <State>{item.State ?? 'Active'}</State> },
    { label: 'Code size', value: formatBytes(item.CodeSize) },
    { label: 'Last modified', value: formatDate(item.LastModified) },
  ],
  tabs: (item) => {
    const path = pathOf(functions, item);
    const logGroup = `/aws/lambda/${item.FunctionName}`;
    return [
      {
        id: 'code',
        label: 'Code',
        content: (
          <Suspense fallback="Loading the editor">
            <CodeTab item={item} />
          </Suspense>
        ),
      },
      {
        id: 'test',
        label: 'Test',
        content: (
          <Suspense fallback="Loading the editor">
            <TestTab name={item.FunctionName} />
          </Suspense>
        ),
      },
      {
        id: 'monitor',
        label: 'Monitor',
        content: (
          <Settings
            title="Logs"
            items={[
              {
                label: 'CloudWatch log group',
                value: (
                  <PageLink href={`/cloudwatch/log-groups/${encodeURIComponent(logGroup)}`}>
                    {logGroup}
                  </PageLink>
                ),
              },
              { label: 'Created', value: 'By the first run of the function.' },
            ]}
          />
        ),
      },
      {
        id: 'configuration',
        label: 'Configuration',
        content: <Configuration item={item} path={path} />,
      },
      {
        id: 'triggers',
        label: 'Triggers',
        content: <Triggers name={item.FunctionName} path={path} />,
      },
      { id: 'tags', label: 'Tags', content: <Tags name={item.FunctionName} path={path} /> },
    ];
  },
};

function Configuration({ item, path }: { item: LambdaFunction; path: string }) {
  const variables = Object.entries(item.Environment?.Variables ?? {});
  return (
    <>
      <Settings
        title="General configuration"
        edit={`${path}/edit`}
        items={[
          { label: 'Description', value: item.Description || '-' },
          { label: 'Memory', value: `${item.MemorySize ?? 128} MB` },
          { label: 'Ephemeral storage', value: `${item.EphemeralStorage?.Size ?? 512} MB` },
          { label: 'Timeout', value: minutes(item.Timeout) },
          {
            label: 'Execution role',
            value: (
              <PageLink href={`/iam/roles/${roleName(item.Role)}`}>{roleName(item.Role)}</PageLink>
            ),
          },
        ]}
      />
      <br />
      <Container
        header={
          <Header
            variant="h2"
            counter={`(${variables.length})`}
            actions={<EditButton href={`${path}/environment`}>Edit</EditButton>}
          >
            Environment variables
          </Header>
        }
      >
        {variables.length ? (
          <Table
            variant="embedded"
            ariaLabels={{ tableLabel: 'Environment variables' }}
            items={variables}
            columnDefinitions={[
              { id: 'key', header: 'Key', cell: ([key]) => key, isRowHeader: true },
              { id: 'value', header: 'Value', cell: ([, value]) => value },
            ]}
          />
        ) : (
          'No environment variables.'
        )}
      </Container>
    </>
  );
}

export const useTagsOf = (FunctionName: string) => lambda.useCall('GetFunction', { FunctionName });
const Tags = ({ name, path }: { name: string; path: string }) => (
  <Load query={useTagsOf(name)} what="tags">
    {({ Tags: tags }) => tagsTab(tagList(tags), path).content}
  </Load>
);

/** "arn:aws:sqs:us-east-1:000000000000:orders" → "SQS: orders" */
const sourceName = (arn: string) => {
  const [, , service = '', , , ...rest] = arn.split(':');
  return `${service === 'dynamodb' ? 'DynamoDB' : service.toUpperCase()}: ${rest.join(':')}`;
};
function Triggers({ name, path }: { name: string; path: string }) {
  const query = lambda.useAll(
    'ListEventSourceMappings',
    { FunctionName: name },
    (page) => page.EventSourceMappings,
    { poll: (all) => all.some(({ State: state = '' }) => state.endsWith('ing')) },
  );
  return (
    <ResourceTable<EventSourceMapping>
      id="lambda.triggers"
      title="Triggers"
      description="Queues and streams that Lambda reads for this function."
      singular="trigger"
      plural="triggers"
      query={query}
      selection="single"
      keyOf={({ UUID }) => UUID}
      nameOf={({ EventSourceArn, UUID }) => (EventSourceArn ? sourceName(EventSourceArn) : UUID)}
      actions={([one]) => {
        const on = one?.State === 'Enabled';
        return (
          <>
            <lambda.Confirm
              button={on ? 'Disable' : 'Enable'}
              disabled={!one}
              title={`${on ? 'Disable' : 'Enable'} trigger?`}
              commands={
                one
                  ? [lambda.command('UpdateEventSourceMapping', { UUID: one.UUID, Enabled: !on })]
                  : []
              }
              success={`Successfully ${on ? 'disabled' : 'enabled'} the trigger.`}
            >
              {on
                ? 'The function gets no more events from it until it is enabled again.'
                : 'The function gets events from it again.'}
            </lambda.Confirm>
            <lambda.Confirm
              button="Delete"
              disabled={!one}
              title="Delete trigger?"
              commands={one ? [lambda.command('DeleteEventSourceMapping', { UUID: one.UUID })] : []}
              success="Successfully deleted the trigger."
            >
              The function gets no more events from{' '}
              <b>{one?.EventSourceArn && sourceName(one.EventSourceArn)}</b>. The source stays.
            </lambda.Confirm>
            <EditButton href={`${path}/add-trigger`}>Add trigger</EditButton>
          </>
        );
      }}
      columns={[
        {
          id: 'source',
          header: 'Trigger',
          cell: ({ EventSourceArn }) => (EventSourceArn ? sourceName(EventSourceArn) : '-'),
        },
        { id: 'state', header: 'State', cell: ({ State: state }) => <State>{state ?? '-'}</State> },
        { id: 'batch', header: 'Batch size', cell: ({ BatchSize }) => BatchSize ?? '-' },
      ]}
    />
  );
}
