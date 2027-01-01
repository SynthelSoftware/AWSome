import Alert from '@cloudscape-design/components/alert';
import Button from '@cloudscape-design/components/button';
import Container from '@cloudscape-design/components/container';
import ContentLayout from '@cloudscape-design/components/content-layout';
import Form from '@cloudscape-design/components/form';
import Header from '@cloudscape-design/components/header';
import SpaceBetween from '@cloudscape-design/components/space-between';
import StatusIndicator from '@cloudscape-design/components/status-indicator';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { ErrorAlert } from '../../ErrorAlert.tsx';
import { flashSuccess } from '../../flash.tsx';
import { bucketPath, useBucket } from './buckets.ts';
import { ConfirmText } from '../../ConfirmText.tsx';
import { deleteUnder } from './objects.ts';
import { useDeletion } from './useDeletion.ts';

const phrase = 'permanently delete';

export function EmptyBucket() {
  const bucket = useBucket();
  const navigate = useNavigate();
  const [typed, setTyped] = useState('');
  const { deletion, deleted } = useDeletion(bucket.name, (onDeleted, signal) =>
    deleteUnder(bucket, '', true, onDeleted, signal),
  );

  return (
    <ContentLayout header={<Header variant="h1">Empty bucket</Header>}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (typed !== phrase || deletion.isPending) return;
          deletion.mutate(undefined, {
            onSuccess: () => {
              flashSuccess(`Successfully emptied bucket "${bucket.name}".`);
              void navigate(bucketPath(bucket.name));
            },
          });
        }}
      >
        <Form
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              {/* Leaving the page stops the deletion. */}
              <Button
                formAction="none"
                variant="link"
                onClick={() => void navigate(bucketPath(bucket.name))}
              >
                {deletion.isPending ? 'Stop' : 'Cancel'}
              </Button>
              <Button variant="primary" loading={deletion.isPending} disabled={typed !== phrase}>
                Empty
              </Button>
            </SpaceBetween>
          }
        >
          <SpaceBetween size="l">
            <Alert type="warning">
              This deletes every object in the bucket, including all old versions. It cannot be
              undone.
            </Alert>
            {deletion.isError && (
              <ErrorAlert header="The bucket could not be emptied" error={deletion.error}>
                {deleted > 0 && `${deleted} objects were already deleted.`}
              </ErrorAlert>
            )}
            <Container header={<Header variant="h2">Empty bucket "{bucket.name}"?</Header>}>
              <SpaceBetween size="m">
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
              </SpaceBetween>
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}
