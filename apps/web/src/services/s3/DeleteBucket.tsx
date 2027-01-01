import Alert from '@cloudscape-design/components/alert';
import Box from '@cloudscape-design/components/box';
import Button from '@cloudscape-design/components/button';
import Container from '@cloudscape-design/components/container';
import ContentLayout from '@cloudscape-design/components/content-layout';
import Form from '@cloudscape-design/components/form';
import FormField from '@cloudscape-design/components/form-field';
import Header from '@cloudscape-design/components/header';
import Input from '@cloudscape-design/components/input';
import SpaceBetween from '@cloudscape-design/components/space-between';
import StatusIndicator from '@cloudscape-design/components/status-indicator';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { ApiFailure, callAws } from '../../api.ts';
import { ErrorAlert } from '../../ErrorAlert.tsx';
import { flashSuccess } from '../../flash.tsx';
import { useRegion } from '../../preferences.ts';
import { bucketsKey, findBucket, type Bucket } from './buckets.ts';

export function DeleteBucket() {
  const name = useParams().bucket!;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [region] = useRegion();
  const [typed, setTyped] = useState('');

  // A bucket can be deleted only through its own region, whichever one is selected.
  const bucket = useQuery({
    queryKey: [...bucketsKey, name],
    queryFn: ({ signal }) => findBucket(region!, name, signal),
    enabled: region !== undefined,
  });
  const remove = useMutation({
    mutationFn: (target: Bucket) =>
      callAws('s3', 'DeleteBucket', target.region, { Bucket: target.name }),
    onSuccess: async () => {
      flashSuccess(`Successfully deleted bucket "${name}".`);
      await navigate('/s3/buckets');
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: bucketsKey }),
  });

  const back = <Button onClick={() => void navigate('/s3/buckets')}>Back to buckets</Button>;
  const notEmpty =
    remove.error instanceof ApiFailure && remove.error.details?.code === 'BucketNotEmpty';

  return (
    <ContentLayout header={<Header variant="h1">Delete bucket</Header>}>
      {bucket.isError ? (
        <ErrorAlert
          header="The bucket could not be loaded"
          error={bucket.error}
          action={<Button onClick={() => void bucket.refetch()}>Retry</Button>}
        />
      ) : bucket.isPending ? (
        <StatusIndicator type="loading">Loading bucket</StatusIndicator>
      ) : !bucket.data ? (
        <Alert type="warning" header="This bucket does not exist" action={back}>
          There is no bucket named "{name}". It may already have been deleted.
        </Alert>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (typed === name && !remove.isPending) remove.mutate(bucket.data!);
          }}
        >
          <Form
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  formAction="none"
                  variant="link"
                  onClick={() => void navigate('/s3/buckets')}
                >
                  Cancel
                </Button>
                <Button variant="primary" loading={remove.isPending} disabled={typed !== name}>
                  Delete bucket
                </Button>
              </SpaceBetween>
            }
          >
            <SpaceBetween size="l">
              <Alert type="warning">
                Deleting a bucket cannot be undone. Only an empty bucket can be deleted.
              </Alert>
              {remove.isError && (
                <ErrorAlert header="The bucket could not be deleted" error={remove.error}>
                  {notEmpty &&
                    'Delete everything in the bucket first. AWSome cannot do that yet, so use another tool such as the AWS CLI.'}
                </ErrorAlert>
              )}
              <Container
                header={
                  <Header variant="h2" description={`AWS Region: ${bucket.data.region || '-'}`}>
                    Delete bucket "{name}"?
                  </Header>
                }
              >
                <FormField
                  label={
                    <>
                      To confirm deletion, enter the name of the bucket:{' '}
                      <Box variant="code">{name}</Box>
                    </>
                  }
                >
                  <Input
                    value={typed}
                    onChange={({ detail }) => setTyped(detail.value)}
                    autoComplete={false}
                    spellcheck={false}
                  />
                </FormField>
              </Container>
            </SpaceBetween>
          </Form>
        </form>
      )}
    </ContentLayout>
  );
}
