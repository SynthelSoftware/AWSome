import Box from '@cloudscape-design/components/box';
import Button from '@cloudscape-design/components/button';
import Modal from '@cloudscape-design/components/modal';
import SpaceBetween from '@cloudscape-design/components/space-between';
import StatusIndicator from '@cloudscape-design/components/status-indicator';
import { useState } from 'react';
import { CliCommand } from '../../CliCommand.tsx';
import { ErrorAlert } from '../../ErrorAlert.tsx';
import { flashSuccess } from '../../flash.tsx';
import { useBucket, useSetting } from './buckets.ts';
import { ConfirmText } from '../../ConfirmText.tsx';
import { deleteObjects, deleteUnder } from './objects.ts';
import type { Row } from './ObjectsTab.tsx';
import { useDeletion } from './useDeletion.ts';

interface Props {
  rows: Row[];
  onClose: (finished: boolean) => void;
}

const shown = 10;

export function DeleteObjectsModal({ rows, onClose }: Props) {
  const bucket = useBucket();
  const versioning = useSetting('GetBucketVersioning');
  const [typed, setTyped] = useState('');

  const folders = rows.filter(({ kind }) => kind === 'folder');
  const objects = rows
    .filter(({ kind }) => kind !== 'folder')
    .map(({ key, versionId }) => ({ Key: key, ...(versionId && { VersionId: versionId }) }));
  const chosenVersions = objects.some(({ VersionId }) => VersionId);
  // With versioning, deleting by name only hides the object behind a delete marker.
  const recoverable = versioning.data?.Status !== undefined && !chosenVersions;
  const phrase = recoverable ? 'delete' : 'permanently delete';

  const { deletion, deleted } = useDeletion(bucket.name, async (onDeleted, signal) => {
    await deleteObjects(bucket, objects, onDeleted, signal);
    for (const { key } of folders) await deleteUnder(bucket, key, false, onDeleted, signal);
  });
  const confirm = () =>
    deletion.mutate(undefined, {
      onSuccess: () => {
        flashSuccess(`Successfully deleted ${rows.length === 1 ? rows[0]!.key : 'objects'}.`);
        onClose(true);
      },
    });

  return (
    <Modal
      visible
      onDismiss={() => onClose(false)}
      closeAriaLabel="Close"
      header={recoverable ? 'Delete objects' : 'Permanently delete objects'}
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={() => onClose(false)}>
              {deletion.isPending ? 'Stop' : 'Cancel'}
            </Button>
            <Button
              variant="primary"
              disabled={typed !== phrase}
              loading={deletion.isPending}
              onClick={confirm}
            >
              Delete objects
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      {versioning.isError ? (
        <ErrorAlert header="The bucket's versioning is not known" error={versioning.error} />
      ) : versioning.isPending ? (
        <StatusIndicator type="loading">Checking versioning</StatusIndicator>
      ) : (
        <SpaceBetween size="m">
          {deletion.isError && (
            <ErrorAlert header="Not everything was deleted" error={deletion.error} />
          )}
          <div>
            {recoverable
              ? 'This bucket keeps versions. The objects are hidden by delete markers and can be recovered with "Show versions".'
              : 'This cannot be undone.'}
            {folders.length > 0 && ' Everything inside the selected folders is deleted too.'}
          </div>
          <ul style={{ margin: 0, overflowWrap: 'anywhere' }}>
            {rows.slice(0, shown).map(({ id, key, versionId }) => (
              <li key={id}>
                {key}
                {versionId && <Box variant="small"> (version {versionId})</Box>}
              </li>
            ))}
            {rows.length > shown && <li>and {rows.length - shown} more</li>}
          </ul>
          <ConfirmText
            prompt="To confirm deletion, enter:"
            expected={phrase}
            value={typed}
            disabled={deletion.isPending}
            onChange={setTyped}
          />
          {deletion.isPending && (
            <StatusIndicator type="in-progress">{deleted} objects deleted</StatusIndicator>
          )}
          {/* One request holds at most 1,000 objects, and folders need several. */}
          {!folders.length && objects.length <= 1000 && (
            <CliCommand
              service="s3api"
              region={bucket.region}
              commands={[
                {
                  operation: 'DeleteObjects',
                  input: { Bucket: bucket.name, Delete: { Objects: objects } },
                },
              ]}
            />
          )}
        </SpaceBetween>
      )}
    </Modal>
  );
}
