import type { AvailableUpdate, UpdateStatus } from '@awsome/shared';
import Alert from '@cloudscape-design/components/alert';
import Box from '@cloudscape-design/components/box';
import Button from '@cloudscape-design/components/button';
import Modal from '@cloudscape-design/components/modal';
import SpaceBetween from '@cloudscape-design/components/space-between';
import StatusIndicator from '@cloudscape-design/components/status-indicator';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { readUpdate, startUpdate } from './api.ts';
import { ErrorAlert } from './ErrorAlert.tsx';

/** Updates AWSome and Floci. The server does the work, so closing this does not stop it. */
interface Props {
  updates: AvailableUpdate[];
  onClose: () => void;
}
export function UpdateDialog({ updates, onClose }: Props) {
  const queryClient = useQueryClient();
  // The new server knows nothing about the update, so the last result is kept here.
  const [result, setResult] = useState<UpdateStatus>();
  const start = useMutation({ mutationFn: startUpdate });
  const poll = useQuery({
    queryKey: ['system', 'update'],
    queryFn: async ({ signal }) => {
      const status = await readUpdate(signal);
      if (status.state === 'done' || status.state === 'failed') {
        setResult(status);
        void queryClient.invalidateQueries({ queryKey: ['system', 'updates'] });
      }
      return status;
    },
    refetchInterval: 1_000,
    retry: false,
    gcTime: 0,
  });
  const live = poll.data;
  const running = start.isPending || live?.state === 'running';
  const restarted = result?.restarting && live?.state === 'idle' && !poll.isError;
  const waiting = result?.restarting && !restarted;
  const shown = running ? live : result;

  return (
    <Modal
      visible
      header="Update"
      closeAriaLabel="Close"
      onDismiss={onClose}
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Close
            </Button>
            {restarted ? (
              <Button variant="primary" onClick={() => location.reload()}>
                Reload page
              </Button>
            ) : (
              <Button
                variant="primary"
                loading={running || waiting || false}
                onClick={() => {
                  setResult(undefined);
                  start.mutate(undefined, { onSuccess: () => void poll.refetch() });
                }}
              >
                Update
              </Button>
            )}
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        {!running && !result && (
          <SpaceBetween size="m">
            <div>
              {updates.map(({ name, details }) => (
                <div key={name}>
                  {name}{' '}
                  <Box variant="span" color="text-body-secondary">
                    {details}
                  </Box>
                </div>
              ))}
            </div>
            <Alert type="warning" header="This restarts what is updated">
              Save your work first. AWSome and programs that use the emulator stop for a moment.
              Your data in Floci stays. The update needs the internet and can take a few minutes.
            </Alert>
          </SpaceBetween>
        )}
        {start.isError && <ErrorAlert header="The update did not start" error={start.error} />}
        <div aria-live="polite">
          {shown?.notes.map((note) => (
            <div key={note}>
              <StatusIndicator type="info">{note}</StatusIndicator>
            </div>
          ))}
          {running && (
            <StatusIndicator type="in-progress">{live?.step ?? 'Starting'}</StatusIndicator>
          )}
          {waiting && <StatusIndicator type="in-progress">Restarting AWSome</StatusIndicator>}
        </div>
        {!running && result?.state === 'failed' && (
          <Alert type="error" header="Not everything was updated">
            {result.problem}
          </Alert>
        )}
        {!running && !waiting && result?.state === 'done' && (
          <Alert type="success">The update is finished.</Alert>
        )}
      </SpaceBetween>
    </Modal>
  );
}
