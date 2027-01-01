import type { DynamodbInput, KeyElement, Table } from '@awsome/shared';
import Button from '@cloudscape-design/components/button';
import Container from '@cloudscape-design/components/container';
import FormField from '@cloudscape-design/components/form-field';
import Header from '@cloudscape-design/components/header';
import RadioGroup from '@cloudscape-design/components/radio-group';
import SpaceBetween from '@cloudscape-design/components/space-between';
import { useState } from 'react';
import { Check, SelectField, Stack, TextField, toNumber, useTags } from '../../fields.tsx';
import { KindEdit, TagsForm } from '../../kind.tsx';
import { Load } from '../../Load.tsx';
import {
  classes,
  dynamodb,
  modeOf,
  modes,
  streamViews,
  tables,
  useTableTags,
  useTimeToLive,
} from './dynamodb.tsx';
import { keyTypes, typeOf, type KeyType } from './items.ts';

const { command, Form } = dynamodb;
const nothing = 'Nothing has changed.';
type Mode = keyof typeof modes;
type Class = keyof typeof classes;
const optionsOf = <Value extends string>(table: Record<Value, string>) =>
  (Object.entries(table) as [Value, string][]).map(([value, label]) => ({ value, label }));

interface Keys {
  partition: string;
  partitionType: KeyType;
  sort: string;
  sortType: KeyType;
}
const noKeys: Keys = { partition: '', partitionType: 'S', sort: '', sortType: 'S' };
const schemaOf = ({ partition, sort }: Keys): KeyElement[] => [
  { AttributeName: partition, KeyType: 'HASH' },
  ...(sort ? [{ AttributeName: sort, KeyType: 'RANGE' as const }] : []),
];
/** One definition for each key attribute of a table and its indexes. */
function definitionsOf(all: Keys[]) {
  const types = new Map<string, KeyType>();
  for (const { partition, partitionType, sort, sortType } of all) {
    for (const [name, type] of [
      [partition, partitionType],
      [sort, sortType],
    ] as const) {
      if (!name) continue;
      if ((types.get(name) ?? type) !== type) return `The key ${name} must have one type.`;
      types.set(name, type);
    }
  }
  return [...types].map(([AttributeName, AttributeType]) => ({ AttributeName, AttributeType }));
}

interface KeyFieldsProps {
  keys: Keys;
  onChange: (keys: Keys) => void;
  error?: string | undefined;
}
function KeyFields({ keys, onChange, error }: KeyFieldsProps) {
  const row = (title: string, name: 'partition' | 'sort', problem?: string) => (
    <SpaceBetween direction="horizontal" size="s">
      <TextField
        title={title}
        value={keys[name]}
        onChange={(text) => onChange({ ...keys, [name]: text })}
        error={problem}
      />
      <SelectField
        title={`Type of the ${name} key`}
        options={optionsOf(keyTypes)}
        value={keys[`${name}Type`]}
        onChange={(type) => onChange({ ...keys, [`${name}Type`]: type })}
      />
    </SpaceBetween>
  );
  return (
    <>
      {row('Partition key', 'partition', error)}
      {row('Sort key - optional', 'sort')}
    </>
  );
}

const defaultUnits = { read: '5', write: '5' };
const throughput = ({ read, write }: typeof defaultUnits) => ({
  ReadCapacityUnits: toNumber(read),
  WriteCapacityUnits: toNumber(write),
});
interface CapacityProps {
  mode: Mode;
  onMode: (mode: Mode) => void;
  units: typeof defaultUnits;
  onUnits: (units: typeof defaultUnits) => void;
  error?: string | undefined;
}
const Capacity = ({ mode, onMode, units, onUnits, error }: CapacityProps) => (
  <>
    <FormField label="Capacity mode">
      <RadioGroup
        value={mode}
        onChange={({ detail }) => onMode(detail.value as Mode)}
        items={optionsOf(modes)}
      />
    </FormField>
    {mode === 'PROVISIONED' && (
      <SpaceBetween direction="horizontal" size="s">
        <TextField
          title="Read capacity units"
          number
          value={units.read}
          onChange={(read) => onUnits({ ...units, read })}
          error={error}
        />
        <TextField
          title="Write capacity units"
          number
          value={units.write}
          onChange={(write) => onUnits({ ...units, write })}
        />
      </SpaceBetween>
    )}
  </>
);

interface NewIndex {
  kind: 'Global' | 'Local';
  name: string;
  keys: Keys;
  projection: 'ALL' | 'KEYS_ONLY';
}
const projections = { ALL: 'All', KEYS_ONLY: 'Only keys' } as const;
const indexInput = ({ name, keys, projection }: NewIndex) => ({
  IndexName: name || [keys.partition, keys.sort, 'index'].filter(Boolean).join('-'),
  KeySchema: schemaOf(keys),
  Projection: { ProjectionType: projection },
});
function IndexFields({
  index,
  onChange,
  error,
}: {
  index: NewIndex;
  onChange: (index: NewIndex) => void;
  error?: string | undefined;
}) {
  return (
    <Stack>
      {index.kind === 'Global' ? (
        <KeyFields
          keys={index.keys}
          onChange={(keys) => onChange({ ...index, keys })}
          error={error}
        />
      ) : (
        <SpaceBetween direction="horizontal" size="s">
          <TextField
            title="Sort key"
            value={index.keys.sort}
            onChange={(sort) => onChange({ ...index, keys: { ...index.keys, sort } })}
          />
          <SelectField
            title="Type of the sort key"
            options={optionsOf(keyTypes)}
            value={index.keys.sortType}
            onChange={(sortType) => onChange({ ...index, keys: { ...index.keys, sortType } })}
          />
        </SpaceBetween>
      )}
      <TextField
        title="Index name"
        value={index.name}
        onChange={(name) => onChange({ ...index, name })}
        placeholder={indexInput({ ...index, name: '' }).IndexName}
        constraint="Made from the keys when left empty."
      />
      <SelectField
        title="Attribute projections"
        options={optionsOf(projections)}
        value={index.projection}
        onChange={(projection) => onChange({ ...index, projection })}
      />
    </Stack>
  );
}

export function CreateTable() {
  const [name, setName] = useState('');
  const [keys, setKeys] = useState(noKeys);
  const [settings, setSettings] = useState('default');
  const [tableClass, setTableClass] = useState<Class>('STANDARD');
  const [mode, setMode] = useState<Mode>('PAY_PER_REQUEST');
  const [units, setUnits] = useState(defaultUnits);
  const [indexes, setIndexes] = useState<NewIndex[]>([]);
  const [isProtected, setProtected] = useState(false);
  const { tags, field: tagsField } = useTags();
  const custom = settings === 'custom';
  const used = (custom ? indexes : []).map((index) =>
    // A local index has the partition key of its table.
    index.kind === 'Global'
      ? index
      : {
          ...index,
          keys: {
            ...index.keys,
            partition: keys.partition,
            partitionType: keys.partitionType,
          },
        },
  );
  const definitions = definitionsOf([keys, ...used.map((index) => index.keys)]);
  const provisioned = custom && mode === 'PROVISIONED';
  const globals = used.filter(({ kind }) => kind === 'Global').map(indexInput);
  const locals = used.filter(({ kind }) => kind === 'Local');
  const problem =
    typeof definitions === 'string'
      ? definitions
      : locals.some((index) => !index.keys.sort)
        ? 'Every local index needs a sort key.'
        : locals.length && !keys.sort
          ? 'Local indexes need a table with a sort key.'
          : undefined;
  return (
    <Form
      title="Create table"
      submitText="Create table"
      commands={
        problem ?? [
          command('CreateTable', {
            TableName: name,
            KeySchema: schemaOf(keys),
            AttributeDefinitions: definitions as Exclude<typeof definitions, string>,
            ...(globals.length && {
              GlobalSecondaryIndexes: globals.map((index) => ({
                ...index,
                ...(provisioned && { ProvisionedThroughput: throughput(units) }),
              })),
            }),
            ...(locals.length && { LocalSecondaryIndexes: locals.map(indexInput) }),
            BillingMode: custom ? mode : 'PAY_PER_REQUEST',
            ...(provisioned && { ProvisionedThroughput: throughput(units) }),
            TableClass: custom ? tableClass : 'STANDARD',
            DeletionProtectionEnabled: custom && isProtected,
            ...(tags.length && { Tags: tags }),
          }),
        ]
      }
      success={`Successfully created the table ${name}.`}
      returnTo="/dynamodb/tables"
    >
      {(error, field) => (
        <Stack>
          <Header variant="h2">Table details</Header>
          <TextField
            title="Table name"
            value={name}
            onChange={setName}
            constraint="Between 3 and 255 letters, numbers, underscores, hyphens and periods."
            error={field === 'TableName' ? error : undefined}
          />
          <KeyFields
            keys={keys}
            onChange={setKeys}
            error={field === 'KeySchema' ? error : undefined}
          />
          <FormField label="Table settings" errorText={problem && error}>
            <RadioGroup
              value={settings}
              onChange={({ detail }) => setSettings(detail.value)}
              items={[
                {
                  value: 'default',
                  label: 'Default settings',
                  description: 'On-demand capacity, no indexes. Most of it can be changed later.',
                },
                { value: 'custom', label: 'Customize settings' },
              ]}
            />
          </FormField>
          {custom && (
            <>
              <SelectField
                title="Table class"
                options={optionsOf(classes)}
                value={tableClass}
                onChange={setTableClass}
              />
              <Capacity
                mode={mode}
                onMode={setMode}
                units={units}
                onUnits={setUnits}
                error={field === 'ProvisionedThroughput' ? error : undefined}
              />
              <Header
                variant="h2"
                actions={
                  <SpaceBetween direction="horizontal" size="xs">
                    {(['Local', 'Global'] as const).map((kind) => (
                      <Button
                        key={kind}
                        formAction="none"
                        onClick={() =>
                          setIndexes([
                            ...indexes,
                            { kind, name: '', keys: noKeys, projection: 'ALL' },
                          ])
                        }
                      >
                        {`Create ${kind.toLowerCase()} index`}
                      </Button>
                    ))}
                  </SpaceBetween>
                }
              >
                Secondary indexes
              </Header>
              {indexes.map((index, position) => (
                <Container
                  key={position}
                  header={
                    <Header
                      variant="h3"
                      actions={
                        <Button
                          formAction="none"
                          ariaLabel={`Remove index ${position + 1}`}
                          onClick={() =>
                            setIndexes(indexes.filter((_, other) => other !== position))
                          }
                        >
                          Remove
                        </Button>
                      }
                    >
                      {`${index.kind} index ${position + 1}`}
                    </Header>
                  }
                >
                  <IndexFields
                    index={index}
                    onChange={(next) =>
                      setIndexes(indexes.map((old, other) => (other === position ? next : old)))
                    }
                    error={
                      field === `${index.kind}SecondaryIndexes` || field === 'AttributeDefinitions'
                        ? error
                        : undefined
                    }
                  />
                </Container>
              ))}
              <Check checked={isProtected} onChange={setProtected}>
                Turn on deletion protection
              </Check>
            </>
          )}
          {tagsField(field === 'Tags' ? error : undefined)}
        </Stack>
      )}
    </Form>
  );
}

interface FormProps {
  item: Table;
  returnTo: string;
}
export const EditTable = () => (
  <KindEdit kind={tables}>
    {(item, returnTo) => <TableForm item={item} returnTo={returnTo} />}
  </KindEdit>
);
function TableForm({ item, returnTo }: FormProps) {
  const { TableName } = item;
  const before = {
    mode: modeOf(item),
    tableClass: item.TableClassSummary?.TableClass ?? 'STANDARD',
    isProtected: item.DeletionProtectionEnabled ?? false,
    read: String(item.ProvisionedThroughput?.ReadCapacityUnits || 5),
    write: String(item.ProvisionedThroughput?.WriteCapacityUnits || 5),
  };
  const [mode, setMode] = useState<Mode>(before.mode);
  const [units, setUnits] = useState({ read: before.read, write: before.write });
  const [tableClass, setTableClass] = useState<Class>(before.tableClass);
  const [isProtected, setProtected] = useState(before.isProtected);
  const capacityChanged =
    mode !== before.mode ||
    (mode === 'PROVISIONED' && (units.read !== before.read || units.write !== before.write));
  // AWS takes one kind of change per request.
  const changes: Omit<DynamodbInput<'UpdateTable'>, 'TableName'>[] = [
    ...(capacityChanged
      ? [
          {
            BillingMode: mode,
            ...(mode === 'PROVISIONED' && { ProvisionedThroughput: throughput(units) }),
          },
        ]
      : []),
    ...(tableClass !== before.tableClass ? [{ TableClass: tableClass }] : []),
    ...(isProtected !== before.isProtected ? [{ DeletionProtectionEnabled: isProtected }] : []),
  ];
  return (
    <Form
      title="Edit settings"
      description={`For table ${TableName}`}
      commands={
        changes.length
          ? changes.map((change) => command('UpdateTable', { TableName, ...change }))
          : nothing
      }
      success="Successfully edited the table."
      returnTo={returnTo}
    >
      {(error) => (
        <Stack>
          <Capacity mode={mode} onMode={setMode} units={units} onUnits={setUnits} error={error} />
          <SelectField
            title="Table class"
            options={optionsOf(classes)}
            value={tableClass}
            onChange={setTableClass}
          />
          <FormField
            label="Deletion protection"
            errorText={mode === 'PROVISIONED' ? undefined : error}
          >
            <Check checked={isProtected} onChange={setProtected}>
              Turn on deletion protection
            </Check>
          </FormField>
        </Stack>
      )}
    </Form>
  );
}

export const CreateIndex = () => (
  <KindEdit kind={tables}>
    {(item, returnTo) => <IndexForm item={item} returnTo={returnTo} />}
  </KindEdit>
);
function IndexForm({ item, returnTo }: FormProps) {
  const [index, setIndex] = useState<NewIndex>({
    kind: 'Global',
    name: '',
    keys: noKeys,
    projection: 'ALL',
  });
  const definitions = definitionsOf([index.keys]);
  const clash =
    typeof definitions !== 'string' &&
    definitions.find(
      ({ AttributeName, AttributeType }) =>
        item.AttributeDefinitions.some((old) => old.AttributeName === AttributeName) &&
        typeOf(item, AttributeName) !== AttributeType,
    );
  return (
    <Form
      title="Create index"
      description={`A global index for table ${item.TableName}`}
      submitText="Create index"
      commands={
        typeof definitions === 'string'
          ? definitions
          : clash
            ? `The key ${clash.AttributeName} already has another type in this table.`
            : [
                command('UpdateTable', {
                  TableName: item.TableName,
                  // The table refuses a request that leaves out the keys it already has.
                  AttributeDefinitions: [
                    ...item.AttributeDefinitions.filter(
                      (old) =>
                        !definitions.some(
                          ({ AttributeName }) => AttributeName === old.AttributeName,
                        ),
                    ),
                    ...definitions,
                  ],
                  GlobalSecondaryIndexUpdates: [
                    {
                      Create: {
                        ...indexInput(index),
                        ...(modeOf(item) === 'PROVISIONED' && {
                          ProvisionedThroughput: throughput(defaultUnits),
                        }),
                      },
                    },
                  ],
                }),
              ]
      }
      success="Successfully started creating the index."
      returnTo={`${returnTo}?tab=indexes`}
    >
      {(error) => <IndexFields index={index} onChange={setIndex} error={error} />}
    </Form>
  );
}

export const EditTimeToLive = () => (
  <KindEdit kind={tables}>
    {(item, returnTo) => <TimeToLiveLoader item={item} returnTo={returnTo} />}
  </KindEdit>
);
const TimeToLiveLoader = ({ item, returnTo }: FormProps) => (
  <Load query={useTimeToLive(item.TableName)} what="Time to Live setting" fresh>
    {({ TimeToLiveDescription: ttl }) => (
      <TimeToLiveForm
        name={item.TableName}
        on={ttl?.TimeToLiveStatus === 'ENABLED'}
        attribute={ttl?.AttributeName ?? ''}
        returnTo={returnTo}
      />
    )}
  </Load>
);
interface TimeToLiveProps {
  name: string;
  on: boolean;
  attribute: string;
  returnTo: string;
}
function TimeToLiveForm({ name, on, attribute: before, returnTo }: TimeToLiveProps) {
  const [attribute, setAttribute] = useState(before);
  return (
    <Form
      title={`Turn ${on ? 'off' : 'on'} Time to Live (TTL)`}
      description={`For table ${name}. Items are deleted after the time in one of their attributes.`}
      submitText={`Turn ${on ? 'off' : 'on'} TTL`}
      commands={[
        command('UpdateTimeToLive', {
          TableName: name,
          TimeToLiveSpecification: { Enabled: !on, AttributeName: attribute },
        }),
      ]}
      success={`Successfully turned ${on ? 'off' : 'on'} Time to Live.`}
      returnTo={returnTo}
    >
      {(error) =>
        on ? (
          <FormField label="TTL attribute name">{before}</FormField>
        ) : (
          <TextField
            title="TTL attribute name"
            value={attribute}
            onChange={setAttribute}
            constraint="A number: the time in seconds since January 1, 1970."
            error={error && 'Enter the name of the attribute.'}
          />
        )
      }
    </Form>
  );
}

export const TurnOnStream = () => (
  <KindEdit kind={tables}>
    {(item, returnTo) => <StreamForm item={item} returnTo={returnTo} />}
  </KindEdit>
);
function StreamForm({ item, returnTo }: FormProps) {
  const [view, setView] = useState<keyof typeof streamViews>('NEW_AND_OLD_IMAGES');
  return (
    <Form
      title="Turn on DynamoDB stream"
      description={`For table ${item.TableName}. Lambda functions can read the changes of its items.`}
      submitText="Turn on stream"
      commands={[
        command('UpdateTable', {
          TableName: item.TableName,
          StreamSpecification: { StreamEnabled: true, StreamViewType: view },
        }),
      ]}
      success="Successfully turned on the stream."
      returnTo={`${returnTo}?tab=streams`}
    >
      {() => (
        <SelectField
          title="View type"
          options={optionsOf(streamViews)}
          value={view}
          onChange={setView}
        />
      )}
    </Form>
  );
}

export const TableTags = () => (
  <KindEdit kind={tables}>
    {(item, returnTo) => <TableTagsForm item={item} returnTo={returnTo} />}
  </KindEdit>
);
function TableTagsForm({ item, returnTo }: FormProps) {
  const runner = dynamodb.useRunner();
  const ResourceArn = item.TableArn;
  return (
    <Load query={useTableTags(ResourceArn)} what="tags" fresh>
      {({ Tags = [] }) => (
        <TagsForm
          runner={runner}
          name={item.TableName}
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
