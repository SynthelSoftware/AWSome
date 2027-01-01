import type { LambdaFunction, LambdaOutputs } from '@awsome/shared';
import Alert from '@cloudscape-design/components/alert';
import Box from '@cloudscape-design/components/box';
import Button from '@cloudscape-design/components/button';
import Container from '@cloudscape-design/components/container';
import FileUpload from '@cloudscape-design/components/file-upload';
import FormField from '@cloudscape-design/components/form-field';
import Header from '@cloudscape-design/components/header';
import Input from '@cloudscape-design/components/input';
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs';
import SpaceBetween from '@cloudscape-design/components/space-between';
import StatusIndicator from '@cloudscape-design/components/status-indicator';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { CliCommand } from '../../CliCommand.tsx';
import { CodeEditor } from '../../CodeEditor.tsx';
import { ErrorAlert } from '../../ErrorAlert.tsx';
import { SelectField } from '../../fields.tsx';
import { flashSuccess } from '../../flash.tsx';
import { Load } from '../../Load.tsx';
import { usePreference } from '../../preferences.ts';
import { languageOf, pack, toBase64Bytes, toBytes, unpack, type Files } from './code.ts';
import { lambda } from './lambda.tsx';

/** Chooses a .zip file and gives its content in Base64. */
export function ZipField({ onChange }: { onChange: (zip: string | undefined) => void }) {
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string>();
  return (
    <FormField label=".zip file" constraintText="At most 10 MB." errorText={error}>
      <FileUpload
        value={files}
        accept=".zip"
        showFileSize
        onChange={({ detail }) => {
          setFiles(detail.value);
          setError(undefined);
          const [file] = detail.value;
          if (!file) return onChange(undefined);
          void file.arrayBuffer().then((buffer) => {
            const bytes = new Uint8Array(buffer);
            try {
              unpack(bytes);
              onChange(toBase64Bytes(bytes));
            } catch {
              setError('This is not a .zip file that can be read.');
              onChange(undefined);
            }
          });
        }}
        i18nStrings={{
          uploadButtonText: () => 'Choose file',
          dropzoneText: () => 'Drop file to upload',
          removeFileAriaLabel: () => 'Remove file',
          limitShowFewer: 'Show fewer',
          limitShowMore: 'Show more',
          errorIconAriaLabel: 'Error',
        }}
      />
    </FormField>
  );
}

export function CodeTab({ item }: { item: LambdaFunction }) {
  const query = lambda.useCall('GetFunctionCode', { FunctionName: item.FunctionName });
  return (
    <Load query={query} what="code">
      {({ zip }) => <Editor key={item.CodeSha256} item={item} saved={unpack(toBytes(zip))} />}
    </Load>
  );
}

function Editor({ item, saved }: { item: LambdaFunction; saved: Files }) {
  const { FunctionName } = item;
  const { region, key } = lambda.useRunner();
  const queryClient = useQueryClient();
  const [files, setFiles] = useState(saved);
  const names = Object.keys(files).sort();
  const [name, setName] = useState(names[0] ?? '');
  const [added, setAdded] = useState('');
  const [uploading, setUploading] = useState(false);
  const [zip, setZip] = useState<string>();
  const changed =
    names.join('\n') !== Object.keys(saved).sort().join('\n') ||
    names.some((one) => files[one] !== saved[one]);
  const content = files[name];
  const deploy = useMutation({
    mutationFn: () =>
      lambda.call('UpdateFunctionCode', region, {
        FunctionName,
        ZipFile: uploading ? zip! : pack(files),
      }),
    onSuccess: () => flashSuccess(`Successfully updated the function ${FunctionName}.`),
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
  return (
    <Container
      header={
        <Header
          variant="h2"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button onClick={() => setUploading(!uploading)}>
                {uploading ? 'Back to the editor' : 'Upload from .zip file'}
              </Button>
              <Button
                variant="primary"
                disabled={uploading ? !zip : !changed || names.length === 0}
                loading={deploy.isPending}
                onClick={() => deploy.mutate()}
              >
                Deploy
              </Button>
            </SpaceBetween>
          }
        >
          Code source
        </Header>
      }
    >
      <SpaceBetween size="m">
        {deploy.isError && (
          <ErrorAlert header="The code could not be deployed" error={deploy.error} />
        )}
        {uploading ? (
          <ZipField onChange={setZip} />
        ) : (
          <SpaceBetween size="m">
            {changed && (
              <Alert type="info">
                There are changes that are not deployed. Tests run the old code.
              </Alert>
            )}
            <SpaceBetween direction="horizontal" size="m" alignItems="end">
              <SelectField
                title="File"
                options={names.map((value) => ({ value }))}
                value={name}
                onChange={setName}
                empty="No files"
              />
              <FormField label="New file">
                <SpaceBetween direction="horizontal" size="xs">
                  <Input
                    value={added}
                    placeholder="lib/helper.mjs"
                    onChange={({ detail }) => setAdded(detail.value.trim())}
                  />
                  <Button
                    disabled={!added || added in files || /^\/|\.\.|\/$/.test(added)}
                    onClick={() => {
                      setFiles({ ...files, [added]: '' });
                      setName(added);
                      setAdded('');
                    }}
                  >
                    Add
                  </Button>
                </SpaceBetween>
              </FormField>
              <Button
                disabled={names.length < 2}
                onClick={() => {
                  const rest = Object.fromEntries(
                    Object.entries(files).filter(([other]) => other !== name),
                  );
                  setFiles(rest);
                  setName(Object.keys(rest).sort()[0] ?? '');
                }}
              >
                Delete file
              </Button>
            </SpaceBetween>
            {typeof content === 'string' ? (
              <CodeEditor
                key={name}
                language={languageOf(name)}
                initialValue={content}
                ariaLabel={`Code of ${name}`}
                onChange={(text) => setFiles((old) => ({ ...old, [name]: text }))}
              />
            ) : (
              <Box color="text-body-secondary">
                {content
                  ? 'This file is not text, or too large to edit here.'
                  : 'There is no code.'}
              </Box>
            )}
          </SpaceBetween>
        )}
        <CliCommand
          service="lambda"
          region={region}
          commands={[{ operation: 'UpdateFunctionCode', input: { FunctionName, ZipFile: '' } }]}
        />
      </SpaceBetween>
    </Container>
  );
}

const firstEvent = JSON.stringify({ key1: 'value1', key2: 'value2' }, null, 2);

/** The event stays in this browser, like a private test event of AWS stays in the account. */
export function TestTab({ name }: { name: string }) {
  const { region, key } = lambda.useRunner();
  const queryClient = useQueryClient();
  const [stored, store] = usePreference(`lambda.event.${name}`);
  const [event, setEvent] = useState(stored ?? firstEvent);
  const input = {
    FunctionName: name,
    InvocationType: 'RequestResponse' as const,
    LogType: 'Tail' as const,
    Payload: event,
  };
  const run = useMutation({
    mutationFn: async () => {
      const started = performance.now();
      const result = await lambda.call('Invoke', region, input);
      return { result, took: Math.round(performance.now() - started) };
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
  let problem: string | undefined;
  try {
    JSON.parse(event);
  } catch {
    problem = 'The event must be valid JSON.';
  }
  return (
    <SpaceBetween size="l">
      {run.isError && <ErrorAlert header="The function could not be run" error={run.error} />}
      {run.data && <Result {...run.data} />}
      <Container
        header={
          <Header
            variant="h2"
            actions={
              <Button
                variant="primary"
                loading={run.isPending}
                loadingText="Running the function"
                disabled={problem !== undefined}
                onClick={() => {
                  store(event);
                  run.mutate();
                }}
              >
                Test
              </Button>
            }
          >
            Test event
          </Header>
        }
      >
        <SpaceBetween size="m">
          {run.isPending && (
            <StatusIndicator type="in-progress">
              Running. The first run of a runtime downloads its image, which can take minutes.
            </StatusIndicator>
          )}
          <FormField label="Event JSON" errorText={problem} stretch>
            <CodeEditor
              language="json"
              initialValue={event}
              onChange={setEvent}
              ariaLabel="Event JSON"
            />
          </FormField>
          {!problem && (
            <CliCommand
              service="lambda"
              region={region}
              commands={[{ operation: 'Invoke', input }]}
            />
          )}
        </SpaceBetween>
      </Container>
    </SpaceBetween>
  );
}

function Result({ result, took }: { result: LambdaOutputs['Invoke']; took: number }) {
  let payload = result.payload;
  try {
    payload = JSON.stringify(JSON.parse(payload), null, 2);
  } catch {
    // Shown as it came.
  }
  const text = { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', margin: 0 } as const;
  return (
    <Alert
      type={result.FunctionError ? 'error' : 'success'}
      header={`Executing function: ${result.FunctionError ? 'failed' : 'succeeded'}`}
    >
      <KeyValuePairs
        items={[
          { label: 'Response', value: <pre style={text}>{payload || '(empty)'}</pre> },
          { label: 'Time until the answer', value: `${took} ms` },
          ...(result.log
            ? [{ label: 'Log output', value: <pre style={text}>{result.log}</pre> }]
            : []),
        ]}
      />
    </Alert>
  );
}
