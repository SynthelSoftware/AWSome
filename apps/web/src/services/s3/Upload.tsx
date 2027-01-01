import type { ApiErrorBody } from '@awsome/shared';
import Alert from '@cloudscape-design/components/alert';
import Box from '@cloudscape-design/components/box';
import Button from '@cloudscape-design/components/button';
import ContentLayout from '@cloudscape-design/components/content-layout';
import FileDropzone from '@cloudscape-design/components/file-dropzone';
import FileInput from '@cloudscape-design/components/file-input';
import Header from '@cloudscape-design/components/header';
import ProgressBar from '@cloudscape-design/components/progress-bar';
import SpaceBetween from '@cloudscape-design/components/space-between';
import StatusIndicator from '@cloudscape-design/components/status-indicator';
import Table from '@cloudscape-design/components/table';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useSystemConfig } from '../../api.ts';
import { flashSuccess } from '../../flash.tsx';
import { formatBytes } from '../../format.ts';
import { bucketPath, useBucket } from './buckets.ts';
import { objectsKey, objectUrl } from './objects.ts';

interface Item {
  /** Path below the destination. Includes folders when a folder was chosen. */
  path: string;
  file: File;
  state: 'waiting' | 'uploading' | 'done' | 'failed';
  sent: number;
  error?: string;
}

const parallel = 3;

/** fetch cannot report upload progress, so this uses XMLHttpRequest. */
function send(url: string, file: File, onProgress: (sent: number) => void, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', url);
    request.setRequestHeader('content-type', file.type || 'application/octet-stream');
    request.upload.onprogress = ({ loaded }) => onProgress(loaded);
    request.onload = () => {
      if (request.status === 200) return resolve();
      let message = `The local server answered HTTP ${request.status}.`;
      try {
        const { error } = JSON.parse(request.responseText) as ApiErrorBody;
        message = `${error.code}: ${error.message}`;
      } catch {
        // Not our error format, so the status is all there is to say.
      }
      reject(new Error(message));
    };
    request.onerror = () =>
      reject(new Error('The connection was lost, or the file changed or cannot be read.'));
    request.onabort = () => reject(new Error('Cancelled.'));
    signal.addEventListener('abort', () => request.abort(), { once: true });
    request.send(file);
  });
}

export function Upload() {
  const bucket = useBucket();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const config = useSystemConfig();
  const limit = config.data?.maxUploadBytes ?? Infinity;
  const prefix = useSearchParams()[0].get('prefix') ?? '';
  const returnTo = `${bucketPath(bucket.name)}?${new URLSearchParams({ prefix })}`;
  const [items, setItems] = useState<Item[]>([]);
  const [running, setRunning] = useState(false);
  const controller = useRef<AbortController>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const add = (files: File[]) =>
    setItems((current) => {
      const added = files.map((file): Item => ({
        path: file.webkitRelativePath || file.name,
        file,
        state: 'waiting',
        sent: 0,
      }));
      const paths = new Set(added.map(({ path }) => path));
      return [...current.filter(({ path }) => !paths.has(path)), ...added];
    });
  const update = (path: string, change: Partial<Item>) =>
    setItems((current) =>
      current.map((item) => (item.path === path ? { ...item, ...change } : item)),
    );

  const upload = async () => {
    const { signal } = (controller.current = new AbortController());
    const queue = items.filter(({ state }) => state !== 'done');
    let failed = 0;
    setRunning(true);
    const work = async () => {
      for (let item = queue.shift(); item && !signal.aborted; item = queue.shift()) {
        const { path, file } = item;
        update(path, { state: 'uploading', sent: 0 });
        try {
          const url = objectUrl('upload', bucket, prefix + path);
          await send(url, file, (sent) => update(path, { sent }), signal);
          update(path, { state: 'done', sent: file.size });
        } catch (error) {
          failed++;
          update(path, { state: 'failed', error: (error as Error).message });
        }
      }
    };
    await Promise.all(Array.from({ length: parallel }, work));
    await queryClient.invalidateQueries({ queryKey: objectsKey(bucket.name) });
    if (signal.aborted) {
      setRunning(false);
    } else if (failed) {
      setRunning(false);
    } else {
      flashSuccess(`Successfully uploaded ${items.length === 1 ? items[0]!.path : 'files'}.`);
      void navigate(returnTo);
    }
  };

  const total = items.reduce((sum, { file }) => sum + file.size, 0);
  const sent = items.reduce((sum, item) => sum + Math.min(item.sent, item.file.size), 0);
  const tooLarge = items.filter(({ file }) => file.size > limit);
  const unfinished = items.filter(({ state }) => state !== 'done').length;

  return (
    <ContentLayout
      header={
        <Header variant="h1" description={`Destination: s3://${bucket.name}/${prefix}`}>
          Upload
        </Header>
      }
    >
      <SpaceBetween size="l">
        <FileDropzone onChange={({ detail }) => running || add(detail.value)}>
          <SpaceBetween size="xs" alignItems="center">
            <Box>Drag and drop files here, or choose them.</Box>
            <SpaceBetween direction="horizontal" size="xs">
              <FileInput
                multiple
                value={[]}
                ariaLabel="Add files"
                onChange={({ detail }) => running || add(detail.value)}
              >
                Add files
              </FileInput>
              <Button
                iconName="folder"
                disabled={running}
                onClick={() => folderInput.current?.click()}
              >
                Add folder
              </Button>
            </SpaceBetween>
            <input
              ref={folderInput}
              type="file"
              hidden
              // React has no typed prop for choosing folders.
              {...{ webkitdirectory: '' }}
              onChange={(event) => {
                add([...(event.target.files ?? [])]);
                event.target.value = '';
              }}
            />
          </SpaceBetween>
        </FileDropzone>
        <Alert type="info">
          Files replace existing objects with the same name, unless the bucket keeps versions.
        </Alert>
        {tooLarge.length > 0 && (
          <Alert type="error" header="Some files are too large">
            The limit is {formatBytes(limit)} for each file: {tooLarge[0]!.path}
            {tooLarge.length > 1 && ` and ${tooLarge.length - 1} more`}. Remove them, or restart the
            server with a higher <Box variant="code">--max-upload-bytes</Box>.
          </Alert>
        )}
        <Table
          items={items}
          trackBy="path"
          empty="No files chosen."
          ariaLabels={{ tableLabel: 'Files to upload' }}
          header={
            <Header variant="h2" counter={`(${items.length}, ${formatBytes(total)})`}>
              Files and folders
            </Header>
          }
          columnDefinitions={[
            { id: 'name', header: 'Name', cell: ({ path }) => path, isRowHeader: true },
            { id: 'type', header: 'Type', cell: ({ file }) => file.type || '-' },
            { id: 'size', header: 'Size', cell: ({ file }) => formatBytes(file.size) },
            { id: 'status', header: 'Status', cell: (item) => <Status item={item} /> },
            {
              id: 'remove',
              header: 'Remove',
              cell: ({ path }) => (
                <Button
                  variant="inline-icon"
                  iconName="remove"
                  ariaLabel={`Remove ${path}`}
                  disabled={running}
                  onClick={() => setItems(items.filter((item) => item.path !== path))}
                />
              ),
            },
          ]}
        />
        {running && (
          <ProgressBar
            label="Upload progress"
            value={total ? (sent / total) * 100 : 0}
            additionalInfo={`${formatBytes(sent)} of ${formatBytes(total)}`}
          />
        )}
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            {running ? (
              <Button onClick={() => controller.current?.abort()}>Cancel upload</Button>
            ) : (
              <Button variant="link" onClick={() => void navigate(returnTo)}>
                {items.some(({ state }) => state === 'done') ? 'Close' : 'Cancel'}
              </Button>
            )}
            <Button
              variant="primary"
              loading={running}
              disabled={!unfinished || tooLarge.length > 0}
              onClick={() => void upload()}
            >
              {items.some(({ state }) => state === 'failed') ? 'Try again' : 'Upload'}
            </Button>
          </SpaceBetween>
        </Box>
      </SpaceBetween>
    </ContentLayout>
  );
}

function Status({ item }: { item: Item }) {
  switch (item.state) {
    case 'waiting':
      return <StatusIndicator type="pending">Waiting</StatusIndicator>;
    case 'uploading':
      // The server finishes storing the file after the last byte leaves the browser.
      return (
        <StatusIndicator type="in-progress">
          {item.sent >= item.file.size
            ? 'Finishing'
            : `${Math.floor((item.sent / item.file.size) * 100)}%`}
        </StatusIndicator>
      );
    case 'done':
      return <StatusIndicator type="success">Uploaded</StatusIndicator>;
    case 'failed':
      return <StatusIndicator type="error">{item.error}</StatusIndicator>;
  }
}
