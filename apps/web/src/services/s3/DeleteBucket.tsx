import Alert from '@cloudscape-design/components/alert';
import Button from '@cloudscape-design/components/button';
import Container from '@cloudscape-design/components/container';
import ContentLayout from '@cloudscape-design/components/content-layout';
import Form from '@cloudscape-design/components/form';
import Header from '@cloudscape-design/components/header';
import SpaceBetween from '@cloudscape-design/components/space-between';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { ApiFailure } from '../../api.ts';
import { CliCommand } from '../../CliCommand.tsx';
import { ErrorAlert } from '../../ErrorAlert.tsx';
import { flashSuccess } from '../../flash.tsx';
import { bucketPath, bucketsKey, callS3, useBucket } from './buckets.ts';
import { ConfirmText } from '../../ConfirmText.tsx';

export function DeleteBucket() {
  const { name, region } = useBucket();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [typed, setTyped] = useState('');
  const remove = useMutation({
    mutationFn: () => callS3('DeleteBucket', region, { Bucket: name }),
    onSuccess: async () => {
      flashSuccess(`Successfully deleted bucket "${name}".`);
      await navigate('/s3/buckets');
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: bucketsKey }),
  });
  const notEmpty =
    remove.error instanceof ApiFailure && remove.error.details?.code === 'BucketNotEmpty';

  return (
    <ContentLayout header={<Header variant="h1">Delete bucket</Header>}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (typed === name && !remove.isPending) remove.mutate();
        }}
      >
        <Form
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button formAction="none" variant="link" onClick={() => void navigate('/s3/buckets')}>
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
              <ErrorAlert
                header="The bucket could not be deleted"
                error={remove.error}
                action={
                  notEmpty && (
                    <Button
                      formAction="none"
                      onClick={() => void navigate(`${bucketPath(name)}/empty`)}
                    >
                      Empty bucket
                    </Button>
                  )
                }
              >
                {notEmpty && 'Empty the bucket first, including old versions of its objects.'}
              </ErrorAlert>
            )}
            <Container
              header={
                <Header variant="h2" description={`AWS Region: ${region || '-'}`}>
                  Delete bucket "{name}"?
                </Header>
              }
            >
              <ConfirmText
                prompt="To confirm deletion, enter the name of the bucket:"
                expected={name}
                value={typed}
                onChange={setTyped}
              />
            </Container>
            <CliCommand
              service="s3api"
              region={region}
              commands={[{ operation: 'DeleteBucket', input: { Bucket: name } }]}
            />
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}
