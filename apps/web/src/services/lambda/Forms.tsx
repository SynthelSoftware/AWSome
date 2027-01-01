import { runtimes, tagList, tagRecord, type LambdaFunction, type Runtime } from '@awsome/shared';
import AttributeEditor from '@cloudscape-design/components/attribute-editor';
import FormField from '@cloudscape-design/components/form-field';
import Header from '@cloudscape-design/components/header';
import Input from '@cloudscape-design/components/input';
import RadioGroup from '@cloudscape-design/components/radio-group';
import { useState } from 'react';
import type { Command } from '../../commands.ts';
import { Check, SelectField, Stack, TextField, toNumber, useTags } from '../../fields.tsx';
import { KindEdit, TagsForm } from '../../kind.tsx';
import { Load } from '../../Load.tsx';
import { useIamList } from '../iam/iam.ts';
import { useQueueOptions, useStreams } from '../targets.ts';
import { ZipField } from './CodeTabs.tsx';
import { pack, starter } from './code.ts';
import { functions, lambda, useTagsOf } from './lambda.tsx';

const { command, Form } = lambda;
const nothing = 'Nothing has changed.';
const runtimeOptions = Object.entries(runtimes).map(([value, label]) => ({
  value: value as Runtime,
  label,
}));
const basicPolicy = 'arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole';
const trust = JSON.stringify({
  Version: '2012-10-17',
  Statement: [
    {
      Effect: 'Allow',
      Principal: { Service: 'lambda.amazonaws.com' },
      Action: 'sts:AssumeRole',
    },
  ],
});
/** Passes the check of the form until the real role exists. */
const futureRole = 'arn:aws:iam::000000000000:role/to-be-created';

const useRoles = () => useIamList('ListRoles', {}, ({ Roles }) => Roles);
/** Roles that Lambda may use. */
const roleOptions = (roles: ReturnType<typeof useRoles>) =>
  (roles.data ?? [])
    .filter(({ AssumeRolePolicyDocument = '' }) =>
      decodeURIComponent(AssumeRolePolicyDocument).includes('lambda.amazonaws.com'),
    )
    .map(({ Arn, RoleName }) => ({ value: Arn, label: RoleName }));

export function CreateFunction() {
  const [name, setName] = useState('');
  const [runtime, setRuntime] = useState<Runtime>('nodejs24.x');
  const [architecture, setArchitecture] = useState<'x86_64' | 'arm64'>('x86_64');
  const [roleChoice, setRoleChoice] = useState('new');
  const [role, setRole] = useState('');
  const [handler, setHandler] = useState('');
  const [zip, setZip] = useState<string>();
  const [suffix] = useState(() => crypto.randomUUID().slice(0, 8));
  const roles = useRoles();
  const { tags, field: tagsField } = useTags();
  const start = starter(runtime);
  const RoleName = `${name.slice(0, 50)}-role-${suffix}`;
  const create = command('CreateFunction', {
    FunctionName: name,
    Runtime: runtime,
    Handler: start?.handler ?? handler,
    Role: roleChoice === 'new' ? futureRole : role,
    Architectures: [architecture],
    Code: { ZipFile: start ? pack(start.files) : (zip ?? '') },
    // What AWS gives a new function.
    MemorySize: 128,
    Timeout: 3,
    EphemeralStorage: { Size: 512 },
    ...(tags.length && { Tags: tagRecord(tags) }),
  });
  const commands: Command[] =
    roleChoice === 'new'
      ? [
          {
            service: 'iam',
            operation: 'CreateRole',
            input: { RoleName, AssumeRolePolicyDocument: trust },
          },
          {
            service: 'iam',
            operation: 'AttachRolePolicy',
            input: { RoleName, PolicyArn: basicPolicy },
          },
          create,
        ]
      : [create];
  return (
    <Form
      title="Create function"
      submitText="Create function"
      commands={commands}
      fill={(input, [created]) =>
        created && 'Role' in input
          ? { ...input, Role: (created as { Role: { Arn: string } }).Role.Arn }
          : input
      }
      success={`Successfully created the function ${name}.`}
      returnTo="/lambda/functions"
      resultPath={() => `/lambda/functions/${name}`}
    >
      {(error, field) => (
        <Stack>
          <Header variant="h2">Basic information</Header>
          <TextField
            title="Function name"
            value={name}
            onChange={setName}
            constraint="Up to 64 letters, numbers, hyphens and underscores."
            error={field === 'FunctionName' ? error : undefined}
          />
          <SelectField
            title="Runtime"
            options={runtimeOptions}
            value={runtime}
            onChange={setRuntime}
          />
          <FormField label="Architecture">
            <RadioGroup
              value={architecture}
              onChange={({ detail }) => setArchitecture(detail.value as 'arm64')}
              items={[
                { value: 'arm64', label: 'arm64' },
                { value: 'x86_64', label: 'x86_64' },
              ]}
            />
          </FormField>
          {!start && (
            <>
              <ZipField onChange={setZip} />
              <TextField
                title="Handler"
                value={handler}
                onChange={setHandler}
                description="Compiled runtimes need their code from the start."
                error={field === 'Handler' ? error : undefined}
              />
              {field === 'Code' && error && <FormField errorText={error} />}
            </>
          )}
          <Header variant="h2">Permissions</Header>
          <FormField label="Execution role">
            <RadioGroup
              value={roleChoice}
              onChange={({ detail }) => setRoleChoice(detail.value)}
              items={[
                {
                  value: 'new',
                  label: 'Create a new role with basic Lambda permissions',
                  description: 'It may write logs to CloudWatch.',
                },
                { value: 'existing', label: 'Use an existing role' },
              ]}
            />
          </FormField>
          {roleChoice === 'existing' && (
            <SelectField
              title="Existing role"
              query={roles}
              options={roleOptions(roles)}
              value={role}
              onChange={setRole}
              empty="No role that Lambda may use"
              error={field === 'Role' ? error : undefined}
            />
          )}
          {tagsField(field === 'Tags' ? error : undefined)}
        </Stack>
      )}
    </Form>
  );
}

interface FormProps {
  item: LambdaFunction;
  returnTo: string;
}
export const EditConfiguration = () => (
  <KindEdit kind={functions}>
    {(item, returnTo) => <ConfigurationForm item={item} returnTo={returnTo} />}
  </KindEdit>
);
function ConfigurationForm({ item, returnTo }: FormProps) {
  const before = {
    Description: item.Description ?? '',
    Handler: item.Handler ?? '',
    Runtime: item.Runtime ?? ('nodejs24.x' as const),
    Role: item.Role,
    MemorySize: item.MemorySize ?? 128,
    Timeout: item.Timeout ?? 3,
    EphemeralStorage: item.EphemeralStorage?.Size ?? 512,
  };
  const [description, setDescription] = useState(before.Description);
  const [handler, setHandler] = useState(before.Handler);
  const [runtime, setRuntime] = useState<Runtime>(before.Runtime);
  const [role, setRole] = useState(before.Role);
  const [memory, setMemory] = useState(String(before.MemorySize));
  const [storage, setStorage] = useState(String(before.EphemeralStorage));
  const [timeout, setTimeout] = useState(String(before.Timeout));
  const roles = useRoles();
  const options = roleOptions(roles);
  const now = {
    Description: description,
    Handler: handler,
    Runtime: runtime,
    Role: role,
    MemorySize: toNumber(memory),
    Timeout: toNumber(timeout),
  };
  // Only what changed is sent, so a runtime that AWSome does not know stays as it is.
  const changes = Object.fromEntries(
    Object.entries(now).filter(([key, value]) => value !== before[key as keyof typeof now]),
  );
  const size = toNumber(storage);
  if (size !== before.EphemeralStorage) changes.EphemeralStorage = { Size: size } as never;
  return (
    <Form
      title="Edit general configuration"
      description={`For function ${item.FunctionName}`}
      commands={
        Object.keys(changes).length
          ? [
              command('UpdateFunctionConfiguration', {
                FunctionName: item.FunctionName,
                ...changes,
              }),
            ]
          : nothing
      }
      success="Successfully edited the configuration."
      returnTo={`${returnTo}?tab=configuration`}
    >
      {(error, field) => (
        <Stack>
          <TextField
            title="Description - optional"
            value={description}
            onChange={setDescription}
            error={field === 'Description' ? error : undefined}
          />
          <SelectField
            title="Runtime"
            options={runtimeOptions}
            value={runtime}
            onChange={setRuntime}
          />
          <TextField
            title="Handler"
            value={handler}
            onChange={setHandler}
            error={field === 'Handler' ? error : undefined}
          />
          <TextField
            title="Memory (MB)"
            number
            value={memory}
            onChange={setMemory}
            constraint="From 128 to 10,240 MB."
            error={field === 'MemorySize' ? error : undefined}
          />
          <TextField
            title="Ephemeral storage (MB)"
            number
            value={storage}
            onChange={setStorage}
            constraint="From 512 to 10,240 MB."
            error={field === 'EphemeralStorage' ? error : undefined}
          />
          <TextField
            title="Timeout (seconds)"
            number
            value={timeout}
            onChange={setTimeout}
            constraint="From 1 to 900 seconds, the most the emulator takes."
            error={field === 'Timeout' ? error : undefined}
          />
          <SelectField
            title="Execution role"
            query={roles}
            options={
              options.some(({ value }) => value === role)
                ? options
                : [{ value: role, label: role.split('/').at(-1)! }, ...options]
            }
            value={role}
            onChange={setRole}
          />
        </Stack>
      )}
    </Form>
  );
}

export const EditEnvironment = () => (
  <KindEdit kind={functions}>
    {(item, returnTo) => <EnvironmentForm item={item} returnTo={returnTo} />}
  </KindEdit>
);
function EnvironmentForm({ item, returnTo }: FormProps) {
  const [rows, setRows] = useState(() =>
    Object.entries(item.Environment?.Variables ?? {}).map(([key, value]) => ({ key, value })),
  );
  const keys = rows.map(({ key }) => key);
  const edit = (index: number, change: { key?: string; value?: string }) =>
    setRows(rows.map((row, other) => (other === index ? { ...row, ...change } : row)));
  const control = (name: 'key' | 'value', label: string) => ({
    label,
    control: (row: { key: string; value: string }, index: number) => (
      <Input
        value={row[name]}
        ariaLabel={`${label} ${index + 1}`}
        spellcheck={false}
        onChange={({ detail }) => edit(index, { [name]: detail.value })}
      />
    ),
  });
  return (
    <Form
      title="Edit environment variables"
      description={`For function ${item.FunctionName}. Its code can read them.`}
      commands={
        new Set(keys).size < keys.length
          ? 'Every key may be used only once.'
          : [
              command('UpdateFunctionConfiguration', {
                FunctionName: item.FunctionName,
                Environment: {
                  Variables: Object.fromEntries(rows.map(({ key, value }) => [key, value])),
                },
              }),
            ]
      }
      success="Successfully edited the environment variables."
      returnTo={`${returnTo}?tab=configuration`}
    >
      {(error) => (
        <FormField label="Environment variables" errorText={error} stretch>
          <AttributeEditor
            items={rows}
            definition={[control('key', 'Key'), control('value', 'Value')]}
            addButtonText="Add environment variable"
            removeButtonText="Remove"
            empty="No environment variables."
            onAddButtonClick={() => setRows([...rows, { key: '', value: '' }])}
            onRemoveButtonClick={({ detail }) =>
              setRows(rows.filter((_, index) => index !== detail.itemIndex))
            }
          />
        </FormField>
      )}
    </Form>
  );
}

export const AddTrigger = () => (
  <KindEdit kind={functions}>
    {(item, returnTo) => <TriggerForm item={item} returnTo={returnTo} />}
  </KindEdit>
);
function TriggerForm({ item, returnTo }: FormProps) {
  const [source, setSource] = useState<'sqs' | 'dynamodb' | 'other'>('sqs');
  const queues = useQueueOptions(source === 'sqs');
  const streams = useStreams();
  const [arn, setArn] = useState('');
  const [batch, setBatch] = useState('10');
  const [start, setStart] = useState<'LATEST' | 'TRIM_HORIZON'>('LATEST');
  const [enabled, setEnabled] = useState(true);
  const isStream = /^arn:[\w-]+:(dynamodb|kinesis):/.test(arn);
  return (
    <Form
      title="Add trigger"
      description={`Lambda reads the source and calls ${item.FunctionName} with what it finds.`}
      submitText="Add"
      commands={[
        command('CreateEventSourceMapping', {
          FunctionName: item.FunctionName,
          EventSourceArn: arn,
          BatchSize: toNumber(batch),
          Enabled: enabled,
          ...(isStream && { StartingPosition: start }),
        }),
      ]}
      success="Successfully added the trigger."
      returnTo={`${returnTo}?tab=triggers`}
    >
      {(error, field) => (
        <Stack>
          <SelectField
            title="Source"
            options={[
              { value: 'sqs', label: 'SQS' },
              { value: 'dynamodb', label: 'DynamoDB' },
              { value: 'other', label: 'Other' },
            ]}
            value={source}
            onChange={(value) => {
              setSource(value);
              setArn('');
              // What AWS starts with for each of them.
              setBatch(value === 'sqs' ? '10' : '100');
            }}
          />
          {source === 'other' ? (
            <TextField
              title="Source ARN"
              value={arn}
              onChange={setArn}
              placeholder="arn:aws:kinesis:us-east-1:000000000000:stream/orders"
              error={field === 'EventSourceArn' ? error : undefined}
            />
          ) : (
            <SelectField
              title={source === 'sqs' ? 'SQS queue' : 'DynamoDB table'}
              query={source === 'sqs' ? queues : streams}
              options={source === 'sqs' ? queues.options : streams.options}
              value={arn}
              onChange={setArn}
              empty={source === 'sqs' ? 'No queues' : 'No table with a stream that is on'}
              error={field === 'EventSourceArn' ? error : undefined}
            />
          )}
          <TextField
            title="Batch size"
            number
            value={batch}
            onChange={setBatch}
            constraint="The most records of one call."
            error={field === 'BatchSize' ? error : undefined}
          />
          {isStream && (
            <SelectField
              title="Starting position"
              options={[
                { value: 'LATEST', label: 'Latest' },
                { value: 'TRIM_HORIZON', label: 'Trim horizon (from the beginning)' },
              ]}
              value={start}
              onChange={setStart}
            />
          )}
          <Check checked={enabled} onChange={setEnabled}>
            Activate trigger
          </Check>
        </Stack>
      )}
    </Form>
  );
}

export const FunctionTags = () => (
  <KindEdit kind={functions}>
    {(item, returnTo) => <FunctionTagsForm item={item} returnTo={returnTo} />}
  </KindEdit>
);
function FunctionTagsForm({ item, returnTo }: FormProps) {
  const runner = lambda.useRunner();
  const Resource = item.FunctionArn;
  return (
    <Load query={useTagsOf(item.FunctionName)} what="tags" fresh>
      {({ Tags }) => (
        <TagsForm
          runner={runner}
          name={item.FunctionName}
          tags={tagList(Tags)}
          returnTo={returnTo}
          save={(changed, TagKeys) => [
            ...(TagKeys.length ? [command('UntagResource', { Resource, TagKeys })] : []),
            ...(changed.length
              ? [command('TagResource', { Resource, Tags: tagRecord(changed) })]
              : []),
          ]}
        />
      )}
    </Load>
  );
}
