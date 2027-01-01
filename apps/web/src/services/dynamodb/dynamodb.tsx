import { dynamodbInputs, type DynamodbOutputs, type Table, type TableIndex } from '@awsome/shared';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { serviceApi } from '../../aws.tsx';
import { EditButton, tagsTab } from '../../Detail.tsx';
import { LinkButton, Stack } from '../../fields.tsx';
import { formatBytes, formatDate } from '../../format.ts';
import { pathOf, type Kind } from '../../kind.tsx';
import { Load } from '../../Load.tsx';
import { useRegion } from '../../preferences.ts';
import { ResourceTable } from '../../ResourceTable.tsx';
import { Settings } from '../../Settings.tsx';
import { State } from '../../State.tsx';
import { keyNames, keyTypes, typeOf } from './items.ts';

export const dynamodb = serviceApi<DynamodbOutputs>()({
  service: 'dynamodb',
  inputs: dynamodbInputs,
  next: ['LastEvaluatedTableName', 'ExclusiveStartTableName'],
});

/** The list gives only names, so each table is read too. */
function useTables() {
  const [region] = useRegion();
  return useQuery({
    queryKey: [...dynamodb.key, region, 'tables'],
    queryFn: async ({ signal }) => {
      const names = await dynamodb.all(
        'ListTables',
        region!,
        {},
        (page) => page.TableNames,
        signal,
      );
      const read = (TableName: string) =>
        dynamodb.call('DescribeTable', region!, { TableName }, signal);
      return (await Promise.all(names.map(read))).map(({ Table: table }) => table);
    },
    enabled: region !== undefined,
    refetchInterval: ({ state }) =>
      state.data?.some(
        ({ TableStatus, GlobalSecondaryIndexes = [] }) =>
          TableStatus !== 'ACTIVE' ||
          GlobalSecondaryIndexes.some((i) => i.IndexStatus !== 'ACTIVE'),
      )
        ? 3000
        : false,
  });
}

const keyText = (table: Table, name: string | undefined) =>
  name ? `${name} (${keyTypes[typeOf(table, name)]})` : '-';
const indexesOf = ({ GlobalSecondaryIndexes = [], LocalSecondaryIndexes = [] }: Table) => [
  ...GlobalSecondaryIndexes.map((index) => ({ ...index, kind: 'Global' })),
  ...LocalSecondaryIndexes.map((index) => ({ ...index, kind: 'Local' })),
];
export const modeOf = ({ BillingModeSummary }: Table) =>
  BillingModeSummary?.BillingMode ?? 'PROVISIONED';
export const modes = { PAY_PER_REQUEST: 'On-demand', PROVISIONED: 'Provisioned' } as const;
export const classes = {
  STANDARD: 'DynamoDB Standard',
  STANDARD_INFREQUENT_ACCESS: 'DynamoDB Standard-IA',
} as const;
export const streamViews = {
  KEYS_ONLY: 'Key attributes only',
  NEW_IMAGE: 'New image',
  OLD_IMAGE: 'Old image',
  NEW_AND_OLD_IMAGES: 'New and old images',
} as const;

export const tables: Kind<Table> = {
  path: '/dynamodb/tables',
  title: 'Tables',
  description: 'A table holds items, each found by its key.',
  singular: 'table',
  plural: 'tables',
  useRunner: dynamodb.useRunner,
  useList: useTables,
  keyOf: ({ TableName }) => TableName,
  arn: ({ TableArn }) => TableArn,
  create: { href: '/dynamodb/create-table' },
  buttons: (one) =>
    one && <LinkButton href={`${pathOf(tables, one)}/items`}>Explore table items</LinkButton>,
  pages: [
    ['Edit settings', 'edit'],
    ['Create index', 'create-index'],
    ['Create item', 'create-item'],
    ['Manage tags', 'tags'],
  ],
  whyNotDelete: ({ TableName, DeletionProtectionEnabled }) =>
    DeletionProtectionEnabled ? `Turn off deletion protection of ${TableName} first.` : undefined,
  remove: ({ TableName }) => [
    {
      ...dynamodb.command('DeleteTable', { TableName }),
      text: `Delete table ${TableName} with all its items and indexes`,
    },
  ],
  columns: [
    { id: 'status', header: 'Status', cell: ({ TableStatus }) => <State>{TableStatus}</State> },
    {
      id: 'partition',
      header: 'Partition key',
      cell: (item) => keyText(item, keyNames(item.KeySchema).partition),
    },
    {
      id: 'sort',
      header: 'Sort key',
      cell: (item) => keyText(item, keyNames(item.KeySchema).sort),
    },
    { id: 'indexes', header: 'Indexes', cell: (item) => indexesOf(item).length },
    {
      id: 'protection',
      header: 'Deletion protection',
      cell: ({ DeletionProtectionEnabled }) => (DeletionProtectionEnabled ? 'On' : 'Off'),
    },
    { id: 'mode', header: 'Capacity mode', cell: (item) => modes[modeOf(item)] },
    {
      id: 'size',
      header: 'Total size',
      cell: ({ TableSizeBytes }) => formatBytes(TableSizeBytes),
      sortingField: 'TableSizeBytes',
    },
  ],
  summary: (item) => [
    { label: 'Partition key', value: keyText(item, keyNames(item.KeySchema).partition) },
    { label: 'Sort key', value: keyText(item, keyNames(item.KeySchema).sort) },
    { label: 'Table status', value: <State>{item.TableStatus}</State> },
    { label: 'Capacity mode', value: modes[modeOf(item)] },
    { label: 'Item count', value: item.ItemCount ?? 0 },
    { label: 'Table size', value: formatBytes(item.TableSizeBytes) },
  ],
  tabs: (item) => [
    { id: 'settings', label: 'Settings', content: <TableSettings item={item} /> },
    { id: 'indexes', label: 'Indexes', content: <Indexes item={item} /> },
    { id: 'backups', label: 'Backups', content: <Recovery name={item.TableName} /> },
    { id: 'streams', label: 'Exports and streams', content: <Stream item={item} /> },
    { id: 'tags', label: 'Tags', content: <Tags item={item} /> },
  ],
};

export const useTimeToLive = (TableName: string) =>
  dynamodb.useCall('DescribeTimeToLive', { TableName });
function TableSettings({ item }: { item: Table }) {
  const path = pathOf(tables, item);
  const { ReadCapacityUnits, WriteCapacityUnits } = item.ProvisionedThroughput ?? {};
  return (
    <Stack>
      <Settings
        title="General information"
        edit={`${path}/edit`}
        items={[
          {
            label: 'Table class',
            value: classes[item.TableClassSummary?.TableClass ?? 'STANDARD'],
          },
          { label: 'Deletion protection', value: item.DeletionProtectionEnabled ? 'On' : 'Off' },
          { label: 'Creation date', value: formatDate(item.CreationDateTime) },
          { label: 'Capacity mode', value: modes[modeOf(item)] },
          ...(modeOf(item) === 'PROVISIONED'
            ? [
                { label: 'Read capacity units', value: ReadCapacityUnits },
                { label: 'Write capacity units', value: WriteCapacityUnits },
              ]
            : []),
        ]}
      />
      <Load query={useTimeToLive(item.TableName)} what="Time to Live setting">
        {({ TimeToLiveDescription: ttl }) => (
          <Settings
            title="Time to Live (TTL)"
            edit={`${path}/time-to-live`}
            items={[
              { label: 'TTL status', value: ttl?.TimeToLiveStatus === 'ENABLED' ? 'On' : 'Off' },
              { label: 'TTL attribute', value: ttl?.AttributeName ?? '-' },
            ]}
          />
        )}
      </Load>
    </Stack>
  );
}

type Index = ReturnType<typeof indexesOf>[number];
const indexKeys = ({ KeySchema }: TableIndex) => keyNames(KeySchema);
const projections: Record<string, string> = {
  ALL: 'All',
  KEYS_ONLY: 'Only keys',
  INCLUDE: 'Include',
};
function Indexes({ item }: { item: Table }) {
  const { TableName } = item;
  return (
    <ResourceTable
      id="dynamodb.indexes"
      title="Indexes"
      description="An index finds items by other attributes than the key of the table."
      singular="index"
      plural="indexes"
      query={{ ...useTables(), data: indexesOf(item) } as UseQueryResult<Index[]>}
      selection="single"
      keyOf={({ IndexName }) => IndexName}
      nameOf={({ IndexName }) => IndexName}
      actions={([one]) => (
        <>
          <dynamodb.Confirm
            button="Delete"
            disabled={one?.kind !== 'Global'}
            disabledReason={
              one?.kind === 'Local' ? 'Local indexes stay as long as their table.' : undefined
            }
            title="Delete index?"
            commands={
              one
                ? [
                    dynamodb.command('UpdateTable', {
                      TableName,
                      GlobalSecondaryIndexUpdates: [{ Delete: { IndexName: one.IndexName } }],
                    }),
                  ]
                : []
            }
            success="Successfully started deleting the index."
          >
            <b>{one?.IndexName}</b> is deleted. The items of the table stay.
          </dynamodb.Confirm>
          <EditButton href={`${pathOf(tables, item)}/create-index`}>Create index</EditButton>
        </>
      )}
      columns={[
        { id: 'name', header: 'Name', cell: ({ IndexName }) => IndexName },
        {
          id: 'status',
          header: 'Status',
          cell: ({ IndexStatus = 'ACTIVE' }) => <State>{IndexStatus}</State>,
        },
        { id: 'kind', header: 'Type', cell: ({ kind }) => kind },
        {
          id: 'partition',
          header: 'Partition key',
          cell: (index) => keyText(item, indexKeys(index).partition),
        },
        { id: 'sort', header: 'Sort key', cell: (index) => keyText(item, indexKeys(index).sort) },
        {
          id: 'projection',
          header: 'Projected attributes',
          cell: ({ Projection }) => projections[Projection?.ProjectionType ?? 'ALL'],
        },
      ]}
    />
  );
}

function Recovery({ name }: { name: string }) {
  const query = dynamodb.useCall('DescribeContinuousBackups', { TableName: name });
  return (
    <Load query={query} what="backup setting">
      {({ ContinuousBackupsDescription }) => {
        const on =
          ContinuousBackupsDescription?.PointInTimeRecoveryDescription
            ?.PointInTimeRecoveryStatus === 'ENABLED';
        return (
          <Settings
            title="Point-in-time recovery (PITR)"
            items={[{ label: 'Status', value: on ? 'On' : 'Off' }]}
            actions={
              <dynamodb.Confirm
                button={on ? 'Turn off' : 'Turn on'}
                title={`Turn ${on ? 'off' : 'on'} point-in-time recovery?`}
                commands={[
                  dynamodb.command('UpdateContinuousBackups', {
                    TableName: name,
                    PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: !on },
                  }),
                ]}
                success={`Successfully turned ${on ? 'off' : 'on'} point-in-time recovery.`}
              >
                {on
                  ? 'The table can no longer be restored to an earlier moment.'
                  : 'AWS then keeps continuous backups. AWSome cannot restore them.'}
              </dynamodb.Confirm>
            }
          />
        );
      }}
    </Load>
  );
}

function Stream({ item }: { item: Table }) {
  const { TableName, StreamSpecification: stream } = item;
  const on = stream?.StreamEnabled === true;
  return (
    <Settings
      title="DynamoDB stream details"
      items={[
        { label: 'Stream status', value: on ? 'On' : 'Off' },
        {
          label: 'View type',
          value: on && stream.StreamViewType ? streamViews[stream.StreamViewType] : '-',
        },
        { label: 'Latest stream ARN', value: item.LatestStreamArn ?? '-' },
      ]}
      actions={
        on ? (
          <dynamodb.Confirm
            button="Turn off"
            title="Turn off the stream?"
            commands={[
              dynamodb.command('UpdateTable', {
                TableName,
                StreamSpecification: { StreamEnabled: false },
              }),
            ]}
            success="Successfully turned off the stream."
          >
            Changes of items are no longer written to the stream, and triggers on it get nothing.
          </dynamodb.Confirm>
        ) : (
          <EditButton href={`${pathOf(tables, item)}/stream`}>Turn on</EditButton>
        )
      }
    />
  );
}

export const useTableTags = (ResourceArn: string) =>
  dynamodb.useCall('ListTagsOfResource', { ResourceArn });
const Tags = ({ item }: { item: Table }) => (
  <Load query={useTableTags(item.TableArn)} what="tags">
    {({ Tags: tags = [] }) => tagsTab(tags, pathOf(tables, item)).content}
  </Load>
);
