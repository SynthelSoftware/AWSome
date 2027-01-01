import { engines, type DbInstance, type DbSnapshot, type Engine } from '@awsome/shared';
import Alert from '@cloudscape-design/components/alert';
import FormField from '@cloudscape-design/components/form-field';
import Header from '@cloudscape-design/components/header';
import RadioGroup from '@cloudscape-design/components/radio-group';
import { useState } from 'react';
import {
  Check,
  MultiField,
  SelectField,
  Stack,
  TextField,
  toNumber,
  useTags,
} from '../../fields.tsx';
import { KindEdit, TagsForm } from '../../kind.tsx';
import { Load } from '../../Load.tsx';
import { label, useInVpc } from '../vpc/ec2.ts';
import { databases, rds, snapshots, useInstanceTags } from './rds.tsx';

const { command, Form } = rds;
const nothing = 'Nothing has changed.';

/** "8.0.9" before "8.0.36". */
const byVersion = new Intl.Collator('en', { numeric: true });
const useVersions = (Engine: Engine) => {
  const query = rds.useAll('DescribeDBEngineVersions', { Engine }, (page) => page.DBEngineVersions);
  const versions = (query.data ?? []).map(({ EngineVersion }) => EngineVersion);
  return { ...query, versions: versions.sort(byVersion.compare).reverse() };
};
const useClasses = (Engine: Engine, enabled = true) => {
  const query = rds.useAll(
    'DescribeOrderableDBInstanceOptions',
    { Engine },
    (page) => page.OrderableDBInstanceOptions,
    { enabled },
  );
  const names = new Set((query.data ?? []).map(({ DBInstanceClass }) => DBInstanceClass));
  return { ...query, options: [...names].sort(byVersion.compare).map((value) => ({ value })) };
};
const engineOptions = (Object.keys(engines) as Engine[]).map((value) => ({
  value,
  label: engines[value].name,
}));
const isEngine = (engine: string): engine is Engine => engine in engines;

interface PasswordProps {
  title: string;
  value: string;
  repeated: string;
  onChange: (value: string) => void;
  onRepeat: (value: string) => void;
  error: string | undefined;
}
const mismatch = 'The passwords do not match.';
const PasswordFields = ({ title, error, ...props }: PasswordProps) => (
  <>
    <TextField
      title={title}
      password
      value={props.value}
      onChange={props.onChange}
      constraint={'At least 8 printable ASCII characters. Not / " @ or spaces.'}
      error={error === mismatch ? undefined : error}
    />
    <TextField
      title="Confirm master password"
      password
      value={props.repeated}
      onChange={props.onRepeat}
      error={error === mismatch ? error : undefined}
    />
  </>
);

export function CreateDatabase() {
  const [engine, setEngine] = useState<Engine>('mysql');
  const versions = useVersions(engine);
  const [chosenVersion, setVersion] = useState<string>();
  const version = chosenVersion ?? versions.versions[0] ?? '';
  const classes = useClasses(engine);
  const [chosenClass, setClass] = useState<string>();
  const smallest = classes.options.find(({ value }) => value === 'db.t4g.micro');
  const instanceClass = chosenClass ?? (smallest ?? classes.options[0])?.value ?? '';
  const [name, setName] = useState('');
  const [username, setUsername] = useState<string>();
  const [password, setPassword] = useState('');
  const [repeated, setRepeated] = useState('');
  const [storageType, setStorageType] = useState<'gp2' | 'gp3'>('gp3');
  const [storage, setStorage] = useState('20');
  const [subnetGroup, setSubnetGroup] = useState<string>();
  const [groups, setGroups] = useState<string[]>([]);
  const [isPublic, setPublic] = useState(false);
  const [database, setDatabase] = useState('');
  const [days, setDays] = useState('7');
  const [encrypted, setEncrypted] = useState(true);
  const [isProtected, setProtected] = useState(false);
  const { tags, field: tagsField } = useTags();
  const subnetGroups = rds.useAll('DescribeDBSubnetGroups', {}, (page) => page.DBSubnetGroups);
  const network =
    subnetGroups.data?.find((one) => one.DBSubnetGroupName === subnetGroup) ??
    subnetGroups.data?.[0];
  const securityGroups = useInVpc('securityGroup', network?.VpcId);
  return (
    <Form
      title="Create database"
      submitText="Create database"
      commands={
        password.length >= 8 && password !== repeated
          ? mismatch
          : [
              command('CreateDBInstance', {
                DBInstanceIdentifier: name,
                Engine: engine,
                EngineVersion: version,
                DBInstanceClass: instanceClass,
                AllocatedStorage: toNumber(storage),
                StorageType: storageType,
                StorageEncrypted: encrypted,
                MasterUsername: username ?? engines[engine].username,
                MasterUserPassword: password,
                ...(database && { DBName: database }),
                ...(network && { DBSubnetGroupName: network.DBSubnetGroupName }),
                ...(groups.length && { VpcSecurityGroupIds: groups }),
                PubliclyAccessible: isPublic,
                BackupRetentionPeriod: toNumber(days),
                DeletionProtection: isProtected,
                ...(tags.length && { Tags: tags }),
              }),
            ]
      }
      success={`Creating database ${name}.`}
      returnTo="/rds/databases"
    >
      {(error, field) => {
        const about = (input: string) => (field === input ? error : undefined);
        return (
          <Stack>
            <Header variant="h2">Engine options</Header>
            <FormField label="Engine type">
              <RadioGroup
                value={engine}
                onChange={({ detail }) => {
                  setEngine(detail.value as Engine);
                  setVersion(undefined);
                  setClass(undefined);
                }}
                items={engineOptions}
              />
            </FormField>
            <SelectField
              title="Engine version"
              query={versions}
              options={versions.versions.map((value) => ({ value }))}
              value={version}
              onChange={setVersion}
              error={about('EngineVersion')}
            />
            <Header variant="h2">Settings</Header>
            <TextField
              title="DB instance identifier"
              value={name}
              onChange={setName}
              constraint="Up to 63 letters, numbers and hyphens. It starts with a letter."
              error={about('DBInstanceIdentifier')}
            />
            <TextField
              title="Master username"
              value={username ?? engines[engine].username}
              onChange={setUsername}
              constraint="Up to 16 letters, numbers and underscores. It starts with a letter."
              error={about('MasterUsername')}
            />
            <PasswordFields
              title="Master password"
              value={password}
              repeated={repeated}
              onChange={setPassword}
              onRepeat={setRepeated}
              error={error === mismatch ? error : about('MasterUserPassword')}
            />
            <Header variant="h2">Instance configuration</Header>
            <SelectField
              title="DB instance class"
              query={classes}
              options={classes.options}
              value={instanceClass}
              onChange={setClass}
              error={about('DBInstanceClass')}
            />
            <Header variant="h2">Storage</Header>
            <SelectField
              title="Storage type"
              options={[
                { value: 'gp2', label: 'General Purpose SSD (gp2)' },
                { value: 'gp3', label: 'General Purpose SSD (gp3)' },
              ]}
              value={storageType}
              onChange={setStorageType}
            />
            <TextField
              title="Allocated storage (GiB)"
              number
              value={storage}
              onChange={setStorage}
              constraint="From 20 to 65,536 GiB."
              error={about('AllocatedStorage')}
            />
            <Header variant="h2">Connectivity</Header>
            <SelectField
              title="DB subnet group"
              query={subnetGroups}
              options={(subnetGroups.data ?? []).map(({ DBSubnetGroupName, VpcId }) => ({
                value: DBSubnetGroupName,
                ...(VpcId && { description: VpcId }),
              }))}
              value={network?.DBSubnetGroupName ?? ''}
              onChange={(value: string) => {
                setSubnetGroup(value);
                setGroups([]);
              }}
            />
            <FormField label="Public access">
              <RadioGroup
                value={isPublic ? 'yes' : 'no'}
                onChange={({ detail }) => setPublic(detail.value === 'yes')}
                items={[
                  { value: 'yes', label: 'Yes' },
                  { value: 'no', label: 'No' },
                ]}
              />
            </FormField>
            <MultiField
              title="VPC security groups - optional"
              query={securityGroups}
              options={(securityGroups.data ?? []).map((one) => ({
                value: one.Id,
                label: label(one),
              }))}
              value={groups}
              onChange={setGroups}
              constraint="The default security group of the VPC when empty."
            />
            <Header variant="h2">Additional configuration</Header>
            <TextField
              title="Initial database name - optional"
              value={database}
              onChange={setDatabase}
              error={about('DBName')}
            />
            <TextField
              title="Backup retention period (days)"
              number
              value={days}
              onChange={setDays}
              constraint="From 0, which turns automated backups off, to 35."
              error={about('BackupRetentionPeriod')}
            />
            <Check checked={encrypted} onChange={setEncrypted}>
              Enable encryption
            </Check>
            <Check
              checked={isProtected}
              onChange={setProtected}
              description="The database cannot be deleted by accident."
            >
              Enable deletion protection
            </Check>
            {tagsField(about('Tags'))}
          </Stack>
        );
      }}
    </Form>
  );
}

interface FormProps {
  item: DbInstance;
  returnTo: string;
}
export const ModifyDatabase = () => (
  <KindEdit kind={databases}>
    {(item, returnTo) => <ModifyForm item={item} returnTo={returnTo} />}
  </KindEdit>
);
function ModifyForm({ item, returnTo }: FormProps) {
  const known = isEngine(item.Engine);
  const classes = useClasses(known ? (item.Engine as Engine) : 'mysql', known);
  const [instanceClass, setClass] = useState(item.DBInstanceClass);
  const [storage, setStorage] = useState(String(item.AllocatedStorage));
  const [days, setDays] = useState(String(item.BackupRetentionPeriod ?? 0));
  const [isProtected, setProtected] = useState(item.DeletionProtection ?? false);
  const [password, setPassword] = useState('');
  const [repeated, setRepeated] = useState('');
  const changes = {
    ...(instanceClass !== item.DBInstanceClass && { DBInstanceClass: instanceClass }),
    ...(toNumber(storage) !== item.AllocatedStorage && { AllocatedStorage: toNumber(storage) }),
    ...(toNumber(days) !== (item.BackupRetentionPeriod ?? 0) && {
      BackupRetentionPeriod: toNumber(days),
    }),
    ...(isProtected !== (item.DeletionProtection ?? false) && { DeletionProtection: isProtected }),
    ...(password && { MasterUserPassword: password }),
  };
  const shrinks = toNumber(storage) < item.AllocatedStorage;
  return (
    <Form
      title="Modify DB instance"
      description={`${item.DBInstanceIdentifier}. Changes are applied immediately.`}
      submitText="Modify DB instance"
      commands={
        password !== repeated
          ? mismatch
          : shrinks
            ? 'The storage of a database can only grow.'
            : Object.keys(changes).length
              ? [
                  command('ModifyDBInstance', {
                    DBInstanceIdentifier: item.DBInstanceIdentifier,
                    ...changes,
                    ApplyImmediately: true,
                  }),
                ]
              : nothing
      }
      success={`Successfully modified ${item.DBInstanceIdentifier}.`}
      returnTo={`${returnTo}?tab=configuration`}
    >
      {(error, field) => (
        <Stack>
          <SelectField
            title="DB instance class"
            query={classes}
            options={
              classes.options.some(({ value }) => value === item.DBInstanceClass)
                ? classes.options
                : [{ value: item.DBInstanceClass }, ...classes.options]
            }
            value={instanceClass}
            onChange={setClass}
          />
          <TextField
            title="Allocated storage (GiB)"
            number
            value={storage}
            onChange={setStorage}
            constraint={`At least ${item.AllocatedStorage} GiB, because storage can only grow.`}
            error={field === 'AllocatedStorage' || shrinks ? error : undefined}
          />
          <PasswordFields
            title="New master password - optional"
            value={password}
            repeated={repeated}
            onChange={setPassword}
            onRepeat={setRepeated}
            error={error === mismatch || field === 'MasterUserPassword' ? error : undefined}
          />
          <TextField
            title="Backup retention period (days)"
            number
            value={days}
            onChange={setDays}
            error={field === 'BackupRetentionPeriod' || error === nothing ? error : undefined}
          />
          <Check checked={isProtected} onChange={setProtected}>
            Enable deletion protection
          </Check>
        </Stack>
      )}
    </Form>
  );
}

export const DeleteDatabase = () => (
  <KindEdit kind={databases}>
    {(item, returnTo) => <DeleteForm item={item} returnTo={returnTo} />}
  </KindEdit>
);
function DeleteForm({ item, returnTo }: FormProps) {
  const [keeps, setKeeps] = useState(true);
  const [snapshot, setSnapshot] = useState(`${item.DBInstanceIdentifier}-final-snapshot`);
  const [acknowledged, setAcknowledged] = useState(false);
  const [typed, setTyped] = useState('');
  const needsAcknowledgement = !keeps && !acknowledged;
  return (
    <Form
      title={`Delete ${item.DBInstanceIdentifier}?`}
      submitText="Delete"
      commands={
        needsAcknowledgement
          ? 'Acknowledge that the data is lost.'
          : typed.trim() !== 'delete me'
            ? 'Type "delete me" to confirm.'
            : [
                // Not the final snapshot of the deletion itself, which Floci accepts but never takes.
                // When the snapshot fails, the database is not deleted.
                ...(keeps
                  ? [
                      command('CreateDBSnapshot', {
                        DBInstanceIdentifier: item.DBInstanceIdentifier,
                        DBSnapshotIdentifier: snapshot,
                      }),
                    ]
                  : []),
                command('DeleteDBInstance', {
                  DBInstanceIdentifier: item.DBInstanceIdentifier,
                  SkipFinalSnapshot: true,
                }),
              ]
      }
      success={`Deleting database ${item.DBInstanceIdentifier}.`}
      returnTo="/rds/databases"
      cancelTo={returnTo}
    >
      {(error, field) => (
        <Stack>
          <Alert type="warning">
            The database and its automated backups are deleted. This cannot be undone.
          </Alert>
          <Check checked={keeps} onChange={setKeeps}>
            Create final snapshot
          </Check>
          {keeps ? (
            <TextField
              title="Final snapshot name"
              value={snapshot}
              onChange={setSnapshot}
              error={field === 'DBSnapshotIdentifier' ? error : undefined}
            />
          ) : (
            <FormField errorText={needsAcknowledgement ? error : undefined}>
              <Check checked={acknowledged} onChange={setAcknowledged}>
                I acknowledge that the data cannot be recovered.
              </Check>
            </FormField>
          )}
          <TextField
            title="To confirm deletion, type delete me"
            value={typed}
            onChange={setTyped}
            placeholder="delete me"
            error={!needsAcknowledgement && field === undefined ? error : undefined}
          />
        </Stack>
      )}
    </Form>
  );
}

export const TakeSnapshot = () => (
  <KindEdit kind={databases}>
    {(item, returnTo) => <SnapshotForm item={item} returnTo={returnTo} />}
  </KindEdit>
);
function SnapshotForm({ item, returnTo }: FormProps) {
  const [name, setName] = useState('');
  return (
    <Form
      title="Take DB snapshot"
      description={`Of database ${item.DBInstanceIdentifier}`}
      submitText="Take snapshot"
      commands={[
        command('CreateDBSnapshot', {
          DBInstanceIdentifier: item.DBInstanceIdentifier,
          DBSnapshotIdentifier: name,
        }),
      ]}
      success={`Taking snapshot ${name}.`}
      returnTo="/rds/snapshots"
      cancelTo={returnTo}
    >
      {(error) => <TextField title="Snapshot name" value={name} onChange={setName} error={error} />}
    </Form>
  );
}

export const RestoreSnapshot = () => (
  <KindEdit kind={snapshots}>
    {(item, returnTo) => <RestoreForm item={item} returnTo={returnTo} />}
  </KindEdit>
);
function RestoreForm({ item, returnTo }: { item: DbSnapshot; returnTo: string }) {
  const known = isEngine(item.Engine);
  const classes = useClasses(known ? (item.Engine as Engine) : 'mysql', known);
  const [name, setName] = useState('');
  const [chosen, setClass] = useState<string>();
  const smallest = classes.options.find(({ value }) => value === 'db.t4g.micro');
  const instanceClass = chosen ?? (smallest ?? classes.options[0])?.value ?? '';
  return (
    <Form
      title="Restore snapshot"
      description={`Makes a new database from ${item.DBSnapshotIdentifier}.`}
      submitText="Restore DB instance"
      commands={[
        command('RestoreDBInstanceFromDBSnapshot', {
          DBInstanceIdentifier: name,
          DBSnapshotIdentifier: item.DBSnapshotIdentifier,
          DBInstanceClass: instanceClass,
        }),
      ]}
      success={`Restoring database ${name}.`}
      returnTo="/rds/databases"
      cancelTo={returnTo}
    >
      {(error, field) => (
        <Stack>
          <TextField
            title="DB instance identifier"
            value={name}
            onChange={setName}
            error={field === 'DBInstanceIdentifier' ? error : undefined}
          />
          <SelectField
            title="DB instance class"
            query={classes}
            options={classes.options}
            value={instanceClass}
            onChange={setClass}
            error={field === 'DBInstanceClass' ? error : undefined}
          />
        </Stack>
      )}
    </Form>
  );
}

export const DatabaseTags = () => (
  <KindEdit kind={databases}>
    {(item, returnTo) => <DatabaseTagsForm item={item} returnTo={returnTo} />}
  </KindEdit>
);
function DatabaseTagsForm({ item, returnTo }: FormProps) {
  const runner = rds.useRunner();
  const ResourceName = item.DBInstanceArn;
  return (
    <Load query={useInstanceTags(ResourceName)} what="tags" fresh>
      {({ TagList = [] }) => (
        <TagsForm
          runner={runner}
          name={item.DBInstanceIdentifier}
          tags={TagList}
          returnTo={returnTo}
          save={(changed, TagKeys) => [
            ...(TagKeys.length
              ? [command('RemoveTagsFromResource', { ResourceName, TagKeys })]
              : []),
            ...(changed.length
              ? [command('AddTagsToResource', { ResourceName, Tags: changed })]
              : []),
          ]}
        />
      )}
    </Load>
  );
}
