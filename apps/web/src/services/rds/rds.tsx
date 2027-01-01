import {
  engines,
  rdsInputs,
  type DbInstance,
  type DbSnapshot,
  type RdsOutputs,
} from '@awsome/shared';
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard';
import { useSystemConfig } from '../../api.ts';
import { serviceApi } from '../../aws.tsx';
import { EditButton, tagsTab } from '../../Detail.tsx';
import { Stack } from '../../fields.tsx';
import { formatDate } from '../../format.ts';
import { pathOf, type Kind } from '../../kind.tsx';
import { Load } from '../../Load.tsx';
import { PageLink } from '../../PageLink.tsx';
import { ResourceTable } from '../../ResourceTable.tsx';
import { Settings } from '../../Settings.tsx';
import { State } from '../../State.tsx';

export const rds = serviceApi<RdsOutputs>()({
  service: 'rds',
  inputs: rdsInputs,
  next: ['Marker', 'Marker'],
});
export const engineName = (engine: string) =>
  engine in engines ? engines[engine as keyof typeof engines].name : engine;
const settled = ['available', 'stopped', 'failed'];
const yes = (on: boolean | undefined) => (on ? 'Yes' : 'No');

const change = (
  one: DbInstance | undefined,
  text: 'Stop' | 'Start' | 'Reboot',
  needs: string,
  explanation: string,
) => ({
  text,
  disabled: one?.DBInstanceStatus !== needs,
  disabledReason:
    one && one.DBInstanceStatus !== needs ? `The database must be ${needs}.` : undefined,
  dialog: (onClose: () => void) => (
    <rds.Confirm
      onClose={onClose}
      button={text}
      title={`${text} database?`}
      commands={[
        rds.command(`${text}DBInstance`, { DBInstanceIdentifier: one!.DBInstanceIdentifier }),
      ]}
      success={`Successfully requested to ${text.toLowerCase()} ${one!.DBInstanceIdentifier}.`}
    >
      <b>{one!.DBInstanceIdentifier}</b> {explanation}
    </rds.Confirm>
  ),
});

export const databases: Kind<DbInstance> = {
  path: '/rds/databases',
  title: 'Databases',
  description: 'A DB instance runs one database server.',
  singular: 'database',
  plural: 'databases',
  useRunner: rds.useRunner,
  useList: () =>
    rds.useAll('DescribeDBInstances', {}, (page) => page.DBInstances, {
      poll: (all) => all.some(({ DBInstanceStatus }) => !settled.includes(DBInstanceStatus)),
    }),
  keyOf: ({ DBInstanceIdentifier }) => DBInstanceIdentifier,
  arn: ({ DBInstanceArn }) => DBInstanceArn,
  create: { href: '/rds/create-database' },
  pages: [
    ['Modify', 'modify'],
    ['Take snapshot', 'snapshot'],
    ['Manage tags', 'tags'],
  ],
  actions: (one) => [
    change(one, 'Stop', 'available', 'accepts no connections until it is started again.'),
    change(one, 'Start', 'stopped', 'accepts connections again.'),
    change(one, 'Reboot', 'available', 'is unavailable for a moment.'),
    {
      text: 'Delete',
      disabled: !one,
      disabledReason: one?.DeletionProtection ? 'Turn off deletion protection first.' : undefined,
      href: one ? `${pathOf(databases, one)}/delete` : '',
    },
  ],
  columns: [
    {
      id: 'status',
      header: 'Status',
      cell: ({ DBInstanceStatus }) => <State>{DBInstanceStatus}</State>,
    },
    {
      id: 'engine',
      header: 'Engine',
      cell: ({ Engine }) => engineName(Engine),
      sortingField: 'Engine',
    },
    {
      id: 'size',
      header: 'Size',
      cell: ({ DBInstanceClass }) => DBInstanceClass,
      sortingField: 'DBInstanceClass',
    },
    { id: 'zone', header: 'Region & AZ', cell: ({ AvailabilityZone }) => AvailabilityZone ?? '-' },
  ],
  summary: (item) => [
    { label: 'DB identifier', value: item.DBInstanceIdentifier },
    { label: 'Status', value: <State>{item.DBInstanceStatus}</State> },
    { label: 'Engine', value: `${engineName(item.Engine)} ${item.EngineVersion ?? ''}` },
    { label: 'Class', value: item.DBInstanceClass },
    { label: 'Region & AZ', value: item.AvailabilityZone ?? '-' },
    { label: 'Created', value: formatDate(item.InstanceCreateTime) },
  ],
  tabs: (item) => {
    const path = pathOf(databases, item);
    return [
      { id: 'connectivity', label: 'Connectivity & security', content: <Access item={item} /> },
      {
        id: 'configuration',
        label: 'Configuration',
        content: (
          <Settings
            title="Instance"
            edit={`${path}/modify`}
            items={[
              { label: 'Master username', value: item.MasterUsername ?? '-' },
              { label: 'DB name', value: item.DBName ?? '-' },
              { label: 'Instance class', value: item.DBInstanceClass },
              { label: 'Storage', value: `${item.AllocatedStorage} GiB` },
              { label: 'Storage type', value: item.StorageType ?? '-' },
              { label: 'Encryption', value: item.StorageEncrypted ? 'Enabled' : 'Not enabled' },
              { label: 'Multi-AZ', value: yes(item.MultiAZ) },
              {
                label: 'Deletion protection',
                value: item.DeletionProtection ? 'Enabled' : 'Disabled',
              },
              {
                label: 'Parameter group',
                value:
                  item.DBParameterGroups?.map((one) => one.DBParameterGroupName).join(', ') || '-',
              },
            ]}
          />
        ),
      },
      {
        id: 'backups',
        label: 'Maintenance & backups',
        content: (
          <Stack>
            <Settings
              title="Maintenance and backup"
              edit={`${path}/modify`}
              items={[
                {
                  label: 'Automated backups',
                  value: item.BackupRetentionPeriod
                    ? `Enabled (${item.BackupRetentionPeriod} days)`
                    : 'Disabled',
                },
                { label: 'Backup window', value: item.PreferredBackupWindow ?? '-' },
                { label: 'Maintenance window', value: item.PreferredMaintenanceWindow ?? '-' },
                {
                  label: 'Auto minor version upgrade',
                  value: item.AutoMinorVersionUpgrade ? 'Enabled' : 'Disabled',
                },
              ]}
            />
            <Snapshots item={item} path={path} />
          </Stack>
        ),
      },
      { id: 'tags', label: 'Tags', content: <Tags arn={item.DBInstanceArn} path={path} /> },
    ];
  },
};

function Access({ item }: { item: DbInstance }) {
  const { Address, Port } = item.Endpoint ?? {};
  const emulator = useSystemConfig().data?.endpoint;
  // The endpoint is an address inside Docker. The emulator's own host publishes the same port.
  const host = emulator && new URL(emulator).hostname;
  const client =
    item.Engine === 'postgres'
      ? `psql -h ${host} -p ${Port} -U ${item.MasterUsername} -d ${item.DBName ?? 'postgres'}`
      : `mysql -h ${host} -P ${Port} --protocol=tcp -u ${item.MasterUsername} -p ${item.DBName ?? ''}`.trim();
  return (
    <Settings
      title="Connectivity & security"
      items={[
        { label: 'Endpoint', value: Address ?? '-' },
        { label: 'Port', value: Port ?? '-' },
        ...(host && Port
          ? [
              {
                label: 'Connect from this computer',
                value: (
                  <CopyToClipboard
                    variant="inline"
                    textToCopy={client}
                    textToDisplay={client}
                    copySuccessText="Command copied"
                    copyErrorText="The command could not be copied"
                  />
                ),
              },
            ]
          : []),
        { label: 'Publicly accessible', value: yes(item.PubliclyAccessible) },
        { label: 'VPC', value: item.DBSubnetGroup?.VpcId ?? '-' },
        { label: 'Subnet group', value: item.DBSubnetGroup?.DBSubnetGroupName ?? '-' },
        {
          label: 'VPC security groups',
          value:
            item.VpcSecurityGroups?.map(({ VpcSecurityGroupId: id }) => (
              <PageLink key={id} href={`/vpc/security-groups/${id}`}>
                {id}
              </PageLink>
            )) ?? '-',
        },
      ]}
    />
  );
}

export const useInstanceTags = (ResourceName: string) =>
  rds.useCall('ListTagsForResource', { ResourceName });
const Tags = ({ arn, path }: { arn: string; path: string }) => (
  <Load query={useInstanceTags(arn)} what="tags">
    {({ TagList = [] }) => tagsTab(TagList, path).content}
  </Load>
);

const useSnapshots = () =>
  rds.useAll('DescribeDBSnapshots', {}, (page) => page.DBSnapshots, {
    poll: (all) => all.some(({ Status }) => Status === 'creating'),
  });
function Snapshots({ item, path }: { item: DbInstance; path: string }) {
  const query = useSnapshots();
  const own = query.data?.filter((one) => one.DBInstanceIdentifier === item.DBInstanceIdentifier);
  return (
    <ResourceTable<DbSnapshot>
      id="rds.instance.snapshots"
      title="Snapshots"
      singular="snapshot"
      plural="snapshots"
      query={{ ...query, data: own } as typeof query}
      keyOf={snapshots.keyOf}
      nameOf={snapshots.keyOf}
      actions={() => <EditButton href={`${path}/snapshot`}>Take snapshot</EditButton>}
      columns={[
        {
          id: 'name',
          header: 'Snapshot name',
          cell: (one) => <PageLink href={pathOf(snapshots, one)}>{snapshots.keyOf(one)}</PageLink>,
        },
        { id: 'status', header: 'Status', cell: ({ Status }) => <State>{Status}</State> },
        {
          id: 'created',
          header: 'Snapshot creation time',
          cell: ({ SnapshotCreateTime }) => formatDate(SnapshotCreateTime),
        },
      ]}
    />
  );
}

export const snapshots: Kind<DbSnapshot> = {
  path: '/rds/snapshots',
  title: 'Snapshots',
  description: 'A snapshot keeps the data of a database at one moment.',
  singular: 'snapshot',
  plural: 'snapshots',
  useRunner: rds.useRunner,
  useList: useSnapshots,
  keyOf: ({ DBSnapshotIdentifier }) => DBSnapshotIdentifier,
  arn: ({ DBSnapshotArn }) => DBSnapshotArn,
  pages: [['Restore snapshot', 'restore']],
  whyNotDelete: ({ SnapshotType }) =>
    SnapshotType === 'automated' ? 'Automated snapshots go with their database.' : undefined,
  remove: ({ DBSnapshotIdentifier }) => [
    {
      ...rds.command('DeleteDBSnapshot', { DBSnapshotIdentifier }),
      text: `Delete snapshot ${DBSnapshotIdentifier}`,
    },
  ],
  columns: [
    { id: 'status', header: 'Status', cell: ({ Status }) => <State>{Status}</State> },
    {
      id: 'database',
      header: 'DB instance',
      cell: ({ DBInstanceIdentifier }) => DBInstanceIdentifier,
      sortingField: 'DBInstanceIdentifier',
    },
    { id: 'type', header: 'Type', cell: ({ SnapshotType }) => SnapshotType ?? '-' },
    { id: 'engine', header: 'Engine', cell: ({ Engine }) => engineName(Engine) },
    {
      id: 'created',
      header: 'Snapshot creation time',
      cell: ({ SnapshotCreateTime }) => formatDate(SnapshotCreateTime),
      sortingField: 'SnapshotCreateTime',
    },
  ],
  summary: (item) => [
    { label: 'Status', value: <State>{item.Status}</State> },
    { label: 'DB instance', value: item.DBInstanceIdentifier },
    { label: 'Type', value: item.SnapshotType ?? '-' },
    { label: 'Engine', value: `${engineName(item.Engine)} ${item.EngineVersion ?? ''}` },
    { label: 'Storage', value: `${item.AllocatedStorage ?? '-'} GiB` },
    { label: 'Encrypted', value: yes(item.Encrypted) },
    { label: 'Master username', value: item.MasterUsername ?? '-' },
    { label: 'Snapshot creation time', value: formatDate(item.SnapshotCreateTime) },
  ],
  tabs: () => [],
};
